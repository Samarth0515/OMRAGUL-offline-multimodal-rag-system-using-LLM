from typing import List, Optional
from pydantic import BaseModel


class OCRResponse(BaseModel):
    text: str


class PDFResponse(BaseModel):
    text: str
    pages: int


class ChunkResponse(BaseModel):
    chunks: list[str]
    total_chunks: int


class SpeechSegment(BaseModel):
    start_time: float
    end_time: float
    text: str


class SpeechResponse(BaseModel):
    text: str
    language: Optional[str] = "en"
    duration: Optional[float] = 0.0
    has_speech: Optional[bool] = True
    segments: Optional[List[SpeechSegment]] = []
    chunk_count: Optional[int] = 1
