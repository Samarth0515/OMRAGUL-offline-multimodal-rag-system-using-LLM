import logging
import uuid
from typing import List, Optional

from app.config.settings import settings
from app.models.video_models import (
    TranscriptSegment,
    VideoFrameInfo,
    TemporalFusedSegment,
    VideoChunk,
    VideoMetadata
)

logger = logging.getLogger(__name__)


class VideoFusionService:

    @staticmethod
    def format_timestamp(seconds: float) -> str:
        """Formats seconds into HH:MM:SS string."""
        total_seconds = max(0, int(round(seconds)))
        hours = total_seconds // 3600
        minutes = (total_seconds % 3600) // 60
        secs = total_seconds % 60
        return f"{hours:02d}:{minutes:02d}:{secs:02d}"

    @classmethod
    def format_time_range(cls, start_sec: float, end_sec: float) -> str:
        """Formats start and end seconds into 'HH:MM:SS–HH:MM:SS'."""
        return f"{cls.format_timestamp(start_sec)}–{cls.format_timestamp(end_sec)}"

    @classmethod
    def fuse_multimodal_content(
        cls,
        metadata: VideoMetadata,
        transcription_segments: List[TranscriptSegment],
        frames: List[VideoFrameInfo],
        segment_duration_seconds: Optional[float] = None
    ) -> List[TemporalFusedSegment]:
        """
        Temporally fuses audio transcripts, frame OCR text, and vision descriptions
        into aligned temporal segments across the video duration.
        """
        window_duration = segment_duration_seconds or settings.VIDEO_SEGMENT_DURATION_SECONDS
        total_duration = max(metadata.duration_seconds, 1.0)

        # Build list of time windows
        windows = []
        current_time = 0.0
        while current_time < total_duration:
            next_time = min(current_time + window_duration, total_duration)
            windows.append((round(current_time, 2), round(next_time, 2)))
            current_time = next_time

        if not windows:
            windows.append((0.0, round(total_duration, 2)))

        fused_segments: List[TemporalFusedSegment] = []

        for idx, (w_start, w_end) in enumerate(windows):
            segment_id = f"video-segment-{idx + 1:03d}"
            display_timestamp = cls.format_time_range(w_start, w_end)

            # 1. Spoken transcript within this temporal window
            overlapping_speech = [
                s.text.strip() for s in transcription_segments
                if s.start_time < w_end and s.end_time >= w_start and s.text.strip()
            ]
            transcript_text = " ".join(overlapping_speech).strip()

            # 2. Frames in this temporal window
            is_last_window = (idx == len(windows) - 1)
            window_frames = [
                f for f in frames
                if (w_start <= f.timestamp < w_end) or (is_last_window and w_start <= f.timestamp <= w_end)
            ]

            # If no frames fall in this window, but frames exist overall, pick the closest frame
            if not window_frames and frames:
                closest_frame = min(frames, key=lambda f: abs(f.timestamp - (w_start + w_end) / 2.0))
                if abs(closest_frame.timestamp - (w_start + w_end) / 2.0) <= window_duration:
                    window_frames = [closest_frame]

            frame_timestamps = [f.timestamp for f in window_frames]

            # 3. Deduplicate OCR text from window frames
            ocr_items = []
            seen_ocr = set()
            for f in window_frames:
                clean_ocr = f.ocr_text.strip()
                if clean_ocr and clean_ocr not in seen_ocr:
                    seen_ocr.add(clean_ocr)
                    ocr_items.append(clean_ocr)
            ocr_text = "\n".join(ocr_items).strip()

            # 4. Deduplicate visual descriptions from window frames
            vision_items = []
            seen_vision = set()
            for f in window_frames:
                clean_vis = f.visual_description.strip()
                if clean_vis and clean_vis not in seen_vision:
                    seen_vision.add(clean_vis)
                    vision_items.append(clean_vis)
            visual_description = " ".join(vision_items).strip()

            # 5. Determine active modalities
            modalities = []
            if transcript_text:
                modalities.append("audio")
            if ocr_text:
                modalities.append("ocr")
            if visual_description:
                modalities.append("vision")

            # Only append segment if at least one modality has content or frames exist
            if modalities or frame_timestamps:
                fused_segments.append(TemporalFusedSegment(
                    segment_id=segment_id,
                    start_time=w_start,
                    end_time=w_end,
                    display_timestamp=display_timestamp,
                    transcript=transcript_text,
                    ocr_text=ocr_text,
                    visual_description=visual_description,
                    frame_timestamps=frame_timestamps,
                    modalities=modalities
                ))

        logger.info(
            "Constructed %d temporal fused segments for video '%s'",
            len(fused_segments), metadata.filename
        )
        return fused_segments

    @classmethod
    def format_chunk_text(
        cls,
        filename: str,
        display_timestamp: str,
        transcript: str,
        ocr_text: str,
        visual_description: str
    ) -> str:
        """
        Formats aligned multimodal information into a clean, structured textual
        representation optimized for semantic text embedding (BGE-M3) and RAG retrieval.
        """
        sections = [
            f"Video: {filename}",
            f"Time range: {display_timestamp}"
        ]

        if transcript:
            sections.append(f"\nSpeech:\n{transcript}")

        if ocr_text:
            sections.append(f"\nOn-screen text:\n{ocr_text}")

        if visual_description:
            sections.append(f"\nVisual context:\n{visual_description}")

        return "\n".join(sections).strip()

    @classmethod
    def create_video_chunks(
        cls,
        filename: str,
        fused_segments: List[TemporalFusedSegment],
        document_id: Optional[str] = None,
        knowledge_base_id: Optional[str] = None
    ) -> List[VideoChunk]:
        """
        Transforms temporal fused segments into VideoChunk entities ready for
        temporary staging, BGE-M3 embedding generation, and FAISS indexing.
        """
        chunks: List[VideoChunk] = []

        for idx, seg in enumerate(fused_segments):
            formatted_text = cls.format_chunk_text(
                filename=filename,
                display_timestamp=seg.display_timestamp,
                transcript=seg.transcript,
                ocr_text=seg.ocr_text,
                visual_description=seg.visual_description
            )

            # Extract scene IDs if any
            chunk_id = f"chunk_{document_id or 'doc'}_{idx:03d}_{uuid.uuid4().hex[:8]}"

            chunk = VideoChunk(
                chunk_id=chunk_id,
                chunk_index=idx,
                document_id=document_id,
                knowledge_base_id=knowledge_base_id,
                source_type="VIDEO",
                source_filename=filename,
                start_time=seg.start_time,
                end_time=seg.end_time,
                display_timestamp=seg.display_timestamp,
                frame_timestamps=seg.frame_timestamps,
                modalities=seg.modalities,
                extracted_text=formatted_text,
                ocr_content=seg.ocr_text,
                visual_descriptions=seg.visual_description,
                speech_content=seg.transcript,
                processing_status="COMPLETED"
            )
            chunks.append(chunk)

        logger.info(
            "Generated %d timestamp-aware video chunks for document '%s'",
            len(chunks), document_id or filename
        )
        return chunks
