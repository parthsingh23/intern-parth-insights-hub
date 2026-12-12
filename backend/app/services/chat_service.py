import json
import logging
import re
from collections.abc import Iterator
from datetime import date
from pathlib import Path
from typing import Any

from fastapi import HTTPException

from backend.app.llm.client import LLMClient
from backend.app.models.user import User
from backend.app.schemas.chat import ChatMessage
from backend.app.services.sales_service import SalesService

logger = logging.getLogger(__name__)

CHAT_PROMPT_PATH = (
    Path(__file__).resolve().parents[1] / "llm" / "prompts" / "chat_system_v1.md"
)

MAX_TOOL_ROUNDS = 5

GET_TOTAL_SALES_TOOL: dict[str, Any] = {
    "type": "function",
    "function": {
        "name": "get_total_sales",
        "description": (
            "Get total net sales from the sales database. The logged-in user's "
            "region and brand permissions are enforced. Use this tool whenever "
            "the user asks for actual sales totals or revenue. Omit optional "
            "parameters that the user did not specify. Never invent dates."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "region": {
                    "type": "string",
                    "description": "Optional region filter.",
                },
                "brand": {
                    "type": "string",
                    "description": "Optional brand filter.",
                },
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


def load_system_prompt() -> str:
    if not CHAT_PROMPT_PATH.is_file():
        raise FileNotFoundError(f"Chat system prompt not found: {CHAT_PROMPT_PATH}")

    return CHAT_PROMPT_PATH.read_text(encoding="utf-8")


def _is_empty_tool_value(value: Any) -> bool:
    if value is None:
        return True

    text = str(value).strip().lower()

    return text in {"", "null", "none", "n/a", "all", "any"} or text.startswith("all ")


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


def stream_chat_events(
    user: User,
    messages: list[ChatMessage],
    sales_service: SalesService,
    llm_client: LLMClient,
) -> Iterator[str]:
    llm_messages = _build_llm_messages(user, messages)

    last_user_text = next(
        (message.content for message in reversed(messages) if message.role == "user"),
        "",
    )
    allow_date_filters = _user_mentioned_date(last_user_text)

    try:
        response = llm_client.chat(
            messages=llm_messages,
            task="chat",
            temperature=0.0,
            tools=[GET_TOTAL_SALES_TOOL],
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

                if tool_call.name == "get_total_sales":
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

            response = llm_client.chat(
                messages=llm_messages,
                task="chat",
                temperature=0.0,
                tools=[GET_TOTAL_SALES_TOOL],
            )

        for chunk in llm_client.stream_chat(
            messages=llm_messages,
            task="chat",
            temperature=0.0,
        ):
            if chunk:
                yield _sse_event({"type": "token", "content": chunk})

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
