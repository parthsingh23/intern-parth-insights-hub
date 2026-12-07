from contextlib import ExitStack

import pytest
from fastapi.testclient import TestClient

from backend.app.database.session import SessionLocal
from backend.app.main import app
from backend.app.models.user import User
from backend.app.security import create_access_token


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as test_client:
        with SessionLocal() as db:
            user = db.query(User).filter(User.username == "nsh01").one()

            token = create_access_token(str(user.user_id))

        test_client.cookies.set("access_token", token)

        yield test_client


@pytest.fixture
def scoped_client():
    with ExitStack() as stack:

        def create_client(username: str):
            test_client = stack.enter_context(TestClient(app))

            with SessionLocal() as db:
                user = db.query(User).filter(User.username == username).one()
                token = create_access_token(str(user.user_id))

            test_client.cookies.set("access_token", token)
            return test_client

        yield create_client


def test_get_sales_default_pagination(client):
    response = client.get("/sales")

    assert response.status_code == 200

    data = response.json()

    assert data["page"] == 1
    assert data["page_size"] == 50
    assert data["total"] == 5418
    assert len(data["items"]) == 50


def test_get_sales_custom_pagination(client):
    response = client.get("/sales?page=1&page_size=10")

    assert response.status_code == 200

    data = response.json()

    assert data["page"] == 1
    assert data["page_size"] == 10
    assert len(data["items"]) == 10
    assert data["total"] == 5418


def test_get_sales_second_page(client):
    response = client.get("/sales?page=2&page_size=10")

    assert response.status_code == 200

    data = response.json()

    assert data["page"] == 2
    assert len(data["items"]) == 10


def test_get_sales_empty_page(client):
    response = client.get("/sales?page=1000&page_size=50")

    assert response.status_code == 200

    data = response.json()

    assert data["items"] == []
    assert data["total"] == 5418


def test_filter_sales_by_region(client):
    response = client.get("/sales?region=East")

    assert response.status_code == 200

    data = response.json()

    assert data["total"] == 1367
    assert all(item["Region"] == "East" for item in data["items"])


def test_filter_sales_by_brand(client):
    response = client.get("/sales?brand=Navratna")

    assert response.status_code == 200

    data = response.json()

    assert data["total"] > 0
    assert all(item["Brand"] == "Navratna" for item in data["items"])


def test_filter_sales_by_return_status(client):
    response = client.get("/sales?is_return=true")

    assert response.status_code == 200

    data = response.json()

    assert data["total"] == 78
    assert all(item["is_return"] is True for item in data["items"])


def test_filter_sales_by_september_2026(client):
    response = client.get(
        "/sales",
        params={
            "is_return": "false",
            "date_from": "2026-09-01",
            "date_to": "2026-09-30",
            "page_size": 1,
        },
    )

    assert response.status_code == 200

    data = response.json()

    assert data["total"] == 298
    assert len(data["items"]) == 1


def test_sales_summary_overall(client):
    response = client.get("/sales/summary")

    assert response.status_code == 200

    data = response.json()

    assert data["net_value"] == pytest.approx(60984552.24)
    assert data["quantity"] == pytest.approx(568254.0)
    assert data["row_count"] == 5418


def test_sales_summary_group_by_region(client):
    response = client.get("/sales/summary?group_by=region")

    assert response.status_code == 200

    data = response.json()

    assert data["row_count"] == 5418
    assert len(data["groups"]) == 4

    regional_totals = {group["group"]: group["net_value"] for group in data["groups"]}

    assert regional_totals == {
        "East": pytest.approx(11979450.64),
        "North": pytest.approx(14621494.11),
        "South": pytest.approx(15657120.63),
        "West": pytest.approx(18726486.86),
    }


def test_sales_summary_group_by_brand(client):
    response = client.get("/sales/summary?group_by=brand")

    assert response.status_code == 200

    data = response.json()

    assert len(data["groups"]) == 8
    assert sum(group["row_count"] for group in data["groups"]) == 5418


def test_sales_summary_navratna_december_2025(client):
    response = client.get(
        "/sales/summary",
        params={
            "brand": "Navratna",
            "date_from": "2025-12-01",
            "date_to": "2025-12-31",
        },
    )

    assert response.status_code == 200

    data = response.json()

    assert data["net_value"] == pytest.approx(462440.22)
    assert data["row_count"] == 74


def test_sales_summary_group_by_month(client):
    response = client.get("/sales/summary?group_by=month")

    assert response.status_code == 200

    data = response.json()

    assert len(data["groups"]) > 0
    assert all(len(group["group"]) == 7 for group in data["groups"])


def test_get_regions(client):
    response = client.get("/regions")

    assert response.status_code == 200

    data = response.json()

    assert len(data) == 4
    assert set(data) == {"East", "North", "South", "West"}


def test_get_brands(client):
    response = client.get("/brands")

    assert response.status_code == 200

    data = response.json()

    assert len(data) == 8
    assert "Navratna" in data


def test_get_skus(client):
    response = client.get("/skus")

    assert response.status_code == 200

    data = response.json()

    assert len(data) == 23
    assert all("SKU Code" in sku and "SKU Name" in sku for sku in data)


def test_get_distributors(client):
    response = client.get("/distributors")

    assert response.status_code == 200

    data = response.json()

    assert len(data) == 24
    assert all(
        "Dist Code" in distributor and "Distributor Name" in distributor
        for distributor in data
    )


def test_invalid_page_size(client):
    response = client.get("/sales?page_size=500")

    assert response.status_code == 422

    data = response.json()

    assert "error" in data
    assert data["error"]["code"] == "VALIDATION_ERROR"
    assert "message" in data["error"]


def test_invalid_date_format(client):
    response = client.get("/sales?date_from=2025-13-01")

    assert response.status_code == 422

    data = response.json()

    assert data["error"]["code"] == "VALIDATION_ERROR"


def test_invalid_region(client):
    response = client.get("/sales?region=Mars")

    assert response.status_code == 422

    data = response.json()

    assert data["error"]["code"] == "VALIDATION_ERROR"


def test_invalid_date_range(client):
    response = client.get(
        "/sales",
        params={
            "date_from": "2026-12-01",
            "date_to": "2026-01-01",
        },
    )

    assert response.status_code == 422

    data = response.json()

    assert data["error"]["code"] == "VALIDATION_ERROR"


def test_unknown_sku_code(client):
    response = client.get("/sales?sku_code=UNKNOWN")

    assert response.status_code == 404

    data = response.json()

    assert "error" in data
    assert data["error"]["code"] == "HTTP_404"
    assert "UNKNOWN" in data["error"]["message"]


def test_invalid_group_by(client):
    response = client.get("/sales/summary?group_by=invalid")

    assert response.status_code == 422

    data = response.json()

    assert data["error"]["code"] == "VALIDATION_ERROR"


def test_cors_allows_frontend_origin(client):
    response = client.options(
        "/sales",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "GET",
        },
    )

    assert response.headers.get("access-control-allow-origin") == (
        "http://localhost:3000"
    )


def test_cors_rejects_unapproved_origin(client):
    response = client.options(
        "/sales",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
        },
    )

    assert "access-control-allow-origin" not in response.headers


def test_get_kpis_overall(client):
    response = client.get("/kpis")

    assert response.status_code == 200

    data = response.json()

    assert data["net_sales"] == pytest.approx(60984552.24)
    assert data["gross_sales"] == pytest.approx(61173055.10)
    assert data["returns_value"] == pytest.approx(188502.86)
    assert data["quantity"] == pytest.approx(568254.0)
    assert data["return_pct"] == pytest.approx(0.31)
    assert data["active_distributors"] == 24
    assert data["active_skus"] == 23


def test_get_kpis_by_region(client):
    response = client.get("/kpis?region=West")

    assert response.status_code == 200

    data = response.json()

    assert data["net_sales"] == pytest.approx(18726486.86)
    assert data["active_distributors"] > 0
    assert data["active_skus"] > 0


def test_get_kpis_returns_only(client):
    response = client.get("/kpis?is_return=true")

    assert response.status_code == 200

    data = response.json()

    assert data["gross_sales"] == 0
    assert data["returns_value"] == pytest.approx(188502.86)
    assert data["return_pct"] == 0


def test_get_kpis_empty_result(client):
    response = client.get(
        "/kpis",
        params={"date_from": "2030-01-01"},
    )

    assert response.status_code == 200

    data = response.json()

    assert data["net_sales"] == 0
    assert data["gross_sales"] == 0
    assert data["returns_value"] == 0
    assert data["quantity"] == 0
    assert data["return_pct"] == 0
    assert data["active_distributors"] == 0
    assert data["active_skus"] == 0


def test_get_kpis_unknown_sku(client):
    response = client.get("/kpis?sku_code=UNKNOWN")

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "HTTP_404"


def test_get_kpis_invalid_region(client):
    response = client.get("/kpis?region=Mars")

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_sales_summary_top_10_skus_descending(client):
    response = client.get("/sales/summary?group_by=sku&limit=10&order=desc")

    assert response.status_code == 200

    data = response.json()
    groups = data["groups"]

    assert len(groups) == 10

    values = [group["net_value"] for group in groups]

    assert values == sorted(values, reverse=True)

    assert groups[0]["group"] == "EM-1007"
    assert groups[0]["net_value"] == pytest.approx(3956206.23)

    assert data["net_value"] == pytest.approx(60984552.24)
    assert data["quantity"] == pytest.approx(568254)
    assert data["row_count"] == 5418


def test_sales_summary_skus_ascending(client):
    response = client.get("/sales/summary?group_by=sku&limit=10&order=asc")

    assert response.status_code == 200

    groups = response.json()["groups"]
    values = [group["net_value"] for group in groups]

    assert len(groups) == 10
    assert values == sorted(values)


@pytest.mark.parametrize("limit", [0, 101])
def test_sales_summary_invalid_limit(client, limit):
    response = client.get(f"/sales/summary?group_by=sku&limit={limit}")

    assert response.status_code == 422


def test_sales_summary_invalid_order(client):
    response = client.get("/sales/summary?group_by=sku&order=sideways")

    assert response.status_code == 422


def test_sales_summary_limit_does_not_change_totals(client):
    full_response = client.get("/sales/summary?group_by=sku")

    limited_response = client.get("/sales/summary?group_by=sku&limit=10")

    assert full_response.status_code == 200
    assert limited_response.status_code == 200

    full_data = full_response.json()
    limited_data = limited_response.json()

    # Overall totals must remain identical.
    assert limited_data["net_value"] == pytest.approx(full_data["net_value"])
    assert limited_data["quantity"] == pytest.approx(full_data["quantity"])
    assert limited_data["row_count"] == full_data["row_count"]

    # Only the number of returned groups should change.
    assert len(limited_data["groups"]) == 10
    assert len(full_data["groups"]) > 10


def test_get_kpis_with_previous_period(client):
    response = client.get(
        "/kpis",
        params={
            "date_from": "2026-07-01",
            "date_to": "2026-09-30",
            "compare_date_from": "2026-04-01",
            "compare_date_to": "2026-06-30",
        },
    )

    assert response.status_code == 200

    data = response.json()
    previous = data["previous_period"]

    assert data["net_sales"] == pytest.approx(9898785.90)
    assert previous["net_sales"] == pytest.approx(11324193.82)
    assert previous["quantity"] == pytest.approx(105560)
    assert previous["return_pct"] == pytest.approx(0.27)
    assert previous["active_distributors"] == 24
    assert "row_count" not in data


def test_get_kpis_previous_period_without_data_returns_null(client):
    response = client.get(
        "/kpis",
        params={
            "date_from": "2025-04-01",
            "date_to": "2026-03-31",
            "compare_date_from": "2024-04-01",
            "compare_date_to": "2025-03-31",
        },
    )

    assert response.status_code == 200

    data = response.json()

    assert data["net_sales"] == pytest.approx(39761572.52)
    assert data["previous_period"] is None
    assert "row_count" not in data


def test_get_kpis_requires_both_comparison_dates(client):
    response = client.get(
        "/kpis",
        params={
            "compare_date_from": "2026-04-01",
        },
    )

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_get_kpis_rejects_reversed_comparison_dates(client):
    response = client.get(
        "/kpis",
        params={
            "compare_date_from": "2026-06-30",
            "compare_date_to": "2026-04-01",
        },
    )

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_get_kpis_comparison_respects_region_filter(client):
    params = {
        "date_from": "2026-07-01",
        "date_to": "2026-09-30",
        "compare_date_from": "2026-04-01",
        "compare_date_to": "2026-06-30",
    }

    overall_response = client.get("/kpis", params=params)

    regional_response = client.get(
        "/kpis",
        params={**params, "region": "West"},
    )

    assert overall_response.status_code == 200
    assert regional_response.status_code == 200

    overall_previous = overall_response.json()["previous_period"]
    regional_previous = regional_response.json()["previous_period"]

    assert regional_previous is not None
    assert regional_previous["net_sales"] < overall_previous["net_sales"]
    assert (
        regional_previous["active_distributors"]
        <= overall_previous["active_distributors"]
    )


def test_get_sales_sort_by_net_value_descending(client):
    response = client.get(
        "/sales",
        params={"sort_by": "net_value", "sort_order": "desc", "page_size": 50},
    )

    assert response.status_code == 200

    items = response.json()["items"]
    values = [item["Net Value (INR)"] for item in items]

    assert values == sorted(values, reverse=True)


def test_get_sales_sort_by_quantity_ascending(client):
    response = client.get(
        "/sales",
        params={"sort_by": "quantity", "sort_order": "asc", "page_size": 50},
    )

    assert response.status_code == 200

    items = response.json()["items"]
    quantities = [item["Qty"] for item in items]

    assert quantities == sorted(quantities)


def test_get_sales_sort_by_distributor_ascending(client):
    response = client.get(
        "/sales",
        params={"sort_by": "distributor", "sort_order": "asc", "page_size": 50},
    )

    assert response.status_code == 200

    items = response.json()["items"]
    distributors = [item["Distributor Name"] for item in items]

    assert distributors == sorted(distributors)


def test_get_sales_sorting_is_applied_before_pagination(client):
    first_page = client.get(
        "/sales",
        params={
            "sort_by": "net_value",
            "sort_order": "desc",
            "page": 1,
            "page_size": 1,
        },
    )

    second_page = client.get(
        "/sales",
        params={
            "sort_by": "net_value",
            "sort_order": "desc",
            "page": 2,
            "page_size": 1,
        },
    )

    assert first_page.status_code == 200
    assert second_page.status_code == 200

    first_value = first_page.json()["items"][0]["Net Value (INR)"]
    second_value = second_page.json()["items"][0]["Net Value (INR)"]

    assert first_value >= second_value


@pytest.mark.parametrize(
    "params",
    [
        {"sort_by": "invoice_no"},
        {"sort_order": "sideways"},
    ],
)
def test_get_sales_rejects_invalid_sort_parameters(client, params):
    response = client.get("/sales", params=params)

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_regional_manager_sees_only_assigned_region(scoped_client):
    client = scoped_client("rm_north")

    response = client.get("/sales/summary")

    assert response.status_code == 200

    data = response.json()

    assert data["row_count"] == 1316
    assert data["net_value"] == pytest.approx(14621494.11)


def test_brand_manager_sees_only_assigned_brand(scoped_client):
    client = scoped_client("bm_navratna")

    response = client.get("/sales/summary")

    assert response.status_code == 200

    data = response.json()

    assert data["row_count"] == 1181
    assert data["net_value"] == pytest.approx(13977896.17)


def test_user_with_region_and_brand_scope_gets_intersection(scoped_client):
    client = scoped_client("viewer_east_nav")

    response = client.get("/sales/summary")

    assert response.status_code == 200

    data = response.json()

    assert data["row_count"] == 267
    assert data["net_value"] == pytest.approx(2538502.05)


def test_regional_manager_cannot_request_another_region(scoped_client):
    client = scoped_client("rm_east")

    response = client.get(
        "/sales/summary",
        params={"region": "West"},
    )

    assert response.status_code == 403


def test_brand_manager_cannot_request_another_brand(scoped_client):
    client = scoped_client("bm_zandu")

    response = client.get(
        "/sales/summary",
        params={"brand": "Navratna"},
    )

    assert response.status_code == 403


def test_disabled_user_cannot_access_sales(scoped_client):
    client = scoped_client("disabled01")

    response = client.get("/sales/summary")

    assert response.status_code == 403
