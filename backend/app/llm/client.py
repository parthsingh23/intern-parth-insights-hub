import logging
import threading
import time
from collections.abc import Iterator
from dataclasses import dataclass, field
from typing import Any, Literal

import httpx
import ollama

from backend.app.config import Settings, get_settings

logger = logging.getLogger(__name__)


class LLMRequestCancelledError(RuntimeError):
    """Raised when an in-flight LLM operation is cooperatively cancelled."""


@dataclass
class ToolCall:
    name: str
    arguments: dict[str, Any]


@dataclass
class LLMResponse:
    content: str
    model: str
    input_tokens: int
    output_tokens: int
    duration_seconds: float
    tool_calls: list[ToolCall] = field(default_factory=list)


class LLMClient:
    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings or get_settings()
        self.client = ollama.Client(
            host=self.settings.ollama_base_url,
            timeout=self.settings.llm_timeout,
        )

    def _select_model(self, task: Literal["label", "chat"]) -> str:
        if task == "label":
            return self.settings.llm_model_label
        if task == "chat":
            return self.settings.llm_model_chat
        raise ValueError(f"Unsupported task type: {task}")

    @staticmethod
    def _is_retryable(exc: Exception) -> bool:
        if isinstance(exc, (httpx.TransportError, ConnectionError, TimeoutError)):
            return True
        if isinstance(exc, ollama.ResponseError):
            return exc.status_code == 429 or exc.status_code >= 500
        return False

    def chat(
        self,
        messages: list[dict[str, Any]],
        task: Literal["label", "chat"] = "chat",
        temperature: float = 0.7,
        format: str | dict[str, Any] | None = None,
        tools: list[dict[str, Any]] | None = None,
        cancel_event: threading.Event | None = None,
    ) -> LLMResponse:
        model = self._select_model(task)
        attempts = self.settings.llm_max_retries + 1
        last_exception: Exception | None = None

        for attempt in range(attempts):
            if cancel_event is not None and cancel_event.is_set():
                raise LLMRequestCancelledError("LLM chat request cancelled.")
            start_time = time.perf_counter()
            try:
                response = self.client.chat(
                    model=model,
                    messages=messages,
                    stream=False,
                    format=format,
                    tools=tools,
                    options={"temperature": temperature},
                )
                duration = round(time.perf_counter() - start_time, 3)

                input_tokens = response.prompt_eval_count or 0
                output_tokens = response.eval_count or 0

                parsed_tool_calls: list[ToolCall] = []
                raw_tool_calls = getattr(response.message, "tool_calls", None) or []
                for tc in raw_tool_calls:
                    fn = tc.function
                    args = dict(fn.arguments) if fn.arguments else {}
                    parsed_tool_calls.append(ToolCall(name=fn.name, arguments=args))

                logger.info(
                    "Ollama chat completed | task=%s model=%s in_tokens=%d out_tokens=%d duration=%.3fs tool_calls=%d",
                    task,
                    model,
                    input_tokens,
                    output_tokens,
                    duration,
                    len(parsed_tool_calls),
                )

                return LLMResponse(
                    content=response.message.content or "",
                    model=model,
                    input_tokens=input_tokens,
                    output_tokens=output_tokens,
                    duration_seconds=duration,
                    tool_calls=parsed_tool_calls,
                )

            except Exception as exc:
                last_exception = exc
                if not self._is_retryable(exc) or attempt == attempts - 1:
                    logger.error(
                        "Ollama chat failed | task=%s model=%s attempt=%d/%d error=%s",
                        task,
                        model,
                        attempt + 1,
                        attempts,
                        exc,
                    )
                    raise

                backoff = attempt + 1
                logger.warning(
                    "Retrying Ollama chat | task=%s model=%s attempt=%d/%d backoff=%ds error=%s",
                    task,
                    model,
                    attempt + 1,
                    attempts,
                    backoff,
                    exc,
                )
                if cancel_event is not None:
                    if cancel_event.wait(backoff):
                        raise LLMRequestCancelledError(
                            "LLM chat request cancelled during retry backoff."
                        ) from exc
                else:
                    time.sleep(backoff)

        raise RuntimeError("Unreachable retry state") from last_exception

    def stream_chat(
        self,
        messages: list[dict[str, Any]],
        task: Literal["label", "chat"] = "chat",
        temperature: float = 0.7,
        cancel_event: threading.Event | None = None,
    ) -> Iterator[str]:
        model = self._select_model(task)
        attempts = self.settings.llm_max_retries + 1

        for attempt in range(attempts):
            if cancel_event is not None and cancel_event.is_set():
                return
            start_time = time.perf_counter()
            yielded_any = False
            stream_status = "interrupted"
            input_tokens: int | None = None
            output_tokens: int | None = None
            stream: Any = None

            try:
                stream = self.client.chat(
                    model=model,
                    messages=messages,
                    stream=True,
                    options={"temperature": temperature},
                )

                for chunk in stream:
                    if cancel_event is not None and cancel_event.is_set():
                        stream_status = "cancelled"
                        return
                    if chunk.message and chunk.message.content:
                        yielded_any = True
                        yield chunk.message.content

                    if chunk.done:
                        stream_status = "completed"
                        input_tokens = chunk.prompt_eval_count
                        output_tokens = chunk.eval_count

                return

            except GeneratorExit:
                stream_status = "cancelled"
                raise

            except Exception as exc:
                stream_status = "failed"

                if (
                    not yielded_any
                    and self._is_retryable(exc)
                    and attempt < attempts - 1
                ):
                    backoff = attempt + 1
                    logger.warning(
                        "Retrying Ollama stream before output | task=%s model=%s attempt=%d/%d backoff=%ds error=%s",
                        task,
                        model,
                        attempt + 1,
                        attempts,
                        backoff,
                        exc,
                    )
                    if cancel_event is not None:
                        if cancel_event.wait(backoff):
                            stream_status = "cancelled"
                            return
                    else:
                        time.sleep(backoff)
                    continue

                logger.error(
                    "Ollama stream failed | task=%s model=%s attempt=%d/%d yielded_any=%s error=%s",
                    task,
                    model,
                    attempt + 1,
                    attempts,
                    yielded_any,
                    exc,
                )
                raise

            finally:
                close_fn = getattr(stream, "close", None)
                if callable(close_fn):
                    try:
                        close_fn()
                    except Exception:
                        pass
                duration = round(time.perf_counter() - start_time, 3)
                logger.info(
                    "Ollama stream attempt finished | status=%s task=%s model=%s attempt=%d/%d in_tokens=%s out_tokens=%s duration=%.3fs",
                    stream_status,
                    task,
                    model,
                    attempt + 1,
                    attempts,
                    input_tokens,
                    output_tokens,
                    duration,
                )
