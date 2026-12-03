import asyncio
import logging
import os
import time
from typing import Optional

from app.config.settings import settings
from app.models.video_models import (
    VideoProcessingResult,
    VideoMetadata
)
from app.services.video_metadata_service import VideoMetadataService
from app.services.video_frame_service import VideoFrameService
from app.services.video_audio_service import VideoAudioService
from app.services.ocr_service import OCRService
from app.services.vision_service import VisionService
from app.services.video_fusion_service import VideoFusionService

logger = logging.getLogger(__name__)


class VideoService:

    @classmethod
    async def process_video(
        cls,
        video_path: str,
        original_filename: str,
        document_id: Optional[str] = None,
        knowledge_base_id: Optional[str] = None
    ) -> VideoProcessingResult:
        """
        Executes the end-to-end video processing pipeline:
        1. File validation
        2. Metadata extraction (FFprobe)
        3. Audio extraction & Whisper speech-to-text
        4. Scene change detection & keyframe extraction
        5. Frame OCR (Tesseract)
        6. Frame vision analysis (Ollama local vision model)
        7. Temporal multimodal content fusion
        8. Timestamp-aware chunk generation
        """
        start_time = time.time()
        logger.info("Starting video processing pipeline for: %s (doc: %s)", original_filename, document_id)

        # Step 1: Validate file
        VideoMetadataService.validate_video_file(video_path, original_filename)

        # Step 2: Extract metadata
        metadata = VideoMetadataService.extract_metadata(video_path, original_filename)
        logger.info(
            "Video metadata extracted for %s: duration=%.2fs, res=%s, audio=%s",
            original_filename, metadata.duration_seconds, metadata.resolution, metadata.has_audio
        )

        # Step 3: Audio extraction & transcription
        transcription_segments = []
        detected_language = None
        if settings.VIDEO_TRANSCRIPTION_ENABLED and metadata.has_audio:
            try:
                transcription_segments, detected_language = VideoAudioService.extract_and_transcribe_audio(
                    video_path=video_path,
                    has_audio=True
                )
            except Exception as e:
                logger.warning("Audio transcription step failed non-fatally for %s: %s", original_filename, str(e))

        # Step 4: Keyframe extraction & scene detection
        frame_items = VideoFrameService.extract_keyframes(
            video_path=video_path,
            rotation=metadata.rotation,
            frame_interval_seconds=settings.VIDEO_FRAME_INTERVAL_SECONDS,
            max_frames=settings.VIDEO_MAX_FRAMES
        )

        # Count unique scenes
        unique_scenes = len(set(f.scene_id for f, _ in frame_items)) if frame_items else 0

        # Step 5 & 6: Frame OCR and Vision Analysis
        processed_frames = []
        vision_degraded_count = 0

        for frame_info, pil_img in frame_items:
            # OCR
            ocr_text = ""
            if settings.VIDEO_OCR_ENABLED:
                try:
                    ocr_text = OCRService.extract_frame_text(pil_img)
                except Exception as e:
                    logger.warning("OCR failed on frame %s: %s", frame_info.frame_id, str(e))

            # Vision
            vis_desc = ""
            vis_status = "SKIPPED"
            vis_err = None
            if settings.VIDEO_VISION_ENABLED:
                vis_desc, vis_status, vis_err = await VisionService.analyze_frame_pil(pil_img)
                if vis_status == "DEGRADED":
                    vision_degraded_count += 1

            frame_info.ocr_text = ocr_text
            frame_info.visual_description = vis_desc
            frame_info.status = vis_status if vis_status != "SKIPPED" else ("PROCESSED" if ocr_text else "EXTRACTED")
            frame_info.error_message = vis_err
            processed_frames.append(frame_info)

        # Step 7: Temporal Multimodal Content Fusion
        fused_segments = VideoFusionService.fuse_multimodal_content(
            metadata=metadata,
            transcription_segments=transcription_segments,
            frames=processed_frames,
            segment_duration_seconds=settings.VIDEO_SEGMENT_DURATION_SECONDS
        )

        # Step 8: Chunk generation
        chunks = VideoFusionService.create_video_chunks(
            filename=original_filename,
            fused_segments=fused_segments,
            document_id=document_id,
            knowledge_base_id=knowledge_base_id
        )

        chunk_texts = [c.extracted_text for c in chunks if c.extracted_text.strip()]
        combined_text = "\n\n---\n\n".join(chunk_texts).strip()

        # If no chunks were generated (e.g. completely black silent video), generate fallback chunk
        if not chunk_texts:
            fallback_text = (
                f"Video: {original_filename}\n"
                f"Time range: 00:00:00–{VideoFusionService.format_timestamp(metadata.duration_seconds)}\n\n"
                f"Visual context:\nVideo recording with duration {metadata.duration_seconds:.1f}s."
            )
            chunk_texts = [fallback_text]
            combined_text = fallback_text

        # Determine vision status
        if not settings.VIDEO_VISION_ENABLED:
            vision_status = "DISABLED"
        elif vision_degraded_count == len(processed_frames) and len(processed_frames) > 0:
            vision_status = "DEGRADED"
        elif vision_degraded_count > 0:
            vision_status = "PARTIAL_DEGRADED"
        else:
            vision_status = "COMPLETED"

        duration_sec = round(time.time() - start_time, 2)
        logger.info(
            "Video processing pipeline completed for %s in %.2fs: %d frames, %d segments, %d chunks",
            original_filename, duration_sec, len(processed_frames), len(fused_segments), len(chunks)
        )

        return VideoProcessingResult(
            document_id=document_id,
            knowledge_base_id=knowledge_base_id,
            filename=original_filename,
            metadata=metadata,
            frames_extracted=len(processed_frames),
            scenes_detected=unique_scenes,
            has_audio=metadata.has_audio,
            audio_language=detected_language,
            transcription_segments=transcription_segments,
            frames=processed_frames,
            fused_segments=fused_segments,
            chunks=chunks,
            chunk_texts=chunk_texts,
            combined_text=combined_text,
            vision_status=vision_status,
            overall_status="SUCCESS" if vision_status != "DEGRADED" else "PARTIAL_SUCCESS",
            processing_duration_seconds=duration_sec
        )
