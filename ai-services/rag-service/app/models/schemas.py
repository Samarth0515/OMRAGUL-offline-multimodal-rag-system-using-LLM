from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class QueryRequest(BaseModel):
    query: str


class QueryEmbeddingResponse(BaseModel):
    query: str
    embedding: List[float]
    dimensions: int


class IndexRequest(BaseModel):
    chunks: List[Dict[str, Any]]
    knowledge_base_id: Optional[str] = None


class IndexResponse(BaseModel):
    indexed: int
    knowledge_base_id: Optional[str] = None


class SearchRequest(BaseModel):
    query: str
    top_k: int = Field(default=5, ge=1)
    knowledge_base_id: Optional[str] = None
    modalities: Optional[List[str]] = None


class SearchResult(BaseModel):
    score: float
    document: Dict[str, Any]
    text: Optional[str] = None
    modality: Optional[str] = None
    document_id: Optional[str] = None
    source_filename: Optional[str] = None
    chunk_index: Optional[int] = None


class SearchResponse(BaseModel):
    results: List[SearchResult]
    knowledge_base_id: Optional[str] = None
    total_found: Optional[int] = None
    embedding_latency_ms: Optional[float] = None
    search_latency_ms: Optional[float] = None
    total_latency_ms: Optional[float] = None
