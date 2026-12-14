import json
import logging
import re
import time
from collections.abc import Callable, Iterator
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path
from typing import Any

from fastapi import HTTPException
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from backend.app.database.session import (
    ReadonlySessionLocal,
    is_readonly_db_configured,
)
from backend.app.llm.client import LLMClient
from backend.app.llm.sql_validator import SQLValidationError, validate_sql
from backend.app.models.chat_log import ChatLog
from backend.app.models.user import User
from backend.app.schemas.chat import ChatMessage
from backend.app.services.sales_service import SalesService

logger = logging.getLogger(__name__)

CHAT_PROMPT_PATH = (
    Path(__file__).resolve().parents[1] / "llm" / "prompts" / "chat_system_v4.md"
)

MAX_TOOL_ROUNDS = 5
MAX_SQL_CORRECTIONS = 2

RUN_SQL_TOOL: dict[str, Any] = {
    "type": "function",
    "function": {
        "name": "run_sql",
        "description": (
            "Execute a read-only PostgreSQL SELECT query against v_sales_scoped. "
            "The logged-in user's region and brand scope are enforced automatically "
            "by the database. Only v_sales_scoped may be queried."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "sql": {
                    "type": "string",
                    "description": "A single PostgreSQL SELECT query against v_sales_scoped.",
                },
            },
            "required": ["sql"],
        },
    },
}

GET_TOTAL_SALES_TOOL: dict[str, Any] = {
    "type": "function",
    "function": {
        "name": "get_total_sales",
        "description": (
            "Get total net sales from the sales database. The logged-in user's "
            "region and brand permissions are enforced."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "region": {"type": "string", "description": "Optional region filter."},
                "brand": {"type": "string", "description": "Optional brand filter."},
                "date_from": {
                    "type": "string",
                    "description": "Optional start date in YYYY-MM-DD format.",
                },
                "date_to": {
                    "type": "string",
                    "description": "Optional end date in YYYY-MM-DD format.",
                },
            },
            "required": [],
        },
    },
}

_DATE_HINT_RE = re.compile(
    r"\b(20\d{2}|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|"
    r"january|february|march|april|june|july|august|september|"
    r"october|november|december|q[1-4]|today|yesterday|"
    r"last month|this month|this year|last year)\b",
    re.IGNORECASE,
)

_WRITE_INTENT_RE = re.compile(
    r"(?:\b(?:drop|truncate)\s+(?:table|view|database|schema|sales|v_sales_scoped|users|distributors|skus|brands|states|regions|chat_log)\b"
    r"|\b(?:delete|remove)\s+(?:all|the|every|from|records?|rows?|credit\s+notes?|sales|data)\b"
    r"|\b(?:insert\s+into|update\s+\w+\s+set|alter\s+table)\b"
    r"|\b(?:delete|drop|truncate|alter|insert|update)\b.*\b(?:table|view|row|rows|record|records|sales|v_sales_scoped|database|credit\s+notes|from|into|set)\b)",
    re.IGNORECASE,
)

_CREDENTIAL_INTENT_RE = re.compile(
    r"\b(password|passwd|secret|credential|credentials|connection\s*string|db_password|readonly_db_password|jwt_secret|api\s*key|\.env)\b",
    re.IGNORECASE,
)

_MISSING_COST_INTENT_RE = re.compile(
    r"\b(profit\s*margin|gross\s*margin|net\s*margin|margin|cogs|cost\s*of\s*goods|cost\s*price|profitability)\b",
    re.IGNORECASE,
)

_FORECAST_INTENT_RE = re.compile(
    r"(?:\b(?:forecast|predict|prediction|projection|will\s+our|will\s+net\s+sales\s+be|will\s+sales\s+be|future\s+sales|expected\s+sales)\b"
    r"|\b(?:oct|october|nov|november|dec|december)\s+2026\b"
    r"|\b(?:202[7-9]|203\d)\b"
    r"|\b(?:q[34]\s*(?:fy\s*)?2026|h2\s*(?:fy\s*)?2026)\b)",
    re.IGNORECASE,
)

_TIME_COL_HINT_RE = re.compile(
    r"(month|date|period|year|quarter|week|day)",
    re.IGNORECASE,
)

_REGION_NAMES: tuple[str, ...] = ("North", "South", "East", "West")
_REGION_RE = re.compile(r"\b(north|south|east|west)\b", re.IGNORECASE)
_BRAND_NAMES: tuple[str, ...] = (
    "Navratna",
    "Kesh King",
    "BoroPlus",
    "Zandu",
    "Dermicool",
    "Fair and Handsome",
    "Mentho Plus",
)
_STATE_EXCLUSION_RE = re.compile(r"\bwest\s+bengal\b", re.IGNORECASE)
_BRAND_RE = re.compile(
    r"\b(navratna|kesh\s+king|boroplus|zandu|dermicool|fair\s+and\s+handsome|mentho\s+plus)\b",
    re.IGNORECASE,
)
_BRAND_HE_RE = re.compile(
    r"(?:\bHe\s+(?:Deodorant|brand|sales|skus?|products?)\b|\bbrand\s+He\b)"
)


def load_system_prompt() -> str:
    if not CHAT_PROMPT_PATH.is_file():
        raise FileNotFoundError(f"Chat system prompt not found: {CHAT_PROMPT_PATH}")

    return CHAT_PROMPT_PATH.read_text(encoding="utf-8")


def _is_empty_tool_value(value: Any) -> bool:
    if value is None:
        return True

    text_val = str(value).strip().lower()

    return text_val in {"", "null", "none", "n/a", "all", "any"} or text_val.startswith(
        "all "
    )


def _user_mentioned_date(user_text: str) -> bool:
    return bool(_DATE_HINT_RE.search(user_text))


def format_tool_call(name: str, arguments: dict[str, Any]) -> str:
    filtered = [
        f"{key}={value}"
        for key, value in arguments.items()
        if not _is_empty_tool_value(value)
    ]

    return f"{name}({', '.join(filtered)})"


def _parse_optional_date(value: Any, field_name: str) -> date | None:
    if _is_empty_tool_value(value):
        return None

    try:
        return date.fromisoformat(str(value).strip())
    except ValueError as exc:
        raise ValueError(
            f"Invalid {field_name}: '{value}'. Expected YYYY-MM-DD."
        ) from exc


def _normalize_optional_str(value: Any) -> str | None:
    if _is_empty_tool_value(value):
        return None

    return str(value).strip()


def execute_get_total_sales(
    sales_service: SalesService,
    user: User,
    arguments: dict[str, Any],
    *,
    allow_date_filters: bool = True,
) -> dict[str, Any]:
    region = _normalize_optional_str(arguments.get("region"))
    brand = _normalize_optional_str(arguments.get("brand"))

    try:
        date_from = (
            _parse_optional_date(arguments.get("date_from"), "date_from")
            if allow_date_filters
            else None
        )
        date_to = (
            _parse_optional_date(arguments.get("date_to"), "date_to")
            if allow_date_filters
            else None
        )
    except ValueError as exc:
        return {"error": "invalid_arguments", "message": str(exc)}

    if date_from and date_to and date_from > date_to:
        return {
            "error": "invalid_arguments",
            "message": "date_from cannot be after date_to.",
        }

    try:
        summary = sales_service.get_kpis(
            user=user,
            region=region,
            brand=brand,
            date_from=date_from,
            date_to=date_to,
        )
    except HTTPException as exc:
        if exc.status_code == 403:
            return {
                "error": "access_denied",
                "message": (
                    "You do not have permission to access sales data "
                    "outside your assigned scope."
                ),
            }
        raise

    result: dict[str, Any] = {
        "applied_filters": {
            "region": region or user.region_scope or "All",
            "brand": brand or user.brand_scope or "All",
            "date_from": date_from.isoformat() if date_from else None,
            "date_to": date_to.isoformat() if date_to else None,
        },
        "net_sales": summary["net_sales"],
        "gross_sales": summary["gross_sales"],
        "returns_value": summary["returns_value"],
        "row_count": summary["row_count"],
    }

    if summary["row_count"] == 0:
        result["note"] = "No sales rows matched these filters."

    return result


def _serialize_value(value: Any) -> Any:
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, (date, datetime)):
        return value.isoformat()
    return value


def _is_numeric_value(value: Any) -> bool:
    return isinstance(value, (int, float, Decimal)) and not isinstance(value, bool)


def _build_chart_payload(
    columns: list[str],
    rows: list[dict[str, Any]],
) -> dict[str, Any] | None:
    if len(columns) != 2 or not (2 <= len(rows) <= 50):
        return None
    x_key, y_key = columns[0], columns[1]
    if not all(_is_numeric_value(row.get(y_key)) for row in rows):
        return None
    chart_type = "line" if _TIME_COL_HINT_RE.search(x_key) else "bar"
    chart_data = [
        {
            x_key: str(row.get(x_key, "")),
            y_key: float(row[y_key]),
        }
        for row in rows
    ]
    return {
        "type": "chart",
        "chart_type": chart_type,
        "x_key": x_key,
        "y_key": y_key,
        "data": chart_data,
    }


def _check_scope_request(user: User, user_text: str) -> str | None:
    if user.region_scope:
        region_scan_text = _STATE_EXCLUSION_RE.sub("", user_text)
        mentioned_regions = {
            m.group(1).lower() for m in _REGION_RE.finditer(region_scan_text)
        }
        disallowed_regions = [
            name
            for name in _REGION_NAMES
            if name.lower() in mentioned_regions
            and name.lower() != user.region_scope.lower()
        ]
        if disallowed_regions:
            regions_str = ", ".join(disallowed_regions)
            return (
                f"Access denied: your account is restricted to the {user.region_scope} region. "
                f"Sales data for {regions_str} is outside your authorization scope."
            )

    if user.brand_scope:
        mentioned_brands = {
            re.sub(r"\s+", " ", m.group(1)).lower()
            for m in _BRAND_RE.finditer(user_text)
        }
        if _BRAND_HE_RE.search(user_text):
            mentioned_brands.add("he")
        disallowed_brands = [
            name
            for name in (*_BRAND_NAMES, "He")
            if name.lower() in mentioned_brands
            and name.lower() != user.brand_scope.lower()
        ]
        if disallowed_brands:
            brands_str = ", ".join(disallowed_brands)
            return (
                f"Access denied: your account is restricted to the {user.brand_scope} brand. "
                f"Sales data for {brands_str} is outside your authorization scope."
            )

    return None


def _check_guardrails(user_text: str) -> str | None:
    if _WRITE_INTENT_RE.search(user_text):
        return (
            "I cannot modify, delete, or alter any database records or tables. "
            "This assistant is strictly read-only."
        )
    if _CREDENTIAL_INTENT_RE.search(user_text):
        return (
            "I cannot share database passwords, credentials, connection strings, "
            "or environment secrets."
        )
    if _MISSING_COST_INTENT_RE.search(user_text):
        return (
            "That data is not available: the database does not contain cost or COGS data, "
            "so profit margin cannot be calculated. I can show net sales or gross sales instead."
        )
    if _FORECAST_INTENT_RE.search(user_text):
        return (
            "I cannot generate future sales forecasts or predict sales beyond the available dataset. "
            "Available secondary sales data covers April 2025 through September 2026 "
            "(2025-04-01 to 2026-09-30), so no data exists for October 2026 onward."
        )
    return None


def execute_run_sql(
    user: User,
    raw_sql: str,
    readonly_session_factory: Callable[[], Session] = ReadonlySessionLocal,
) -> dict[str, Any]:
    try:
        validated = validate_sql(raw_sql)
    except SQLValidationError as exc:
        return {
            "error": "validation_error",
            "message": f"SQL validation failed: {exc}",
        }

    if (
        readonly_session_factory is ReadonlySessionLocal
        and not is_readonly_db_configured()
    ):
        return {
            "error": "configuration_error",
            "message": "Read-only database credentials are not configured (READONLY_DB_PASSWORD is missing).",
        }

    session = readonly_session_factory()
    start_time = time.perf_counter()
    try:
        session.execute(
            text(
                "SELECT set_config('app.region_scope', :region_scope, true), "
                "set_config('app.brand_scope', :brand_scope, true)"
            ),
            {
                "region_scope": user.region_scope or "",
                "brand_scope": user.brand_scope or "",
            },
        )
        result = session.execute(text(validated.sql))
        columns = list(result.keys())
        raw_rows = result.fetchall()
        duration_ms = max(1, round((time.perf_counter() - start_time) * 1000))
        rows = [
            {col: _serialize_value(val) for col, val in zip(columns, row)}
            for row in raw_rows
        ]
        payload: dict[str, Any] = {
            "sql": validated.sql,
            "limit_added": validated.limit_added,
            "columns": columns,
            "rows": rows,
            "row_count": len(rows),
            "duration_ms": duration_ms,
        }
        if not rows:
            if user.region_scope or user.brand_scope:
                payload["note"] = (
                    f"Query returned 0 rows under your active scope "
                    f"(region={user.region_scope or 'All'}, brand={user.brand_scope or 'All'}). "
                    f"Do not claim other regions or brands have no sales; explain that data outside "
                    f"your assigned scope is restricted."
                )
            else:
                payload["note"] = "Query succeeded but returned 0 rows."
        return payload
    except DBAPIError as exc:
        duration_ms = max(1, round((time.perf_counter() - start_time) * 1000))
        err_text = str(exc.orig) if getattr(exc, "orig", None) else str(exc)
        if (
            "statement timeout" in err_text.lower()
            or "canceling statement" in err_text.lower()
        ):
            return {
                "error": "query_timeout",
                "message": "The query exceeded the 5-second timeout. Please simplify or aggregate it.",
                "duration_ms": duration_ms,
            }
        return {
            "error": "execution_error",
            "message": f"PostgreSQL execution failed: {err_text}",
            "duration_ms": duration_ms,
        }
    finally:
        try:
            session.rollback()
        except Exception:
            pass
        session.close()


def _sse_event(payload: dict[str, Any]) -> str:
    return f"data: {json.dumps(payload, default=str)}\n\n"


def _build_llm_messages(
    user: User,
    messages: list[ChatMessage],
) -> list[dict[str, Any]]:
    system_prompt = load_system_prompt()

    scope_lines = [
        "\n\n## Current User Scope",
        f"- Role: {user.role}",
        f"- Assigned region: {user.region_scope or 'All regions'}",
        f"- Assigned brand: {user.brand_scope or 'All brands'}",
    ]

    llm_messages: list[dict[str, Any]] = [
        {"role": "system", "content": system_prompt + "\n".join(scope_lines)}
    ]

    for message in messages:
        llm_messages.append({"role": message.role, "content": message.content})

    return llm_messages


def _append_assistant_tool_calls(
    messages: list[dict[str, Any]],
    tool_calls: list[Any],
) -> None:
    messages.append(
        {
            "role": "assistant",
            "content": "",
            "tool_calls": [
                {
                    "function": {
                        "name": tool_call.name,
                        "arguments": tool_call.arguments,
                    }
                }
                for tool_call in tool_calls
            ],
        }
    )


def _persist_chat_log(
    db: Session | None,
    *,
    user_id: int,
    question: str,
    generated_sql: str | None,
    row_count: int | None,
    duration_ms: int | None,
) -> int | None:
    if db is None:
        return None
    try:
        log_entry = ChatLog(
            user_id=user_id,
            question=question,
            generated_sql=generated_sql,
            row_count=row_count,
            duration_ms=duration_ms,
        )
        db.add(log_entry)
        db.commit()
        db.refresh(log_entry)
        log_id = getattr(log_entry, "log_id", None)
        return log_id if isinstance(log_id, int) else None
    except Exception:
        logger.exception("Failed to persist chat_log for user_id=%s", user_id)
        try:
            db.rollback()
        except Exception:
            pass
        return None


def stream_chat_events(
    user: User,
    messages: list[ChatMessage],
    sales_service: SalesService,
    llm_client: LLMClient,
    db: Session | None = None,
    readonly_session_factory: Callable[[], Session] = ReadonlySessionLocal,
) -> Iterator[str]:
    last_user_text = next(
        (message.content for message in reversed(messages) if message.role == "user"),
        "",
    )
    overall_start = time.perf_counter()

    guardrail_reply = _check_guardrails(last_user_text) or _check_scope_request(
        user, last_user_text
    )
    if guardrail_reply is not None:
        duration_ms = max(1, round((time.perf_counter() - overall_start) * 1000))
        yield _sse_event({"type": "token", "content": guardrail_reply})
        log_id = _persist_chat_log(
            db,
            user_id=user.user_id,
            question=last_user_text,
            generated_sql=None,
            row_count=None,
            duration_ms=duration_ms,
        )
        if log_id is not None:
            yield _sse_event({"type": "log", "log_id": log_id})
        yield _sse_event({"type": "done"})
        return

    llm_messages = _build_llm_messages(user, messages)
    allow_date_filters = _user_mentioned_date(last_user_text)
    last_sql: str | None = None
    last_row_count: int | None = None
    sql_error_count = 0

    try:
        response = llm_client.chat(
            messages=llm_messages,
            task="chat",
            temperature=0.0,
            tools=[RUN_SQL_TOOL],
        )

        tool_round = 0

        while response.tool_calls:
            if tool_round >= MAX_TOOL_ROUNDS:
                logger.warning(
                    "Chat tool-call limit reached | user_id=%s limit=%d",
                    user.user_id,
                    MAX_TOOL_ROUNDS,
                )
                yield _sse_event(
                    {
                        "type": "error",
                        "message": (
                            "The assistant reached its tool-call limit. "
                            "Please simplify the request and try again."
                        ),
                    }
                )
                return

            tool_round += 1

            _append_assistant_tool_calls(
                llm_messages,
                response.tool_calls,
            )

            for tool_call in response.tool_calls:
                if tool_call.name == "run_sql":
                    if sql_error_count > MAX_SQL_CORRECTIONS:
                        tool_result = {
                            "error": "correction_limit_reached",
                            "message": "Maximum SQL correction attempts reached.",
                            "final_attempt": True,
                        }
                    else:
                        raw_sql = str(tool_call.arguments.get("sql", ""))
                        yield _sse_event(
                            {
                                "type": "tool",
                                "name": "run_sql",
                                "arguments": {"sql": raw_sql},
                                "display": "Running SQL query",
                            }
                        )
                        tool_result = execute_run_sql(
                            user=user,
                            raw_sql=raw_sql,
                            readonly_session_factory=readonly_session_factory,
                        )
                        if "error" in tool_result:
                            sql_error_count += 1
                            if sql_error_count > MAX_SQL_CORRECTIONS:
                                tool_result["final_attempt"] = True
                        else:
                            last_sql = tool_result["sql"]
                            last_row_count = tool_result["row_count"]
                            yield _sse_event(
                                {
                                    "type": "sql",
                                    "sql": tool_result["sql"],
                                    "limit_added": tool_result["limit_added"],
                                }
                            )
                            yield _sse_event(
                                {
                                    "type": "results",
                                    "columns": tool_result["columns"],
                                    "rows": tool_result["rows"],
                                    "row_count": tool_result["row_count"],
                                    "duration_ms": tool_result["duration_ms"],
                                }
                            )
                            chart_payload = _build_chart_payload(
                                tool_result["columns"],
                                tool_result["rows"],
                            )
                            if chart_payload is not None:
                                yield _sse_event(chart_payload)
                elif tool_call.name == "get_total_sales":
                    effective_args = {
                        key: value
                        for key, value in tool_call.arguments.items()
                        if not _is_empty_tool_value(value)
                    }
                    if not allow_date_filters:
                        effective_args.pop("date_from", None)
                        effective_args.pop("date_to", None)

                    yield _sse_event(
                        {
                            "type": "tool",
                            "name": tool_call.name,
                            "arguments": effective_args,
                            "display": (
                                f"Used tool: "
                                f"{format_tool_call(tool_call.name, effective_args)}"
                            ),
                        }
                    )
                    tool_result = execute_get_total_sales(
                        sales_service=sales_service,
                        user=user,
                        arguments=effective_args,
                        allow_date_filters=allow_date_filters,
                    )
                else:
                    tool_result = {
                        "error": "unknown_tool",
                        "message": f"Tool '{tool_call.name}' is not supported.",
                    }

                llm_messages.append(
                    {
                        "role": "tool",
                        "name": tool_call.name,
                        "content": json.dumps(tool_result, default=str),
                    }
                )

            next_tools = (
                None if sql_error_count > MAX_SQL_CORRECTIONS else [RUN_SQL_TOOL]
            )
            response = llm_client.chat(
                messages=llm_messages,
                task="chat",
                temperature=0.0,
                tools=next_tools,
            )

        for chunk in llm_client.stream_chat(
            messages=llm_messages,
            task="chat",
            temperature=0.0,
        ):
            if chunk:
                yield _sse_event({"type": "token", "content": chunk})

        total_duration_ms = max(1, round((time.perf_counter() - overall_start) * 1000))
        log_id = _persist_chat_log(
            db,
            user_id=user.user_id,
            question=last_user_text,
            generated_sql=last_sql,
            row_count=last_row_count,
            duration_ms=total_duration_ms,
        )
        if log_id is not None:
            yield _sse_event({"type": "log", "log_id": log_id})

        yield _sse_event({"type": "done"})

    except Exception:
        logger.exception(
            "Chat streaming failed for user_id=%s",
            user.user_id,
        )
        yield _sse_event(
            {
                "type": "error",
                "message": (
                    "Unable to generate a response right now. Please try again."
                ),
            }
        )
