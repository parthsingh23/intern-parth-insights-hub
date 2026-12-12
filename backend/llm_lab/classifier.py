import json
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from pydantic import ValidationError

from backend.app.llm import LLMClient
from backend.llm_lab.schemas import NoteClassification

PROMPT_DIR = Path(__file__).resolve().parent / "prompts"

PromptVersion = Literal["v1", "v2"]


@dataclass
class ClassificationOutcome:
    result: NoteClassification | None
    attempts: int
    input_tokens: int
    output_tokens: int
    duration_seconds: float
    error: str | None = None


class NoteClassifier:
    def __init__(
        self,
        llm_client: LLMClient | None = None,
        prompt_version: PromptVersion = "v1",
    ) -> None:
        self.llm_client = llm_client or LLMClient()
        self.prompt_version = prompt_version

        prompt_path = PROMPT_DIR / f"classify_{prompt_version}.md"

        if not prompt_path.is_file():
            raise FileNotFoundError(f"Prompt file not found: {prompt_path}")

        self.system_prompt = prompt_path.read_text(encoding="utf-8")
        self.output_schema = NoteClassification.model_json_schema()

    def classify(
        self,
        note_id: str,
        note_text: str,
    ) -> ClassificationOutcome:
        messages = [
            {
                "role": "system",
                "content": self.system_prompt,
            },
            {
                "role": "user",
                "content": (
                    f"Note ID: {note_id}\n"
                    f"Field note:\n"
                    f"<field_note>\n{note_text}\n</field_note>\n\n"
                    "Classify this note using the required JSON schema."
                ),
            },
        ]

        total_input_tokens = 0
        total_output_tokens = 0
        total_duration = 0.0

        for attempt in range(1, 3):
            response = self.llm_client.chat(
                messages=messages,
                task="label",
                temperature=0.0,
                format=self.output_schema,
            )

            total_input_tokens += response.input_tokens
            total_output_tokens += response.output_tokens
            total_duration += response.duration_seconds

            try:
                result = NoteClassification.model_validate_json(response.content)

                if result.note_id != note_id:
                    raise ValueError(
                        f"Expected note_id {note_id}, " f"received {result.note_id}"
                    )

                return ClassificationOutcome(
                    result=result,
                    attempts=attempt,
                    input_tokens=total_input_tokens,
                    output_tokens=total_output_tokens,
                    duration_seconds=round(total_duration, 3),
                )

            except (ValidationError, ValueError, json.JSONDecodeError) as exc:
                if attempt == 2:
                    return ClassificationOutcome(
                        result=None,
                        attempts=attempt,
                        input_tokens=total_input_tokens,
                        output_tokens=total_output_tokens,
                        duration_seconds=round(total_duration, 3),
                        error=str(exc),
                    )

                messages.extend(
                    [
                        {
                            "role": "assistant",
                            "content": response.content,
                        },
                        {
                            "role": "user",
                            "content": (
                                "Your previous response failed validation.\n"
                                f"Validation error: {exc}\n"
                                "Correct the response and return exactly "
                                "one valid JSON object matching the schema. "
                                "Do not change the note's meaning."
                            ),
                        },
                    ]
                )

        raise RuntimeError("Unexpected classifier state")
