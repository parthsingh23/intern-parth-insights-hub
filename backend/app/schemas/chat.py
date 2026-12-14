from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class ChatMessage(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        str_strip_whitespace=True,
    )

    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=4000)


class ChatRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    messages: list[ChatMessage] = Field(min_length=1, max_length=20)

    @model_validator(mode="after")
    def validate_conversation(self):
        if self.messages[-1].role != "user":
            raise ValueError("The latest conversation message must be from the user.")

        total_characters = sum(len(message.content) for message in self.messages)

        if total_characters > 12000:
            raise ValueError("Conversation history cannot exceed 12,000 characters.")

        return self


class ChatFeedbackRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    log_id: int = Field(gt=0)
    feedback: Literal["up", "down"]


class ChatFeedbackResponse(BaseModel):
    log_id: int
    feedback: Literal["up", "down"]
