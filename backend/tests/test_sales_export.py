import csv
from contextlib import ExitStack
from io import StringIO

import pandas as pd
import pytest
from fastapi.testclient import TestClient

from backend.app.csv_safety import sanitize_csv_for_spreadsheet
from backend.app.database.session import SessionLocal
from backend.app.main import app
from backend.app.models.user import User
from backend.app.security import create_access_token


@pytest.fixture
def export_client_factory():
    with ExitStack() as stack:

        def create_client(username: str):
            client = stack.enter_context(TestClient(app))

            with SessionLocal() as db:
                user = db.query(User).filter(User.username == username).one()
                token = create_access_token(str(user.user_id))

            client.cookies.set("access_token", token)
            return client

        yield create_client


def parse_csv(response):
    return list(csv.DictReader(StringIO(response.text)))


def test_admin_can_export_all_sales(export_client_factory):
    client = export_client_factory("admin01")

    response = client.get("/sales/export.csv")

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/csv")
    assert response.headers["content-disposition"] == (
        'attachment; filename="sales_export.csv"'
    )

    records = parse_csv(response)

    assert len(records) == 5418
    assert "Region" in records[0]
    assert "Brand" in records[0]


def test_regional_manager_exports_only_assigned_region(export_client_factory):
    client = export_client_factory("rm_north")

    response = client.get("/sales/export.csv")

    assert response.status_code == 200

    records = parse_csv(response)

    assert len(records) == 1316
    assert {record["Region"] for record in records} == {"North"}


def test_brand_manager_exports_only_assigned_brand(export_client_factory):
    client = export_client_factory("bm_navratna")

    response = client.get("/sales/export.csv")

    assert response.status_code == 200

    records = parse_csv(response)

    assert len(records) == 1181
    assert {record["Brand"] for record in records} == {"Navratna"}


@pytest.mark.parametrize("username", ["viewer01", "analyst01"])
def test_users_without_export_permission_are_rejected(
    export_client_factory,
    username,
):
    client = export_client_factory(username)

    response = client.get("/sales/export.csv")

    assert response.status_code == 403


def test_regional_manager_cannot_export_another_region(export_client_factory):
    client = export_client_factory("rm_north")

    response = client.get(
        "/sales/export.csv",
        params={"region": "West"},
    )

    assert response.status_code == 403


def test_brand_manager_cannot_export_another_brand(export_client_factory):
    client = export_client_factory("bm_navratna")

    response = client.get(
        "/sales/export.csv",
        params={"brand": "BoroPlus"},
    )

    assert response.status_code == 403


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("=SUM(A1:A2)", "'=SUM(A1:A2)"),
        ("+SUM(A1:A2)", "'+SUM(A1:A2)"),
        ("-1+2", "'-1+2"),
        ("@SUM(A1:A2)", "'@SUM(A1:A2)"),
        ("   =SUM(A1:A2)", "'   =SUM(A1:A2)"),
        ("\t=SUM(A1:A2)", "'\t=SUM(A1:A2)"),
        ("Normal distributor", "Normal distributor"),
        ("Navratna", "Navratna"),
        ("", ""),
    ],
)
def test_csv_sanitization_neutralizes_formula_like_text(value, expected):
    data = pd.DataFrame({"Distributor Name": [value]})

    safe_data = sanitize_csv_for_spreadsheet(data)

    assert safe_data.loc[0, "Distributor Name"] == expected


def test_csv_sanitization_does_not_modify_numeric_columns():
    data = pd.DataFrame(
        {
            "Net Value (INR)": [1250.50, -250.25],
            "Qty": [10, 5],
            "Distributor Name": ["Normal Distributor", "=SUM(A1:A2)"],
        }
    )

    safe_data = sanitize_csv_for_spreadsheet(data)

    assert safe_data["Net Value (INR)"].tolist() == [1250.50, -250.25]
    assert safe_data["Qty"].tolist() == [10, 5]
    assert safe_data["Distributor Name"].tolist() == [
        "Normal Distributor",
        "'=SUM(A1:A2)",
    ]


def test_csv_sanitization_does_not_modify_original_dataframe():
    data = pd.DataFrame({"Distributor Name": ["=SUM(A1:A2)"]})

    safe_data = sanitize_csv_for_spreadsheet(data)

    assert data.loc[0, "Distributor Name"] == "=SUM(A1:A2)"
    assert safe_data.loc[0, "Distributor Name"] == "'=SUM(A1:A2)"
