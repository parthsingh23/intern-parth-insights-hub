"""fail_closed_v_sales_scoped

Revision ID: 6f53db21a851
Revises: 2efe0b2bc8fc
Create Date: 2026-12-14 13:51:15.828336

"""

from typing import Sequence, Union

from alembic import op

revision: str = "6f53db21a851"
down_revision: Union[str, Sequence[str], None] = "2efe0b2bc8fc"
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
            current_setting('app.region_scope', true) = ''
            OR r.region_name = current_setting('app.region_scope', true)
        )
        AND (
            current_setting('app.brand_scope', true) = ''
            OR b.brand_name = current_setting('app.brand_scope', true)
        );
        """)


def downgrade() -> None:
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
