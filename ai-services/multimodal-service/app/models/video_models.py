from typing import Optional, List
from pydantic import BaseModel, Field
from datetime import datetime, timezone


class VideoMetadata(BaseModel):
    filename: str
    file_size_bytes: int
    duration_seconds: float
    format_name: str
    video_codec: Optional[str] = None
    audio_codec: Optional[str] = None
    resolution: Optional[str] = None
    width: Optional[int] = None
    height: Optional[int] = None
    fps: Optional[float] = None
    bitrate: Optional[int] = None
    has_audio: bool = False
    audio_channels: Optional[int] = None
    audio_sample_rate: Optional[int] = None
    has_subtitles: bool = False
    stream_count: int = 0
    rotation: int = 0
    processed_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())


class VideoFrameInfo(BaseModel):
    frame_id: str
    frame_number: int
    timestamp: float
    scene_id: int = 0
    width: int
    height: int
    frame_quality: float = 0.0
    ocr_text: str = ""
    visual_description: str = ""
    status: str = "EXTRACTED"  # EXTRACTED, PROCESSED, DEGRADED, FAILED
    error_message: Optional[str] = None


class TranscriptSegment(BaseModel):
    segment_id: str
    start_time: float
    end_time: float
    text: str
    language: str = "en"
    confidence: Optional[float] = None


class TemporalFusedSegment(BaseModel):
    segment_id: str
    start_time: float
    end_time: float
    display_timestamp: str
    transcript: str = ""
    ocr_text: str = ""
    visual_description: str = ""
    frame_timestamps: List[float] = Field(default_factory=list)
    modalities: List[str] = Field(default_factory=list)


class VideoChunk(BaseModel):
    chunk_id: str
    chunk_index: int
    document_id: Optional[str] = None
    knowledge_base_id: Optional[str] = None
    source_type: str = "VIDEO"
    source_filename: str
    start_time: float
    end_time: float
    display_timestamp: str
    scene_identifiers: List[int] = Field(default_factory=list)
    frame_timestamps: List[float] = Field(default_factory=list)
    modalities: List[str] = Field(default_factory=list)
    extracted_text: str
    ocr_content: str = ""
    visual_descriptions: str = ""
    speech_content: str = ""
    processing_status: str = "COMPLETED"


class VideoProcessingResult(BaseModel):
    document_id: Optional[str] = None
    knowledge_base_id: Optional[str] = None
    filename: str
    metadata: VideoMetadata
    frames_extracted: int = 0
    scenes_detected: int = 0
    has_audio: bool = False
    audio_language: Optional[str] = None
    transcription_segments: List[TranscriptSegment] = Field(default_factory=list)
    frames: List[VideoFrameInfo] = Field(default_factory=list)
    fused_segments: List[TemporalFusedSegment] = Field(default_factory=list)
    chunks: List[VideoChunk] = Field(default_factory=list)
    chunk_texts: List[str] = Field(default_factory=list)
    combined_text: str = ""
    vision_status: str = "COMPLETED"  # COMPLETED, DEGRADED, DISABLED, FAILED
    overall_status: str = "SUCCESS"  # SUCCESS, PARTIAL_SUCCESS, FAILED
    processing_duration_seconds: float = 0.0
