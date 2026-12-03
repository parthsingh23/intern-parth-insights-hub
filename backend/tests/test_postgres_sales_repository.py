from decimal import Decimal

import pytest

from backend.app.repositories.postgres_sales_repository import (
    PostgresSalesRepository,
)


@pytest.fixture
def repository():
    return PostgresSalesRepository()


def test_postgres_aggregate_kpis_overall(repository):
    result = repository.aggregate_kpis()

    assert result["net_sales"] == Decimal("60984552.24")
    assert result["gross_sales"] == Decimal("61173055.10")
    assert result["returns_value"] == Decimal("188502.86")
    assert result["quantity"] == pytest.approx(568254.0)
    assert result["return_pct"] == Decimal("0.31")
    assert result["active_distributors"] == 24
    assert result["active_skus"] == 23


def test_postgres_aggregate_kpis_return_filter(repository):
    result = repository.aggregate_kpis({"is_return": True})

    assert result["gross_sales"] == Decimal("0")
    assert result["returns_value"] == Decimal("188502.86")
    assert result["return_pct"] == Decimal("0.00")


def test_postgres_aggregate_kpis_empty_result(repository):
    from datetime import date

    result = repository.aggregate_kpis(
        {
            "date_from": date(2030, 1, 1),
        }
    )

    assert result["net_sales"] == Decimal("0")
    assert result["gross_sales"] == Decimal("0")
    assert result["returns_value"] == Decimal("0")
    assert result["quantity"] == 0
    assert result["return_pct"] == Decimal("0.00")
    assert result["active_distributors"] == 0
    assert result["active_skus"] == 0
