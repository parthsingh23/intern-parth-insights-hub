from contextlib import ExitStack
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import pandas as pd
import pytest
from fastapi.testclient import TestClient

from backend.app.database.session import SessionLocal
from backend.app.main import app
from backend.app.models.user import User
from backend.app.security import create_access_token

WORKBOOK_PATH = (
    Path(__file__).resolve().parents[2]
    / "datasets"
    / "week07"
    / "week07_users_and_roles.xlsx"
)

ACCESS_CASES = pd.read_excel(
    WORKBOOK_PATH,
    sheet_name="access_test_cases",
).to_dict(orient="records")

USER_CREDENTIALS = (
    pd.read_excel(WORKBOOK_PATH, sheet_name="users")
    .set_index("username")["temp_password"]
    .to_dict()
)


@pytest.fixture
def access_client_factory():
    with ExitStack() as stack:

        def create_client(username: str):
            client = stack.enter_context(TestClient(app))

            with SessionLocal() as db:
                user = db.query(User).filter(User.username == username).one()
                token = create_access_token(str(user.user_id))

            client.cookies.set("access_token", token)
            return client

        yield create_client


@pytest.mark.parametrize(
    "case",
    ACCESS_CASES,
    ids=[case["case_id"] for case in ACCESS_CASES],
)
def test_access_control_against_workbook(
    access_client_factory,
    case,
):
    request_description = case["request"]
    parts = request_description.split(maxsplit=1)

    method = parts[0].upper()
    request_target = parts[1]

    client = access_client_factory(case["username"])

    if method == "POST":
        response = client.post(
            "/auth/login",
            json={
                "username": case["username"],
                "password": USER_CREDENTIALS[case["username"]],
            },
        )
    else:
        parsed_url = urlsplit(request_target)
        query_params = parse_qs(parsed_url.query)

        params = {
            key: values[0] if len(values) == 1 else values
            for key, values in query_params.items()
        }

        response = client.get(
            parsed_url.path,
            params=params,
        )

    assert response.status_code == int(case["expected_status"]), (
        f"{case['case_id']} failed for {case['username']}: "
        f"expected HTTP {int(case['expected_status'])}, "
        f"received HTTP {response.status_code}. "
        f"Response: {response.text}"
    )

    if response.status_code == 200:
        data = response.json()

        assert data["row_count"] == int(
            case["expected_row_count"]
        ), f"{case['case_id']}: unexpected row count"

        assert data["net_value"] == pytest.approx(
            float(case["expected_net_value"]),
            abs=0.01,
        ), f"{case['case_id']}: unexpected net sales value"
