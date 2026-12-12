import json
import logging
from types import SimpleNamespace
from unittest.mock import MagicMock, call

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from backend.app.config import Settings
from backend.app.database.session import get_db
from backend.app.dependencies import get_current_user
from backend.app.llm.client import LLMClient, LLMResponse, ToolCall
from backend.app.models.role_permission import RolePermission
from backend.app.models.user import User
from backend.app.routers.chat import get_llm_client, get_sales_service
from backend.app.routers.chat import router as chat_router
from backend.app.services.chat_service import (
    MAX_TOOL_ROUNDS,
    execute_get_total_sales,
    format_tool_call,
)
from backend.llm_lab.classifier import NoteClassifier


def _make_user(
    *,
    user_id: int = 1,
    username: str = "admin01",
    role: str = "admin",
    region_scope: str | None = None,
    brand_scope: str | None = None,
) -> User:
    return User(
        user_id=user_id,
        username=username,
        full_name=f"Test {username}",
        email=f"{username}@example.com",
        password_hash="$argon2id$mock",
        role=role,
        region_scope=region_scope,
        brand_scope=brand_scope,
        status="active",
    )


def _make_role_permission(role: str, use_ai_chat: bool) -> RolePermission:
    return RolePermission(
        role=role,
        view_dashboard=True,
        view_sales=True,
        export_data=use_ai_chat,
        use_ai_chat=use_ai_chat,
        manage_users=(role == "admin"),
        description=f"Test {role}",
    )


def _parse_sse(body: str) -> list[dict]:
    events = []
    for chunk in body.split("\n\n"):
        for line in chunk.splitlines():
            if line.startswith("data: "):
                events.append(json.loads(line[6:]))
    return events


def _create_chat_test_app(
    *,
    user: User | None,
    role_permission: RolePermission | None,
    sales_service: MagicMock,
    llm_client: MagicMock,
) -> FastAPI:
    app = FastAPI()
    app.include_router(chat_router)

    fake_db = MagicMock()
    fake_db.get.side_effect = lambda model, key: (
        role_permission if model is RolePermission else None
    )

    app.dependency_overrides[get_db] = lambda: fake_db
    app.dependency_overrides[get_sales_service] = lambda: sales_service
    app.dependency_overrides[get_llm_client] = lambda: llm_client

    if user is not None:
        app.dependency_overrides[get_current_user] = lambda: user

    return app


# ---------------------------------------------------------------------------
# LLM lab classifier tests (valid JSON, invalid JSON, retry, schema guards)
# ---------------------------------------------------------------------------


def test_classifier_valid_json_succeeds_first_attempt():
    mock_llm = MagicMock()
    mock_llm.chat.return_value = LLMResponse(
        content=json.dumps(
            {
                "note_id": "N001",
                "category": "stock_out",
                "sentiment": "negative",
                "urgency": "high",
                "sku_codes": ["EM-1002"],
            }
        ),
        model="mock-model",
        input_tokens=120,
        output_tokens=30,
        duration_seconds=0.5,
    )

    classifier = NoteClassifier(llm_client=mock_llm, prompt_version="v2")
    outcome = classifier.classify("N001", "Navratna Cool Oil 200 ml out of stock.")

    assert outcome.result is not None
    assert outcome.attempts == 1
    assert outcome.error is None
    assert outcome.result.category == "stock_out"
    assert outcome.result.sku_codes == ["EM-1002"]
    assert outcome.input_tokens == 120
    assert outcome.output_tokens == 30
    assert mock_llm.chat.call_count == 1


def test_classifier_invalid_json_retries_once_and_succeeds():
    mock_llm = MagicMock()
    mock_llm.chat.side_effect = [
        LLMResponse(
            content="{not valid json",
            model="mock-model",
            input_tokens=100,
            output_tokens=10,
            duration_seconds=0.4,
        ),
        LLMResponse(
            content=json.dumps(
                {
                    "note_id": "N002",
                    "category": "delivery_logistics",
                    "sentiment": "positive",
                    "urgency": "low",
                    "sku_codes": ["EM-1012", "EM-1013"],
                }
            ),
            model="mock-model",
            input_tokens=140,
            output_tokens=32,
            duration_seconds=0.6,
        ),
    ]

    classifier = NoteClassifier(llm_client=mock_llm, prompt_version="v2")
    outcome = classifier.classify("N002", "Consignment of Zandu Balm arrived on time.")

    assert outcome.result is not None
    assert outcome.attempts == 2
    assert outcome.error is None
    assert outcome.input_tokens == 240
    assert outcome.output_tokens == 42
    assert mock_llm.chat.call_count == 2


def test_classifier_invalid_json_fails_after_retry_and_records_error():
    mock_llm = MagicMock()
    mock_llm.chat.side_effect = [
        LLMResponse(
            content="not json at all",
            model="mock-model",
            input_tokens=80,
            output_tokens=5,
            duration_seconds=0.2,
        ),
        LLMResponse(
            content="still invalid json",
            model="mock-model",
            input_tokens=110,
            output_tokens=6,
            duration_seconds=0.3,
        ),
    ]

    classifier = NoteClassifier(llm_client=mock_llm, prompt_version="v1")
    outcome = classifier.classify("N003", "Tube leaking from cap.")

    assert outcome.result is None
    assert outcome.attempts == 2
    assert outcome.error is not None
    assert outcome.input_tokens == 190
    assert outcome.output_tokens == 11
    assert mock_llm.chat.call_count == 2


def test_classifier_rejects_disallowed_category_and_sku():
    mock_llm = MagicMock()
    bad_payload = json.dumps(
        {
            "note_id": "N004",
            "category": "invented_category",
            "sentiment": "negative",
            "urgency": "high",
            "sku_codes": ["EM-9999"],
        }
    )
    mock_llm.chat.side_effect = [
        LLMResponse(bad_payload, "mock", 100, 20, 0.2),
        LLMResponse(bad_payload, "mock", 120, 20, 0.2),
    ]

    classifier = NoteClassifier(llm_client=mock_llm, prompt_version="v2")
    outcome = classifier.classify("N004", "Competitor launched offer.")

    assert outcome.result is None
    assert outcome.attempts == 2
    assert outcome.error is not None
    assert "invented_category" in outcome.error


def test_classifier_rejects_mismatched_note_id():
    mock_llm = MagicMock()
    wrong_id_payload = json.dumps(
        {
            "note_id": "N999",
            "category": "stock_out",
            "sentiment": "negative",
            "urgency": "high",
            "sku_codes": [],
        }
    )
    mock_llm.chat.side_effect = [
        LLMResponse(wrong_id_payload, "mock", 90, 20, 0.2),
        LLMResponse(wrong_id_payload, "mock", 110, 20, 0.2),
    ]

    classifier = NoteClassifier(llm_client=mock_llm, prompt_version="v1")
    outcome = classifier.classify("N005", "Some note.")

    assert outcome.result is None
    assert outcome.attempts == 2
    assert "Expected note_id N005" in (outcome.error or "")


# ---------------------------------------------------------------------------
# /chat endpoint tests (auth, permissions, SSE streaming, tool-call loop)
# ---------------------------------------------------------------------------


def test_chat_requires_authentication():
    app = _create_chat_test_app(
        user=None,
        role_permission=None,
        sales_service=MagicMock(),
        llm_client=MagicMock(),
    )
    client = TestClient(app)

    response = client.post(
        "/chat",
        json={"messages": [{"role": "user", "content": "Hello"}]},
    )

    assert response.status_code == 401


def test_chat_viewer_forbidden():
    viewer = _make_user(user_id=2, username="viewer01", role="viewer")
    viewer_perms = _make_role_permission("viewer", use_ai_chat=False)

    app = _create_chat_test_app(
        user=viewer,
        role_permission=viewer_perms,
        sales_service=MagicMock(),
        llm_client=MagicMock(),
    )
    client = TestClient(app)

    response = client.post(
        "/chat",
        json={"messages": [{"role": "user", "content": "Show sales"}]},
    )

    assert response.status_code == 403


def test_chat_tool_call_loop_streams_tool_and_tokens():
    admin = _make_user(user_id=1, username="admin01", role="admin")
    admin_perms = _make_role_permission("admin", use_ai_chat=True)

    sales_service = MagicMock()
    sales_service.get_kpis.return_value = {
        "net_sales": 18726486.86,
        "gross_sales": 20000000.0,
        "returns_value": 1273513.14,
        "quantity": 100000,
        "return_pct": 6.37,
        "active_distributors": 10,
        "active_skus": 20,
        "row_count": 100,
    }

    llm_client = MagicMock()
    llm_client.chat.side_effect = [
        LLMResponse(
            content="",
            model="mock-chat",
            input_tokens=150,
            output_tokens=20,
            duration_seconds=0.3,
            tool_calls=[
                ToolCall(
                    name="get_total_sales",
                    arguments={"region": "West"},
                )
            ],
        ),
        LLMResponse(
            content="",
            model="mock-chat",
            input_tokens=200,
            output_tokens=30,
            duration_seconds=0.4,
            tool_calls=[],
        ),
    ]
    llm_client.stream_chat.return_value = iter(
        ["Total net sales in the West region are ", "18,726,486.86 INR."]
    )

    app = _create_chat_test_app(
        user=admin,
        role_permission=admin_perms,
        sales_service=sales_service,
        llm_client=llm_client,
    )
    client = TestClient(app)

    response = client.post(
        "/chat",
        json={
            "messages": [
                {
                    "role": "user",
                    "content": "What is the total net sales in the West region?",
                }
            ]
        },
    )

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")

    events = _parse_sse(response.text)
    assert events[0]["type"] == "tool"
    assert events[0]["display"] == "Used tool: get_total_sales(region=West)"

    token_events = [e for e in events if e["type"] == "token"]
    assert len(token_events) == 2
    token_text = "".join(e["content"] for e in token_events)
    assert "18,726,486.86" in token_text
    assert events[-1] == {"type": "done"}
    llm_client.stream_chat.assert_called_once()

    sales_service.get_kpis.assert_called_once_with(
        user=admin,
        region="West",
        brand=None,
        date_from=None,
        date_to=None,
    )


def test_chat_multi_round_tool_calls_execute_sequentially():
    admin = _make_user(user_id=1, username="admin01", role="admin")
    admin_perms = _make_role_permission("admin", use_ai_chat=True)

    sales_service = MagicMock()
    sales_service.get_kpis.side_effect = [
        {
            "net_sales": 15657120.63,
            "gross_sales": 15700000.0,
            "returns_value": 42879.37,
            "quantity": 143860,
            "return_pct": 0.27,
            "active_distributors": 6,
            "active_skus": 23,
            "row_count": 1376,
        },
        {
            "net_sales": 14621494.11,
            "gross_sales": 14660000.0,
            "returns_value": 38505.89,
            "quantity": 139144,
            "return_pct": 0.26,
            "active_distributors": 6,
            "active_skus": 23,
            "row_count": 1316,
        },
    ]

    llm_client = MagicMock()
    llm_client.chat.side_effect = [
        LLMResponse(
            content="",
            model="mock-chat",
            input_tokens=150,
            output_tokens=20,
            duration_seconds=0.3,
            tool_calls=[
                ToolCall(name="get_total_sales", arguments={"region": "South"})
            ],
        ),
        LLMResponse(
            content="",
            model="mock-chat",
            input_tokens=210,
            output_tokens=20,
            duration_seconds=0.3,
            tool_calls=[
                ToolCall(name="get_total_sales", arguments={"region": "North"})
            ],
        ),
        LLMResponse(
            content="",
            model="mock-chat",
            input_tokens=270,
            output_tokens=30,
            duration_seconds=0.4,
            tool_calls=[],
        ),
    ]
    llm_client.stream_chat.return_value = iter(
        [
            "South sales are 15,657,120.63 INR ",
            "and North sales are 14,621,494.11 INR.",
        ]
    )

    app = _create_chat_test_app(
        user=admin,
        role_permission=admin_perms,
        sales_service=sales_service,
        llm_client=llm_client,
    )
    client = TestClient(app)

    response = client.post(
        "/chat",
        json={
            "messages": [
                {"role": "user", "content": "Compare sales in South and North."}
            ]
        },
    )

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")

    events = _parse_sse(response.text)
    tool_events = [e for e in events if e["type"] == "tool"]
    token_events = [e for e in events if e["type"] == "token"]
    done_events = [e for e in events if e["type"] == "done"]

    assert sales_service.get_kpis.call_count == 2
    assert sales_service.get_kpis.call_args_list == [
        call(user=admin, region="South", brand=None, date_from=None, date_to=None),
        call(user=admin, region="North", brand=None, date_from=None, date_to=None),
    ]
    assert llm_client.chat.call_count == 3
    llm_client.stream_chat.assert_called_once()
    assert [e["display"] for e in tool_events] == [
        "Used tool: get_total_sales(region=South)",
        "Used tool: get_total_sales(region=North)",
    ]
    token_text = "".join(e["content"] for e in token_events)
    assert "15,657,120.63" in token_text
    assert "14,621,494.11" in token_text
    assert done_events == [{"type": "done"}]


def test_chat_max_tool_rounds_enforced():
    admin = _make_user(user_id=1, username="admin01", role="admin")
    admin_perms = _make_role_permission("admin", use_ai_chat=True)

    sales_service = MagicMock()
    sales_service.get_kpis.return_value = {
        "net_sales": 14621494.11,
        "gross_sales": 14660000.0,
        "returns_value": 38505.89,
        "quantity": 139144,
        "return_pct": 0.26,
        "active_distributors": 6,
        "active_skus": 23,
        "row_count": 1316,
    }

    llm_client = MagicMock()
    llm_client.chat.return_value = LLMResponse(
        content="",
        model="mock-chat",
        input_tokens=150,
        output_tokens=20,
        duration_seconds=0.3,
        tool_calls=[ToolCall(name="get_total_sales", arguments={"region": "North"})],
    )

    app = _create_chat_test_app(
        user=admin,
        role_permission=admin_perms,
        sales_service=sales_service,
        llm_client=llm_client,
    )
    client = TestClient(app)

    response = client.post(
        "/chat",
        json={"messages": [{"role": "user", "content": "Keep querying North."}]},
    )

    assert response.status_code == 200
    events = _parse_sse(response.text)

    tool_events = [e for e in events if e["type"] == "tool"]
    error_events = [e for e in events if e["type"] == "error"]
    done_events = [e for e in events if e["type"] == "done"]

    assert sales_service.get_kpis.call_count == MAX_TOOL_ROUNDS
    assert llm_client.chat.call_count == MAX_TOOL_ROUNDS + 1
    assert len(tool_events) == MAX_TOOL_ROUNDS
    assert len(error_events) == 1
    assert "tool-call limit" in error_events[0]["message"].lower()
    assert done_events == []


def test_chat_rm_north_cannot_access_west_sales():
    rm_north = _make_user(
        user_id=3,
        username="rm_north",
        role="regional_manager",
        region_scope="North",
    )
    sales_service = MagicMock()
    sales_service.get_kpis.side_effect = HTTPException(
        status_code=403,
        detail="You cannot access sales outside your assigned region.",
    )

    result = execute_get_total_sales(
        sales_service=sales_service,
        user=rm_north,
        arguments={"region": "West"},
    )

    sales_service.get_kpis.assert_called_once()
    assert "18,726,486.86" not in json.dumps(result)
    assert result["error"] == "access_denied"
    assert "18,726,486.86" not in json.dumps(result)


def test_chat_no_tool_call_streams_direct_reply():
    admin = _make_user(user_id=1, username="admin01", role="admin")
    admin_perms = _make_role_permission("admin", use_ai_chat=True)

    llm_client = MagicMock()
    llm_client.chat.return_value = LLMResponse(
        content="",
        model="mock-chat",
        input_tokens=60,
        output_tokens=12,
        duration_seconds=0.1,
        tool_calls=[],
    )
    llm_client.stream_chat.return_value = iter(
        ["Hello! ", "I can help you explore ", "Emami secondary sales data."]
    )

    app = _create_chat_test_app(
        user=admin,
        role_permission=admin_perms,
        sales_service=MagicMock(),
        llm_client=llm_client,
    )
    client = TestClient(app)

    response = client.post(
        "/chat",
        json={"messages": [{"role": "user", "content": "Hello"}]},
    )

    assert response.status_code == 200
    events = _parse_sse(response.text)
    assert events == [
        {"type": "token", "content": "Hello! "},
        {"type": "token", "content": "I can help you explore "},
        {"type": "token", "content": "Emami secondary sales data."},
        {"type": "done"},
    ]
    llm_client.stream_chat.assert_called_once()


def test_chat_forwards_streamed_chunks_in_order():
    admin = _make_user(user_id=1, username="admin01", role="admin")
    admin_perms = _make_role_permission("admin", use_ai_chat=True)

    llm_client = MagicMock()
    llm_client.chat.return_value = LLMResponse(
        content="",
        model="mock-chat",
        input_tokens=60,
        output_tokens=12,
        duration_seconds=0.1,
        tool_calls=[],
    )
    llm_client.stream_chat.return_value = iter(
        ["Your ", "total ", "sales ", "are 15,000."]
    )

    app = _create_chat_test_app(
        user=admin,
        role_permission=admin_perms,
        sales_service=MagicMock(),
        llm_client=llm_client,
    )
    client = TestClient(app)

    response = client.post(
        "/chat",
        json={"messages": [{"role": "user", "content": "Summarize my sales."}]},
    )

    assert response.status_code == 200
    events = _parse_sse(response.text)
    assert events == [
        {"type": "token", "content": "Your "},
        {"type": "token", "content": "total "},
        {"type": "token", "content": "sales "},
        {"type": "token", "content": "are 15,000."},
        {"type": "done"},
    ]
    llm_client.stream_chat.assert_called_once()


def test_chat_invalid_date_argument_returns_tool_error():
    admin = _make_user(user_id=1, username="admin01", role="admin")
    sales_service = MagicMock()

    result = execute_get_total_sales(
        sales_service=sales_service,
        user=admin,
        arguments={"date_from": "2026-13-99"},
    )

    assert result["error"] == "invalid_arguments"
    sales_service.get_kpis.assert_not_called()


def test_format_tool_call_omits_empty_values():
    assert format_tool_call("get_total_sales", {"region": "West", "brand": None}) == (
        "get_total_sales(region=West)"
    )
    assert (
        format_tool_call(
            "get_total_sales",
            {"region": "null", "brand": "none", "date_from": ""},
        )
        == "get_total_sales()"
    )
    assert format_tool_call("get_total_sales", {}) == "get_total_sales()"


def test_execute_get_total_sales_normalizes_string_null_and_notes_empty_rows():
    admin = _make_user(user_id=1, username="admin01", role="admin")
    sales_service = MagicMock()
    sales_service.get_kpis.return_value = {
        "net_sales": 0.0,
        "gross_sales": 0.0,
        "returns_value": 0.0,
        "quantity": 0,
        "return_pct": 0.0,
        "active_distributors": 0,
        "active_skus": 0,
        "row_count": 0,
    }

    result = execute_get_total_sales(
        sales_service=sales_service,
        user=admin,
        arguments={
            "region": "All regions",
            "brand": "All brands",
            "date_from": "2020-01-01",
            "date_to": "2023-12-31",
        },
        allow_date_filters=False,
    )

    sales_service.get_kpis.assert_called_once()
    call_kwargs = sales_service.get_kpis.call_args.kwargs
    assert call_kwargs["region"] is None
    assert call_kwargs["brand"] is None
    assert call_kwargs["date_from"] is None
    assert call_kwargs["date_to"] is None
    assert result["net_sales"] == 0.0
    assert result["row_count"] == 0


def test_llm_client_logs_tokens_and_retries_transient_error(caplog, monkeypatch):
    monkeypatch.setattr("backend.app.llm.client.time.sleep", lambda _: None)

    settings = Settings(
        ollama_base_url="http://localhost:11434",
        llm_model_label="test-label",
        llm_model_chat="test-chat",
        llm_timeout=30,
        llm_max_retries=1,
    )
    wrapper = LLMClient(settings=settings)

    mock_ollama_client = MagicMock()
    mock_response = SimpleNamespace(
        message=SimpleNamespace(content="ok", tool_calls=None),
        prompt_eval_count=42,
        eval_count=17,
    )
    mock_ollama_client.chat.side_effect = [
        ConnectionError("Temporary disconnect"),
        mock_response,
    ]
    wrapper.client = mock_ollama_client

    with caplog.at_level(logging.INFO, logger="backend.app.llm.client"):
        res = wrapper.chat(
            messages=[{"role": "user", "content": "ping"}],
            task="label",
            temperature=0.0,
        )

    assert res.content == "ok"
    assert res.model == "test-label"
    assert res.input_tokens == 42
    assert res.output_tokens == 17
    assert mock_ollama_client.chat.call_count == 2
    assert "in_tokens=42" in caplog.text
    assert "out_tokens=17" in caplog.text
