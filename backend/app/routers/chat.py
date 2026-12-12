from typing import Annotated

from fastapi import APIRouter, Depends, Request
from fastapi.responses import StreamingResponse

from backend.app.dependencies import require_permission
from backend.app.llm.client import LLMClient
from backend.app.models.user import User
from backend.app.schemas.chat import ChatRequest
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
) -> StreamingResponse:
    return StreamingResponse(
        stream_chat_events(
            user=current_user,
            messages=payload.messages,
            sales_service=sales_service,
            llm_client=llm_client,
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
