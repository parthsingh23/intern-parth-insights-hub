import json
import threading
from types import SimpleNamespace
from unittest.mock import MagicMock

from backend.app.llm.client import LLMClient, LLMResponse, ToolCall
from backend.app.models.user import User
from backend.app.services.chat_service import stream_chat_events
from backend.app.services.sales_service import SalesService


def _make_user(
    *,
    user_id: int = 1,
    username: str = "admin_user",
    role: str = "admin",
    region_scope: str | None = None,
    brand_scope: str | None = None,
) -> User:
    return User(
        user_id=user_id,
        username=username,
        full_name="Test User",
        password_hash="hashed",
        role=role,
        region_scope=region_scope,
        brand_scope=brand_scope,
        status="active",
    )


def _parse_events(chunks: list[str]) -> list[dict]:
    events: list[dict] = []
    for chunk in chunks:
        for line in chunk.splitlines():
            if line.startswith("data: "):
                events.append(json.loads(line[6:]))
    return events


def test_stream_stops_immediately_when_cancel_event_is_already_set():
    user = _make_user()
    sales_service = MagicMock(spec=SalesService)
    llm_client = MagicMock(spec=LLMClient)
    cancel_event = threading.Event()
    cancel_event.set()

    chunks = list(
        stream_chat_events(
            user=user,
            messages=[SimpleNamespace(role="user", content="Total net sales?")],
            sales_service=sales_service,
            llm_client=llm_client,
            cancel_event=cancel_event,
        )
    )

    assert chunks == []
    llm_client.chat.assert_not_called()
    llm_client.stream_chat.assert_not_called()


def test_stream_cancels_mid_token_output_and_skips_done_and_log():
    user = _make_user()
    sales_service = MagicMock(spec=SalesService)
    llm_client = MagicMock(spec=LLMClient)
    fake_db = MagicMock()
    cancel_event = threading.Event()

    llm_client.chat.return_value = LLMResponse(
        content="",
        model="llama3.1:8b",
        input_tokens=10,
        output_tokens=5,
        duration_seconds=0.1,
        tool_calls=[],
    )

    def _token_gen(**kwargs):
        yield "Hello "
        cancel_event.set()
        yield "world"

    llm_client.stream_chat.side_effect = _token_gen

    events = _parse_events(
        list(
            stream_chat_events(
                user=user,
                messages=[SimpleNamespace(role="user", content="Hi")],
                sales_service=sales_service,
                llm_client=llm_client,
                db=fake_db,
                cancel_event=cancel_event,
            )
        )
    )

    assert events == [{"type": "token", "content": "Hello "}]
    fake_db.add.assert_not_called()
    fake_db.commit.assert_not_called()


def test_duplicate_tool_call_adds_note_and_remains_bounded(monkeypatch):
    user = _make_user()
    sales_service = MagicMock(spec=SalesService)
    llm_client = MagicMock(spec=LLMClient)

    exec_mock = MagicMock(
        return_value={
            "sql": "SELECT SUM(net_value) AS total FROM v_sales_scoped LIMIT 200",
            "limit_added": True,
            "columns": ["total"],
            "rows": [{"total": 100.0}],
            "row_count": 1,
            "duration_ms": 2,
        }
    )
    monkeypatch.setattr("backend.app.services.chat_service.execute_run_sql", exec_mock)

    dup_call = ToolCall(
        name="run_sql",
        arguments={"sql": "SELECT SUM(net_value) AS total FROM v_sales_scoped"},
    )
    llm_client.chat.side_effect = [
        LLMResponse(
            content="",
            model="llama3.1:8b",
            input_tokens=20,
            output_tokens=10,
            duration_seconds=0.1,
            tool_calls=[dup_call],
        ),
        LLMResponse(
            content="",
            model="llama3.1:8b",
            input_tokens=30,
            output_tokens=10,
            duration_seconds=0.1,
            tool_calls=[dup_call],
        ),
        LLMResponse(
            content="Total is 100.00.",
            model="llama3.1:8b",
            input_tokens=40,
            output_tokens=10,
            duration_seconds=0.1,
            tool_calls=[],
        ),
    ]
    llm_client.stream_chat.return_value = iter(["Total is 100.00."])

    events = _parse_events(
        list(
            stream_chat_events(
                user=user,
                messages=[SimpleNamespace(role="user", content="Total net sales?")],
                sales_service=sales_service,
                llm_client=llm_client,
            )
        )
    )

    assert exec_mock.call_count == 2
    second_tool_msg = llm_client.chat.call_args_list[2].kwargs["messages"][-1]
    assert "duplicate_note" in second_tool_msg["content"]
    assert events[-1]["type"] == "done"


def test_unknown_tool_name_returns_structured_error():
    user = _make_user()
    sales_service = MagicMock(spec=SalesService)
    llm_client = MagicMock(spec=LLMClient)

    llm_client.chat.side_effect = [
        LLMResponse(
            content="",
            model="llama3.1:8b",
            input_tokens=20,
            output_tokens=10,
            duration_seconds=0.1,
            tool_calls=[ToolCall(name="drop_database", arguments={})],
        ),
        LLMResponse(
            content="I cannot perform that action.",
            model="llama3.1:8b",
            input_tokens=30,
            output_tokens=10,
            duration_seconds=0.1,
            tool_calls=[],
        ),
    ]
    llm_client.stream_chat.return_value = iter(["I cannot perform that action."])

    events = _parse_events(
        list(
            stream_chat_events(
                user=user,
                messages=[SimpleNamespace(role="user", content="Hello")],
                sales_service=sales_service,
                llm_client=llm_client,
            )
        )
    )

    tool_msg = llm_client.chat.call_args_list[1].kwargs["messages"][-1]
    assert "unknown_tool" in tool_msg["content"]
    assert events[-1]["type"] == "done"


def test_max_tool_rounds_returns_error_event():
    user = _make_user()
    sales_service = MagicMock(spec=SalesService)
    llm_client = MagicMock(spec=LLMClient)

    llm_client.chat.side_effect = [
        LLMResponse(
            content="",
            model="llama3.1:8b",
            input_tokens=10,
            output_tokens=5,
            duration_seconds=0.1,
            tool_calls=[ToolCall(name="unknown_a", arguments={"step": i})],
        )
        for i in range(7)
    ]

    events = _parse_events(
        list(
            stream_chat_events(
                user=user,
                messages=[SimpleNamespace(role="user", content="Loop forever")],
                sales_service=sales_service,
                llm_client=llm_client,
            )
        )
    )

    assert events[-1]["type"] == "error"
    assert "tool-call limit" in events[-1]["message"].lower()


def test_llm_client_stream_closes_underlying_iterator_on_cancel():
    settings = SimpleNamespace(
        ollama_base_url="http://localhost:11434",
        llm_model_label="llama3.1:8b",
        llm_model_chat="llama3.1:8b",
        llm_timeout=10,
        llm_max_retries=0,
        embedding_model="BAAI/bge-small-en-v1.5",
        embedding_dimension=384,
    )
    client = LLMClient(settings=settings)
    cancel_event = threading.Event()
    closed = False

    class _FakeStream:
        def __iter__(self):
            yield SimpleNamespace(
                message=SimpleNamespace(content="First"),
                done=False,
                prompt_eval_count=None,
                eval_count=None,
            )
            yield SimpleNamespace(
                message=SimpleNamespace(content="Second"),
                done=True,
                prompt_eval_count=5,
                eval_count=2,
            )

        def close(self):
            nonlocal closed
            closed = True

    client.client = MagicMock()
    client.client.chat.return_value = _FakeStream()

    gen = client.stream_chat(
        messages=[{"role": "user", "content": "hi"}],
        cancel_event=cancel_event,
    )
    assert next(gen) == "First"
    cancel_event.set()
    assert list(gen) == []
    assert closed is True


def test_hallucinated_plain_text_tool_calls_are_blocked_fail_closed():
    user = _make_user(region_scope="East")
    sales_service = MagicMock(spec=SalesService)
    llm_client = MagicMock(spec=LLMClient)

    fake_hallucination = (
        "To answer your question, I will use the `run_sql` tool to retrieve data "
        "from `v_sales_scoped`.\n\n"
        "Here are the tool calls:\n\n"
        "**run_sql**\n```sql\nSELECT * FROM v_sales_scoped;\n```\n\n"
        "**run_sql results**\n| month | total_net_sales |\n| Apr 2026 | 12,345,678.90 |"
    )

    llm_client.chat.side_effect = [
        LLMResponse(
            content=fake_hallucination,
            model="llama3.1:8b",
            input_tokens=100,
            output_tokens=80,
            duration_seconds=0.5,
            tool_calls=[],
        ),
        LLMResponse(
            content=fake_hallucination,
            model="llama3.1:8b",
            input_tokens=120,
            output_tokens=80,
            duration_seconds=0.5,
            tool_calls=[],
        ),
    ]

    events = _parse_events(
        list(
            stream_chat_events(
                user=user,
                messages=[
                    SimpleNamespace(
                        role="user",
                        content="Show monthly net sales in East from Apr 2026 to Sep 2026.",
                    )
                ],
                sales_service=sales_service,
                llm_client=llm_client,
            )
        )
    )

    llm_client.stream_chat.assert_not_called()
    assert not any(e["type"] == "token" for e in events)
    assert events[-1]["type"] == "error"
    assert "could not execute" in events[-1]["message"].lower()


def test_raw_json_run_sql_tool_call_is_recovered_and_validated(monkeypatch):
    user = _make_user(region_scope=None)
    sales_service = MagicMock(spec=SalesService)
    llm_client = MagicMock(spec=LLMClient)

    exec_mock = MagicMock(
        return_value={
            "sql": "SELECT region_name, SUM(net_value) AS net_sales FROM v_sales_scoped LIMIT 200",
            "limit_added": True,
            "columns": ["region_name", "net_sales"],
            "rows": [{"region_name": "East", "net_sales": 999.50}],
            "row_count": 1,
            "duration_ms": 3,
        }
    )
    monkeypatch.setattr("backend.app.services.chat_service.execute_run_sql", exec_mock)

    llm_client.chat.side_effect = [
        LLMResponse(
            content=(
                '```sql\n{"name": "run_sql", "parameters": {"sql": '
                '"SELECT region_name, SUM(net_value) AS net_sales FROM v_sales_scoped"}}\n```'
            ),
            model="llama3.1:8b",
            input_tokens=50,
            output_tokens=30,
            duration_seconds=0.2,
            tool_calls=[],
        ),
        LLMResponse(
            content="East net sales were 999.50.",
            model="llama3.1:8b",
            input_tokens=70,
            output_tokens=10,
            duration_seconds=0.1,
            tool_calls=[],
        ),
    ]
    llm_client.stream_chat.return_value = iter(["East net sales were 999.50."])

    events = _parse_events(
        list(
            stream_chat_events(
                user=user,
                messages=[SimpleNamespace(role="user", content="Monthly East sales?")],
                sales_service=sales_service,
                llm_client=llm_client,
            )
        )
    )

    assert exec_mock.call_count == 1
    assert any(e["type"] == "results" for e in events)
    assert events[-1]["type"] == "done"


def test_reuses_final_chat_content_without_duplicate_stream_call():
    user = _make_user()
    sales_service = MagicMock(spec=SalesService)
    llm_client = MagicMock(spec=LLMClient)

    llm_client.chat.return_value = LLMResponse(
        content="Final direct answer ready.",
        model="llama3.1:8b",
        input_tokens=50,
        output_tokens=10,
        duration_seconds=0.2,
        tool_calls=[],
    )

    events = _parse_events(
        list(
            stream_chat_events(
                user=user,
                messages=[SimpleNamespace(role="user", content="Hello")],
                sales_service=sales_service,
                llm_client=llm_client,
            )
        )
    )

    llm_client.stream_chat.assert_not_called()
    assert events == [
        {"type": "token", "content": "Final direct answer ready."},
        {"type": "done"},
    ]


def test_fabricated_markdown_citations_are_blocked_fail_closed():
    user = _make_user()
    sales_service = MagicMock(spec=SalesService)
    llm_client = MagicMock(spec=LLMClient)

    llm_client.chat.return_value = LLMResponse(
        content=(
            "MRP is Rs 150.00 [product_catalogue.md, Navratna Cool Oil 1 litre]. "
            "Scheme: [trade_scheme_policy.md, FY 2025-26]."
        ),
        model="llama3.1:8b",
        input_tokens=60,
        output_tokens=30,
        duration_seconds=0.2,
        tool_calls=[],
    )

    events = _parse_events(
        list(
            stream_chat_events(
                user=user,
                messages=[
                    SimpleNamespace(
                        role="user",
                        content="What is the MRP of Navratna Cool Oil 1 litre?",
                    )
                ],
                sales_service=sales_service,
                llm_client=llm_client,
            )
        )
    )

    llm_client.stream_chat.assert_not_called()
    assert not any(e["type"] == "token" for e in events)
    assert events[-1]["type"] == "error"
    assert "verify its document citations" in events[-1]["message"].lower()
