import sys
from pathlib import Path

import pandas as pd
from dotenv import load_dotenv
from pwdlib import PasswordHash
from sqlalchemy import func, select, text
from sqlalchemy.dialects.postgresql import insert as pg_insert

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
load_dotenv(ROOT / ".env")

from backend.app.database.session import SessionLocal  # noqa: E402
from backend.app.models import Brand, Region, RolePermission, User  # noqa: E402

WORKBOOK = ROOT / "datasets" / "week07" / "week07_users_and_roles.xlsx"

PASSWORD_HASHER = PasswordHash.recommended()

ALLOWED_STATUSES = {"active", "disabled"}

USER_COLUMNS = {
    "user_id",
    "username",
    "full_name",
    "email",
    "role",
    "region_scope",
    "brand_scope",
    "status",
    "temp_password",
}

ROLE_COLUMNS = {
    "role",
    "view_dashboard",
    "view_sales",
    "export_data",
    "use_ai_chat",
    "manage_users",
    "description",
}


def normalize_optional(value):
    """Convert Excel blank cells to Python None."""
    if pd.isna(value):
        return None

    if isinstance(value, str):
        value = value.strip()
        return value or None

    return value


def load_and_validate_workbook():
    if not WORKBOOK.exists():
        raise FileNotFoundError(f"Workbook not found: {WORKBOOK}")

    users_df = pd.read_excel(WORKBOOK, sheet_name="users")
    roles_df = pd.read_excel(WORKBOOK, sheet_name="role_permissions")

    missing_user_columns = USER_COLUMNS - set(users_df.columns)
    missing_role_columns = ROLE_COLUMNS - set(roles_df.columns)

    if missing_user_columns:
        raise ValueError(
            f"Missing columns in users sheet: {sorted(missing_user_columns)}"
        )

    if missing_role_columns:
        raise ValueError(
            "Missing columns in role_permissions sheet: "
            f"{sorted(missing_role_columns)}"
        )

    if users_df.empty:
        raise ValueError("The users sheet is empty")

    if roles_df.empty:
        raise ValueError("The role_permissions sheet is empty")

    for column in ("user_id", "username", "email"):
        if users_df[column].isna().any():
            raise ValueError(f"Users sheet contains blank {column} values")

        if users_df[column].duplicated().any():
            raise ValueError(f"Duplicate {column} values in users sheet")

    if roles_df["role"].isna().any():
        raise ValueError("Role permissions sheet contains blank role values")

    if roles_df["role"].duplicated().any():
        raise ValueError("Duplicate roles in role_permissions sheet")

    users = []

    for row in users_df.to_dict(orient="records"):
        user_id = row["user_id"]

        if pd.isna(user_id) or int(user_id) != user_id:
            raise ValueError(f"Invalid user_id: {user_id}")

        record = {
            "user_id": int(user_id),
            "username": normalize_optional(row["username"]),
            "full_name": normalize_optional(row["full_name"]),
            "email": normalize_optional(row["email"]),
            "role": normalize_optional(row["role"]),
            "region_scope": normalize_optional(row["region_scope"]),
            "brand_scope": normalize_optional(row["brand_scope"]),
            "status": normalize_optional(row["status"]),
            "temp_password": normalize_optional(row["temp_password"]),
        }

        required_fields = (
            "username",
            "full_name",
            "email",
            "role",
            "status",
        )

        for field in required_fields:
            if not record[field]:
                raise ValueError(f"User {record['user_id']} has a blank {field}")

        if record["status"] not in ALLOWED_STATUSES:
            raise ValueError(
                f"Invalid status for {record['username']}: " f"{record['status']}"
            )

        users.append(record)

    roles = []

    permission_columns = (
        "view_dashboard",
        "view_sales",
        "export_data",
        "use_ai_chat",
        "manage_users",
    )

    for row in roles_df.to_dict(orient="records"):
        role = normalize_optional(row["role"])
        description = normalize_optional(row["description"])

        if not role or not description:
            raise ValueError("Role or description cannot be blank")

        record = {
            "role": role,
            "description": description,
        }

        for column in permission_columns:
            value = row[column]

            if pd.isna(value) or value not in (True, False):
                raise ValueError(f"Invalid Boolean value for {role}.{column}: {value}")

            record[column] = bool(value)

        roles.append(record)

    workbook_roles = {role["role"] for role in roles}
    user_roles = {user["role"] for user in users}

    unknown_roles = user_roles - workbook_roles

    if unknown_roles:
        raise ValueError(f"Users reference undefined roles: {sorted(unknown_roles)}")

    return users, roles


def validate_database_references(session, users, roles):
    existing_regions = set(session.scalars(select(Region.region_name)).all())
    existing_brands = set(session.scalars(select(Brand.brand_name)).all())

    missing_regions = {
        user["region_scope"]
        for user in users
        if user["region_scope"] is not None
        and user["region_scope"] not in existing_regions
    }

    missing_brands = {
        user["brand_scope"]
        for user in users
        if user["brand_scope"] is not None
        and user["brand_scope"] not in existing_brands
    }

    if missing_regions:
        raise ValueError(f"Unknown region scopes: {sorted(missing_regions)}")

    if missing_brands:
        raise ValueError(f"Unknown brand scopes: {sorted(missing_brands)}")

    role_names = {role["role"] for role in roles}

    if not role_names:
        raise ValueError("No valid roles found")


def seed_roles(session, roles):
    statement = pg_insert(RolePermission).values(roles)

    statement = statement.on_conflict_do_update(
        index_elements=[RolePermission.role],
        set_={
            column: getattr(statement.excluded, column)
            for column in (
                "view_dashboard",
                "view_sales",
                "export_data",
                "use_ai_chat",
                "manage_users",
                "description",
            )
        },
    )

    session.execute(statement)

    print(f"Roles processed: {len(roles)}")


def seed_users(session, users):
    existing_users = session.scalars(select(User)).all()

    by_username = {user.username: user for user in existing_users}
    by_user_id = {user.user_id: user for user in existing_users}
    by_email = {user.email: user for user in existing_users}

    inserted = 0
    updated = 0

    for record in users:
        username = record["username"]
        user_id = record["user_id"]
        email = record["email"]

        existing = by_username.get(username)

        id_owner = by_user_id.get(user_id)
        email_owner = by_email.get(email)

        if existing is not None:
            if existing.user_id != user_id:
                raise ValueError(
                    f"Username {username} already belongs to "
                    f"user_id {existing.user_id}, not {user_id}"
                )

            if email_owner is not None and email_owner.user_id != user_id:
                raise ValueError(f"Email {email} already belongs to another user")

            existing.full_name = record["full_name"]
            existing.email = email
            existing.role = record["role"]
            existing.region_scope = record["region_scope"]
            existing.brand_scope = record["brand_scope"]
            existing.status = record["status"]

            # Deliberately preserve the existing password hash.
            updated += 1
            continue

        if id_owner is not None:
            raise ValueError(
                f"user_id {user_id} already belongs to " f"username {id_owner.username}"
            )

        if email_owner is not None:
            raise ValueError(f"Email {email} already belongs to another user")

        temporary_password = record["temp_password"]

        if not temporary_password:
            raise ValueError(f"New user {username} has no temporary password")

        password_hash = PASSWORD_HASHER.hash(str(temporary_password))

        new_user = User(
            user_id=user_id,
            username=username,
            full_name=record["full_name"],
            email=email,
            password_hash=password_hash,
            role=record["role"],
            region_scope=record["region_scope"],
            brand_scope=record["brand_scope"],
            status=record["status"],
        )

        session.add(new_user)

        # Update local lookup maps so duplicate identities cannot slip
        # through during this same seed operation.
        by_username[username] = new_user
        by_user_id[user_id] = new_user
        by_email[email] = new_user

        inserted += 1

    print(f"Users inserted: {inserted}")
    print(f"Users updated: {updated}")
    print("Existing password hashes preserved")


def reset_user_sequence(session):
    session.execute(text("""
            SELECT setval(
                pg_get_serial_sequence('users', 'user_id'),
                COALESCE(MAX(user_id), 1),
                COUNT(*) > 0
            )
            FROM users
        """))


def verify_seed(session, expected_users, expected_roles):
    user_count = session.scalar(select(func.count()).select_from(User))

    role_count = session.scalar(select(func.count()).select_from(RolePermission))

    print("\nSEED VERIFICATION")
    print(f"Users: {user_count} (expected {expected_users})")
    print(f"Roles: {role_count} (expected {expected_roles})")

    if user_count != expected_users:
        raise ValueError(
            f"User count mismatch: expected {expected_users}, got {user_count}"
        )

    if role_count != expected_roles:
        raise ValueError(
            f"Role count mismatch: expected {expected_roles}, got {role_count}"
        )

    disabled_users = session.scalars(
        select(User.username).where(User.status == "disabled")
    ).all()

    print(f"Disabled users: {len(disabled_users)}")

    for username in disabled_users:
        print(f"  - {username}")

    stored_hashes = session.scalars(select(User.password_hash)).all()

    if any(not password_hash.startswith("$argon2") for password_hash in stored_hashes):
        raise ValueError("A user has a password that is not Argon2-hashed")

    print("Password hash format: verified")


def main():
    users, roles = load_and_validate_workbook()

    with SessionLocal.begin() as session:
        validate_database_references(session, users, roles)

        seed_roles(session, roles)
        seed_users(session, users)

        session.flush()
        reset_user_sequence(session)

        verify_seed(
            session,
            expected_users=len(users),
            expected_roles=len(roles),
        )

    print("\nUser and role seeding completed successfully.")


if __name__ == "__main__":
    main()
