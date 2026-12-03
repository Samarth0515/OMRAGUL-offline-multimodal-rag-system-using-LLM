from fastapi import APIRouter

from app.models.schemas import AgentRequest, AgentResponse
from app.services.agent_service import AgentService

router = APIRouter(
    prefix="/api/v1/agent",
    tags=["Agent"]
)

agent_service = AgentService()


@router.post("/chat", response_model=AgentResponse)
async def chat(request: AgentRequest):

    result = await agent_service.chat(
        query=request.query,
        knowledge_base_id=request.knowledge_base_id,
        modalities=request.modalities,
        top_k=request.top_k
    )

    return AgentResponse(
        response=result.get("response", ""),
        sources=result.get("sources", []),
        knowledge_base_id=result.get("knowledge_base_id")
    )
