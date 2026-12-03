from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class AgentRequest(BaseModel):
    query: str
    knowledge_base_id: Optional[str] = None
    modalities: Optional[List[str]] = None
    top_k: int = Field(default=5, ge=1)


class AgentResponse(BaseModel):
    response: str
    sources: List[Dict[str, Any]] = []
    knowledge_base_id: Optional[str] = None
