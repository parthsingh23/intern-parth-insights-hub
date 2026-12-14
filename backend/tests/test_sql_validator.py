import pytest

from backend.app.llm.sql_validator import SQLValidationError, validate_sql


def test_valid_select_adds_limit_200():
    result = validate_sql(
        "SELECT region_name, ROUND(SUM(net_value)::numeric, 2) AS net_sales "
        "FROM v_sales_scoped GROUP BY region_name"
    )
    assert result.limit_added is True
    assert "LIMIT 200" in result.sql.upper()
    assert "v_sales_scoped" in result.sql


def test_already_limited_query_preserves_limit():
    result = validate_sql(
        "SELECT sku_name, SUM(net_value) AS net_sales "
        "FROM v_sales_scoped GROUP BY sku_name ORDER BY net_sales DESC LIMIT 5"
    )
    assert result.limit_added is False
    assert "LIMIT 5" in result.sql.upper()


def test_excessive_limit_is_capped_at_200():
    result = validate_sql("SELECT * FROM v_sales_scoped LIMIT 5000")
    assert result.limit_added is True
    assert "LIMIT 200" in result.sql.upper()


def test_rejects_empty_and_malformed_sql():
    with pytest.raises(SQLValidationError):
        validate_sql("   ")
    with pytest.raises(SQLValidationError):
        validate_sql("SELECT FROM WHERE ???")
    with pytest.raises(SQLValidationError):
        validate_sql("SELECT * FROM v_sales_scoped WHERE brand_name = 'Zandu")


def test_rejects_multiple_statements():
    with pytest.raises(SQLValidationError, match="Exactly one"):
        validate_sql("SELECT * FROM v_sales_scoped; DELETE FROM sales;")


@pytest.mark.parametrize(
    "bad_sql",
    [
        "DELETE FROM sales",
        "UPDATE sales SET net_value = 0",
        "INSERT INTO sales (invoice_no) VALUES ('X')",
        "DROP TABLE sales",
        "ALTER TABLE sales ADD COLUMN x INT",
        "CREATE TABLE evil (id INT)",
        "SET app.region_scope = 'North'",
    ],
)
def test_rejects_write_and_ddl_statements(bad_sql: str):
    with pytest.raises(SQLValidationError):
        validate_sql(bad_sql)


@pytest.mark.parametrize(
    "bad_sql",
    [
        "SELECT * FROM sales",
        "SELECT * FROM users",
        "SELECT * FROM public.v_sales_scoped",
        "SELECT * FROM pg_catalog.pg_roles",
        "SELECT * FROM v_sales_scoped JOIN users ON true",
    ],
)
def test_rejects_forbidden_relations(bad_sql: str):
    with pytest.raises(SQLValidationError):
        validate_sql(bad_sql)


@pytest.mark.parametrize(
    "bad_sql",
    [
        "SELECT pg_sleep(10) FROM v_sales_scoped",
        "SELECT set_config('app.region_scope', '', true) FROM v_sales_scoped",
        "SELECT current_setting('app.region_scope', true) FROM v_sales_scoped",
        "SELECT version() FROM v_sales_scoped",
    ],
)
def test_rejects_forbidden_functions(bad_sql: str):
    with pytest.raises(SQLValidationError):
        validate_sql(bad_sql)


def test_rejects_select_into_and_locking():
    with pytest.raises(SQLValidationError):
        validate_sql("SELECT * INTO temp_sales FROM v_sales_scoped")
    with pytest.raises(SQLValidationError):
        validate_sql("SELECT * FROM v_sales_scoped FOR UPDATE")


def test_valid_cte_is_allowed_and_dangerous_cte_is_rejected():
    valid = validate_sql(
        "WITH monthly AS ("
        "SELECT DATE_TRUNC('month', invoice_date) AS m, SUM(net_value) AS net_sales "
        "FROM v_sales_scoped GROUP BY 1"
        ") SELECT m, net_sales FROM monthly ORDER BY m"
    )
    assert valid.limit_added is True
    assert "LIMIT 200" in valid.sql.upper()

    with pytest.raises(SQLValidationError):
        validate_sql(
            "WITH stolen AS (SELECT username, password_hash FROM users) "
            "SELECT * FROM stolen"
        )

    with pytest.raises(SQLValidationError):
        validate_sql(
            "WITH sleeper AS (SELECT pg_sleep(5) FROM v_sales_scoped) "
            "SELECT * FROM sleeper"
        )


@pytest.mark.parametrize(
    "bad_limit_sql",
    [
        "SELECT * FROM v_sales_scoped LIMIT ALL",
        "SELECT * FROM v_sales_scoped LIMIT 500 + 500",
        "SELECT * FROM v_sales_scoped LIMIT (SELECT 1000 FROM v_sales_scoped)",
        "SELECT * FROM v_sales_scoped LIMIT -5",
        "SELECT * FROM v_sales_scoped FETCH FIRST 1000 ROWS ONLY",
        "SELECT * FROM v_sales_scoped FETCH NEXT 5 ROWS ONLY",
    ],
)
def test_rejects_limit_bypass_and_fetch_syntax(bad_limit_sql: str):
    with pytest.raises(SQLValidationError):
        validate_sql(bad_limit_sql)
