"""create_v_sales_scoped_and_chat_log

Revision ID: 2efe0b2bc8fc
Revises: f0c21742d6f1
Create Date: 2026-12-14 13:33:44.617470

"""

from typing import Sequence, Union

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "2efe0b2bc8fc"
down_revision: Union[str, Sequence[str], None] = "f0c21742d6f1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("""
        CREATE OR REPLACE VIEW v_sales_scoped AS
        SELECT
            s.sale_id,
            s.invoice_no,
            s.invoice_date,
            r.region_name,
            st.state_name,
            d.distributor_code,
            d.distributor_name,
            d.city,
            sku.sku_code,
            sku.sku_name,
            b.brand_name,
            sku.category,
            sku.pack_size,
            sku.mrp,
            s.channel,
            s.quantity,
            s.net_value,
            s.is_return
        FROM sales AS s
        JOIN distributors AS d
            ON s.distributor_id = d.distributor_id
        JOIN states AS st
            ON d.state_id = st.state_id
        JOIN regions AS r
            ON st.region_id = r.region_id
        JOIN skus AS sku
            ON s.sku_id = sku.sku_id
        JOIN brands AS b
            ON sku.brand_id = b.brand_id
        WHERE (
            NULLIF(current_setting('app.region_scope', true), '') IS NULL
            OR r.region_name = current_setting('app.region_scope', true)
        )
        AND (
            NULLIF(current_setting('app.brand_scope', true), '') IS NULL
            OR b.brand_name = current_setting('app.brand_scope', true)
        );
        """)

    op.create_table(
        "chat_log",
        sa.Column("log_id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("question", sa.Text(), nullable=False),
        sa.Column("generated_sql", sa.Text(), nullable=True),
        sa.Column("row_count", sa.Integer(), nullable=True),
        sa.Column("duration_ms", sa.Integer(), nullable=True),
        sa.Column("feedback", sa.String(length=10), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "feedback IN ('up', 'down') OR feedback IS NULL",
            name="ck_chat_log_feedback",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.user_id"],
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("log_id"),
    )
    op.create_index("ix_chat_log_user_id", "chat_log", ["user_id"], unique=False)

    op.execute("""
        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'readonly_app') THEN
                REVOKE ALL ON ALL TABLES IN SCHEMA public FROM readonly_app;
                GRANT USAGE ON SCHEMA public TO readonly_app;
                GRANT SELECT ON v_sales_scoped TO readonly_app;
            END IF;
        END $$;
        """)


def downgrade() -> None:
    op.drop_index("ix_chat_log_user_id", table_name="chat_log")
    op.drop_table("chat_log")
    op.execute("DROP VIEW IF EXISTS v_sales_scoped;")
