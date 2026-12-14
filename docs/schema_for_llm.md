# Database Schema Documentation for Text-to-SQL

This document describes the PostgreSQL schema for **Emami Insights Hub Mini** so the Text-to-SQL assistant can generate accurate, safe analytical queries.

> **Important for SQL Generation:** The assistant's `run_sql` tool may **only** query the scoped denormalised view `v_sales_scoped`. Base tables (`sales`, `distributors`, `states`, `regions`, `skus`, `brands`, `users`, `role_permissions`) are documented for completeness and data-model understanding, but direct queries against base tables are blocked by both the SQL validator and the `readonly_app` PostgreSQL role.

---

## 1. Analytical View: `v_sales_scoped`

`v_sales_scoped` joins `sales -> distributors -> states -> regions` and `sales -> skus -> brands`, and enforces the logged-in user's `region_scope` and `brand_scope` using PostgreSQL transaction-local settings (`current_setting('app.region_scope', true)` and `current_setting('app.brand_scope', true)`).

| Column             | PostgreSQL Type    | Description                                                          | Example Values                                                                                                                   |
| ------------------ | ------------------ | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `sale_id`          | `INTEGER`          | Primary key of the sales line                                        | `1`, `5418`                                                                                                                      |
| `invoice_no`       | `VARCHAR(50)`      | Invoice identifier (multiple lines can share an invoice)             | `'INV-2025-0001'`                                                                                                                |
| `invoice_date`     | `DATE`             | Transaction date (`2025-04-01` to `2026-09-28`)                      | `'2025-07-15'`, `'2026-08-01'`                                                                                                   |
| `region_name`      | `VARCHAR(100)`     | Geographic sales region                                              | `'North'`, `'South'`, `'East'`, `'West'`                                                                                         |
| `state_name`       | `VARCHAR(100)`     | Indian state name                                                    | `'Gujarat'`, `'Tamil Nadu'`, `'Maharashtra'`                                                                                     |
| `distributor_code` | `VARCHAR(20)`      | Unique distributor code                                              | `'DIST001'`                                                                                                                      |
| `distributor_name` | `VARCHAR(150)`     | Distributor business name                                            | `'Bengaluru Enterprises'`, `'Patna Traders'`                                                                                     |
| `city`             | `VARCHAR(100)`     | Distributor city                                                     | `'Ahmedabad'`, `'Chennai'`                                                                                                       |
| `sku_code`         | `VARCHAR(30)`      | Unique SKU code                                                      | `'SKU001'`                                                                                                                       |
| `sku_name`         | `VARCHAR(200)`     | Full product name including pack size                                | `'Kesh King Ayurvedic Oil 200 ml'`                                                                                               |
| `brand_name`       | `VARCHAR(100)`     | Product brand                                                        | `'Navratna'`, `'Kesh King'`, `'BoroPlus'`, `'Zandu'`, `'Dermicool'`, `'Fair and Handsome'`, `'Mentho Plus'`, `'He'`              |
| `category`         | `VARCHAR(100)`     | Product category                                                     | `'Hair Oil'`, `'Pain Relief'`, `'Skin Care'`, `'Talc'`, `'Health Supplement'`, `'Deodorant'`, `'Hair Care'`, `'Men''s Grooming'` |
| `pack_size`        | `VARCHAR(50)`      | Pack size label                                                      | `'200 ml'`, `'300 g'`                                                                                                            |
| `mrp`              | `NUMERIC(10, 2)`   | Maximum Retail Price in INR                                          | `165.00`                                                                                                                         |
| `channel`          | `VARCHAR(50)`      | Distribution channel                                                 | `'Chemist'`, `'General Trade'`, `'Modern Trade'`                                                                                 |
| `quantity`         | `DOUBLE PRECISION` | Units sold (positive) or returned (negative when `is_return = TRUE`) | `24.0`, `-5.0`                                                                                                                   |
| `net_value`        | `NUMERIC(14, 2)`   | Line value in INR (positive for sales, negative for credit notes)    | `11128.70`, `-450.00`                                                                                                            |
| `is_return`        | `BOOLEAN`          | `TRUE` for credit notes / returns, `FALSE` for regular sales         | `FALSE`, `TRUE`                                                                                                                  |

---

## 2. Underlying Base Tables (Reference Only)

### `sales`

Fact table storing secondary sales and credit-note lines (5,418 rows covering April 2025 – September 2026).

- `sale_id` (`INTEGER`, PK)
- `invoice_no` (`VARCHAR(50)`, NOT NULL)
- `invoice_date` (`DATE`, NOT NULL, indexed)
- `distributor_id` (`INTEGER`, FK -> `distributors.distributor_id`, NOT NULL, indexed)
- `sku_id` (`INTEGER`, FK -> `skus.sku_id`, NOT NULL, indexed)
- `channel` (`VARCHAR(50)`, NOT NULL, indexed)
- `quantity` (`DOUBLE PRECISION`, NOT NULL) — check constraint `ck_sales_return_quantity`: `(is_return = TRUE AND quantity < 0) OR (is_return = FALSE AND quantity > 0)`
- `net_value` (`NUMERIC(14, 2)`, NOT NULL)
- `is_return` (`BOOLEAN`, NOT NULL)

### `distributors`

- `distributor_id` (`INTEGER`, PK)
- `distributor_code` (`VARCHAR(20)`, UNIQUE, NOT NULL)
- `distributor_name` (`VARCHAR(150)`, NOT NULL)
- `state_id` (`INTEGER`, FK -> `states.state_id`, NOT NULL)
- `city` (`VARCHAR(100)`, NOT NULL)

### `states`

- `state_id` (`INTEGER`, PK)
- `state_name` (`VARCHAR(100)`, NOT NULL)
- `region_id` (`INTEGER`, FK -> `regions.region_id`, NOT NULL)
- Unique constraint: `(state_name, region_id)`

### `regions`

- `region_id` (`INTEGER`, PK)
- `region_name` (`VARCHAR(100)`, UNIQUE, NOT NULL) — `'East'`, `'North'`, `'South'`, `'West'`

### `skus`

- `sku_id` (`INTEGER`, PK)
- `sku_code` (`VARCHAR(30)`, UNIQUE, NOT NULL)
- `sku_name` (`VARCHAR(200)`, NOT NULL)
- `brand_id` (`INTEGER`, FK -> `brands.brand_id`, NOT NULL)
- `category` (`VARCHAR(100)`, NOT NULL)
- `pack_size` (`VARCHAR(50)`, NOT NULL)
- `mrp` (`NUMERIC(10, 2)`, NOT NULL)

### `brands`

- `brand_id` (`INTEGER`, PK)
- `brand_name` (`VARCHAR(100)`, UNIQUE, NOT NULL)

### `users`

- `user_id` (`INTEGER`, PK)
- `username` (`VARCHAR(100)`, UNIQUE, NOT NULL)
- `full_name` (`VARCHAR(150)`, NOT NULL)
- `email` (`VARCHAR(255)`, UNIQUE, NOT NULL)
- `password_hash` (`VARCHAR(255)`, NOT NULL)
- `role` (`VARCHAR(50)`, FK -> `role_permissions.role`, NOT NULL)
- `region_scope` (`VARCHAR(100)`, FK -> `regions.region_name`, NULLABLE) — `NULL` means all regions
- `brand_scope` (`VARCHAR(100)`, FK -> `brands.brand_name`, NULLABLE) — `NULL` means all brands
- `status` (`VARCHAR(20)`, NOT NULL, `'active'` or `'disabled'`)
- `created_at` (`TIMESTAMPTZ`, NOT NULL)

### `role_permissions`

- `role` (`VARCHAR(50)`, PK)
- `view_dashboard` (`BOOLEAN`, NOT NULL)
- `view_sales` (`BOOLEAN`, NOT NULL)
- `export_data` (`BOOLEAN`, NOT NULL)
- `use_ai_chat` (`BOOLEAN`, NOT NULL)
- `manage_users` (`BOOLEAN`, NOT NULL)
- `description` (`VARCHAR(255)`, NOT NULL)

---

## 3. Relationships

- `regions` (1) -> (N) `states` (`states.region_id = regions.region_id`)
- `states` (1) -> (N) `distributors` (`distributors.state_id = states.state_id`)
- `distributors` (1) -> (N) `sales` (`sales.distributor_id = distributors.distributor_id`)
- `brands` (1) -> (N) `skus` (`skus.brand_id = brands.brand_id`)
- `skus` (1) -> (N) `sales` (`sales.sku_id = skus.sku_id`)
- `role_permissions` (1) -> (N) `users` (`users.role = role_permissions.role`)

---

## 4. Business Definitions & Calculation Rules

1. **Net Sales**: `SUM(net_value)`. Includes credit notes (`is_return = TRUE`), which already have negative `net_value`.
2. **Gross Sales**: `SUM(CASE WHEN NOT is_return THEN net_value ELSE 0 END)` (non-return lines only).
3. **Returns (Credit Notes) Value**:
   - Negative stored sum: `SUM(CASE WHEN is_return THEN net_value ELSE 0 END)`
   - Positive magnitude: `SUM(CASE WHEN is_return THEN -net_value ELSE 0 END)` or `ABS(...)`
4. **Return Percentage**:
   `ROUND((SUM(CASE WHEN is_return THEN -net_value ELSE 0 END) * 100.0 / NULLIF(SUM(CASE WHEN NOT is_return THEN net_value ELSE 0 END), 0))::numeric, 2)`
5. **Net Units Sold**: `SUM(quantity)` (credit notes have negative `quantity`).
6. **Fiscal Year (Indian FY: April 1 to March 31)**:
   - `FY 2025-26`: `invoice_date >= '2025-04-01' AND invoice_date <= '2026-03-31'`
   - `FY 2026-27`: `invoice_date >= '2026-04-01' AND invoice_date <= '2027-03-31'`
   - `Q1 FY 2026-27`: `invoice_date >= '2026-04-01' AND invoice_date <= '2026-06-30'`
   - `H1 FY 2025-26`: `invoice_date >= '2025-04-01' AND invoice_date <= '2025-09-30'`
   - `H1 FY 2026-27`: `invoice_date >= '2026-04-01' AND invoice_date <= '2026-09-30'`
7. **Data Coverage & Missing Data**:
   - Available `invoice_date` range: **2025-04-01 to 2026-09-30** (no data exists for October 2026 onward, e.g., December 2026).
   - There is **no cost, COGS, or profit margin** column anywhere in the schema.
8. **Product Variants**:
   - A product family like "Zandu Balm" spans multiple pack-size SKUs (e.g., `sku_name ILIKE 'Zandu Balm%'`).
