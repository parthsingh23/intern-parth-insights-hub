import os
import sys

from dotenv import load_dotenv
from psycopg import sql
from sqlalchemy import text

from backend.app.database.session import engine

load_dotenv()


def ensure_readonly_role() -> None:
    role_name = os.getenv("READONLY_DB_USER", "readonly_app").strip()
    role_password = os.getenv("READONLY_DB_PASSWORD", "").strip()
    if not role_password:
        raise RuntimeError(
            "READONLY_DB_PASSWORD environment variable must be set to configure readonly_app."
        )

    raw_conn = engine.raw_connection()
    try:
        with raw_conn.cursor() as cur:
            cur.execute(
                "SELECT 1 FROM pg_roles WHERE rolname = %s",
                (role_name,),
            )
            exists = cur.fetchone() is not None
            if not exists:
                cur.execute(
                    sql.SQL(
                        "CREATE ROLE {} WITH LOGIN PASSWORD {} "
                        "NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT"
                    ).format(sql.Identifier(role_name), sql.Literal(role_password))
                )
            else:
                cur.execute(
                    sql.SQL("ALTER ROLE {} WITH LOGIN PASSWORD {}").format(
                        sql.Identifier(role_name), sql.Literal(role_password)
                    )
                )

            cur.execute(
                sql.SQL("ALTER ROLE {} SET statement_timeout = '5s'").format(
                    sql.Identifier(role_name)
                )
            )
            cur.execute(
                sql.SQL("REVOKE ALL ON ALL TABLES IN SCHEMA public FROM {}").format(
                    sql.Identifier(role_name)
                )
            )
            cur.execute(
                sql.SQL("REVOKE ALL ON SCHEMA public FROM {}").format(
                    sql.Identifier(role_name)
                )
            )
            cur.execute(
                sql.SQL("GRANT USAGE ON SCHEMA public TO {}").format(
                    sql.Identifier(role_name)
                )
            )
            cur.execute(
                sql.SQL("GRANT SELECT ON v_sales_scoped TO {}").format(
                    sql.Identifier(role_name)
                )
            )
        raw_conn.commit()
    except Exception:
        raw_conn.rollback()
        raise
    finally:
        raw_conn.close()

    with engine.connect() as conn:
        setting = conn.execute(
            text("SELECT rolconfig FROM pg_roles WHERE rolname = :role_name"),
            {"role_name": role_name},
        ).scalar_one()
        print(f"Configured role {role_name} with settings: {setting}")


if __name__ == "__main__":
    try:
        ensure_readonly_role()
    except Exception as exc:
        print(f"Error: {exc}", file=sys.stderr)
        sys.exit(1)
