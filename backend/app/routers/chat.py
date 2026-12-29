import threading
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from backend.app.database.session import get_db
from backend.app.dependencies import require_permission
from backend.app.llm.client import LLMClient
from backend.app.models.chat_log import ChatLog
from backend.app.models.user import User
from backend.app.schemas.chat import (
    ChatFeedbackRequest,
    ChatFeedbackResponse,
    ChatRequest,
)
from backend.app.services.chat_service import stream_chat_events
from backend.app.services.sales_service import SalesService

router = APIRouter(tags=["Chat"])

ChatUser = Annotated[User, Depends(require_permission("use_ai_chat"))]


def get_sales_service(request: Request) -> SalesService:
    return request.app.state.sales_service


def get_llm_client(request: Request) -> LLMClient:
    client = getattr(request.app.state, "llm_client", None)
    if client is None:
        client = LLMClient()
        request.app.state.llm_client = client
    return client


@router.post(
    "/chat",
    summary="Stream AI sales analytics chat",
    description=(
        "Stream a sales analytics assistant response as Server-Sent Events (SSE). "
        "Requires authentication and the use_ai_chat permission."
    ),
)
def chat(
    payload: ChatRequest,
    current_user: ChatUser,
    sales_service: Annotated[SalesService, Depends(get_sales_service)],
    llm_client: Annotated[LLMClient, Depends(get_llm_client)],
    db: Annotated[Session, Depends(get_db)],
) -> StreamingResponse:
    cancel_event = threading.Event()
    event_stream = stream_chat_events(
        user=current_user,
        messages=payload.messages,
        sales_service=sales_service,
        llm_client=llm_client,
        db=db,
        cancel_event=cancel_event,
    )

    def _cancellable_stream():
        try:
            yield from event_stream
        finally:
            cancel_event.set()
            close_fn = getattr(event_stream, "close", None)
            if callable(close_fn):
                close_fn()

    return StreamingResponse(
        _cancellable_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post(
    "/chat/feedback",
    response_model=ChatFeedbackResponse,
    summary="Submit thumbs-up or thumbs-down feedback for a chat response",
)
def submit_chat_feedback(
    payload: ChatFeedbackRequest,
    current_user: ChatUser,
    db: Annotated[Session, Depends(get_db)],
) -> ChatFeedbackResponse:
    log_entry = db.get(ChatLog, payload.log_id)
    if log_entry is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Chat log entry not found.",
        )
    if log_entry.user_id != current_user.user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only submit feedback for your own chat interactions.",
        )
    log_entry.feedback = payload.feedback
    db.commit()
    return ChatFeedbackResponse(log_id=log_entry.log_id, feedback=payload.feedback)
