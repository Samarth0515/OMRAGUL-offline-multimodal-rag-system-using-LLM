import os
import sys
import pytest
from unittest.mock import patch, MagicMock

sys.path.insert(0, os.path.abspath("ai-services/multimodal-service"))

from app.config.settings import settings
from app.models.video_models import VideoMetadata, VideoProcessingResult, VideoFrameInfo
from app.services.video_metadata_service import (
    VideoMetadataService,
    SUPPORTED_VIDEO_EXTENSIONS
)
from app.services.video_frame_service import VideoFrameService
from app.services.video_audio_service import VideoAudioService
from app.services.ocr_service import OCRService
from app.services.vision_service import VisionService
from app.services.video_fusion_service import VideoFusionService
from app.services.video_service import VideoService

FIXTURES_DIR = os.path.abspath("storage/test_fixtures/videos")
VALID_MP4 = os.path.join(FIXTURES_DIR, "valid_test.mp4")
NO_AUDIO_MP4 = os.path.join(FIXTURES_DIR, "no_audio.mp4")
TEXT_SLIDE_MP4 = os.path.join(FIXTURES_DIR, "text_slide.mp4")
MULTISCENE_MP4 = os.path.join(FIXTURES_DIR, "multiscene.mp4")
STATIC_SLIDE_MP4 = os.path.join(FIXTURES_DIR, "static_presentation.mp4")
CORRUPTED_MP4 = os.path.join(FIXTURES_DIR, "corrupted.mp4")
UNSUPPORTED_FLV = os.path.join(FIXTURES_DIR, "unsupported.flv")
ROTATED_MP4 = os.path.join(FIXTURES_DIR, "rotated.mp4")


class TestVideoProcessing:

    def test_vid_001_valid_mp4_metadata(self):
        """VID-001: Valid MP4 metadata extraction succeeds."""
        metadata = VideoMetadataService.extract_metadata(VALID_MP4, "valid_test.mp4")
        assert metadata.filename == "valid_test.mp4"
        assert metadata.duration_seconds > 0
        assert metadata.width == 640
        assert metadata.height == 360
        assert metadata.has_audio is True
        assert metadata.video_codec is not None

    def test_vid_002_unsupported_format(self):
        """VID-002: Unsupported video format raises controlled validation error."""
        with pytest.raises(ValueError, match="Unsupported video file format"):
            VideoMetadataService.validate_video_file(UNSUPPORTED_FLV, "unsupported.flv")

    def test_vid_003_corrupted_video(self):
        """VID-003: Corrupted video raises descriptive error safely."""
        with pytest.raises(ValueError, match="Corrupted or invalid video media stream"):
            VideoMetadataService.extract_metadata(CORRUPTED_MP4, "corrupted.mp4")

    def test_vid_004_video_without_audio(self):
        """VID-004: Video without audio stream succeeds in visual metadata & extraction."""
        metadata = VideoMetadataService.extract_metadata(NO_AUDIO_MP4, "no_audio.mp4")
        assert metadata.has_audio is False

        segments, lang = VideoAudioService.extract_and_transcribe_audio(NO_AUDIO_MP4, has_audio=False)
        assert segments == []
        assert lang is None

    def test_vid_005_timestamped_transcription_segment_model(self):
        """VID-005: Transcription segments are timestamped and structured."""
        from app.models.video_models import TranscriptSegment
        seg = TranscriptSegment(
            segment_id="audio-001",
            start_time=15.2,
            end_time=24.8,
            text="The system administrator approves the uploaded document.",
            language="en"
        )
        assert seg.segment_id == "audio-001"
        assert seg.start_time == 15.2
        assert seg.end_time == 24.8
        assert "approves" in seg.text

    def test_vid_006_video_containing_visible_text(self):
        """VID-006: OCR extracts text from video frames with visible text."""
        frames = VideoFrameService.extract_keyframes(TEXT_SLIDE_MP4, frame_interval_seconds=1.0)
        assert len(frames) > 0

        # Run OCR on the first extracted frame
        _, pil_img = frames[0]
        ocr_result = OCRService.extract_frame_text(pil_img)
        assert len(ocr_result) > 0
        assert "OMRAGUL" in ocr_result.upper() or "ARCHITECTURE" in ocr_result.upper()

    def test_vid_007_controlled_vision_prompt(self):
        """VID-007: Vision service uses controlled factual prompt."""
        from app.services.vision_service import CONTROLLED_FRAME_VISION_PROMPT
        assert "observable visual content" in CONTROLLED_FRAME_VISION_PROMPT
        assert "Do not extrapolate" in CONTROLLED_FRAME_VISION_PROMPT

    def test_vid_008_static_presentation_duplicate_suppression(self):
        """VID-008: Static presentation frames are deduplicated."""
        # 10s static video at 1s interval would produce 10 frames without dedup
        frames = VideoFrameService.extract_keyframes(STATIC_SLIDE_MP4, frame_interval_seconds=1.0)
        # Should be reduced to 1 or 2 unique keyframes
        assert len(frames) <= 3

    def test_vid_009_scene_change_detection(self):
        """VID-009: Important scene changes are captured."""
        frames = VideoFrameService.extract_keyframes(MULTISCENE_MP4, frame_interval_seconds=2.0)
        scene_ids = set(f.scene_id for f, _ in frames)
        assert len(scene_ids) >= 2  # Captured multiple distinct scenes

    def test_vid_010_oversized_video_rejected(self):
        """VID-010: Oversized video rejected according to configuration."""
        with patch.object(settings, "VIDEO_MAX_FILE_SIZE_MB", 0):  # 0 MB threshold
            with pytest.raises(ValueError, match="exceeds configured maximum limit"):
                VideoMetadataService.validate_video_file(VALID_MP4, "valid_test.mp4")

    def test_vid_011_duration_limit_rejected(self):
        """VID-011: Video exceeding duration limit rejected safely."""
        with patch.object(settings, "VIDEO_MAX_DURATION_SECONDS", 1):  # 1s limit
            with pytest.raises(ValueError, match="exceeds maximum allowed duration"):
                VideoMetadataService.extract_metadata(VALID_MP4, "valid_test.mp4")

    def test_vid_012_vision_model_unavailable_degraded_status(self):
        """VID-012: Vision model unavailable results in explicit degraded status without crashing."""
        from PIL import Image
        test_img = Image.new("RGB", (100, 100), color=(128, 128, 128))
        # VisionService will fail connection to fake port
        with patch.object(settings, "OLLAMA_BASE_URL", "http://127.0.0.1:59999"):
            desc, status, err = asyncio_run(VisionService.analyze_frame_pil(test_img))
            assert status == "DEGRADED"
            assert err is not None

    def test_vid_013_ffmpeg_available(self):
        """VID-013: FFmpeg and FFprobe binary availability check."""
        ffmpeg = VideoMetadataService.get_ffmpeg_path()
        ffprobe = VideoMetadataService.get_ffprobe_path()
        assert os.path.isfile(ffmpeg)
        assert os.path.isfile(ffprobe)

    def test_vid_014_multimodal_temporal_fusion(self):
        """VID-014: Temporal fusion correctly groups speech, OCR, and vision by timestamp."""
        from app.models.video_models import TranscriptSegment, VideoFrameInfo
        metadata = VideoMetadataService.extract_metadata(VALID_MP4, "valid_test.mp4")

        segments = [
            TranscriptSegment(segment_id="a-1", start_time=0.5, end_time=2.5, text="Hello world", language="en")
        ]
        frames = [
            VideoFrameInfo(
                frame_id="f-1", frame_number=0, timestamp=1.0, scene_id=1,
                width=640, height=360, ocr_text="Title Slide", visual_description="A presentation slide"
            )
        ]

        fused = VideoFusionService.fuse_multimodal_content(
            metadata=metadata,
            transcription_segments=segments,
            frames=frames,
            segment_duration_seconds=30.0
        )

        assert len(fused) >= 1
        seg = fused[0]
        assert seg.transcript == "Hello world"
        assert seg.ocr_text == "Title Slide"
        assert seg.visual_description == "A presentation slide"
        assert "audio" in seg.modalities
        assert "ocr" in seg.modalities
        assert "vision" in seg.modalities

    def test_vid_015_chunk_generation_timestamp_headers(self):
        """VID-015: Chunk generation formats clear timestamps and source headers."""
        metadata = VideoMetadataService.extract_metadata(VALID_MP4, "valid_test.mp4")
        fused = VideoFusionService.fuse_multimodal_content(
            metadata=metadata,
            transcription_segments=[],
            frames=[
                VideoFrameInfo(
                    frame_id="f-1", frame_number=0, timestamp=0.0, scene_id=1,
                    width=640, height=360, ocr_text="Slide Content", visual_description="Diagram"
                )
            ]
        )
        chunks = VideoFusionService.create_video_chunks("valid_test.mp4", fused, document_id="doc-123")
        assert len(chunks) >= 1
        chunk = chunks[0]
        assert chunk.document_id == "doc-123"
        assert chunk.source_type == "VIDEO"
        assert "Video: valid_test.mp4" in chunk.extracted_text
        assert "Time range:" in chunk.extracted_text

    def test_vid_016_empty_file_rejected(self):
        """VID-016: Empty (0-byte) video file rejected safely."""
        empty_path = os.path.join(FIXTURES_DIR, "empty.mp4")
        with open(empty_path, "wb") as f:
            pass
        try:
            with pytest.raises(ValueError, match="empty"):
                VideoMetadataService.validate_video_file(empty_path, "empty.mp4")
        finally:
            if os.path.exists(empty_path):
                os.remove(empty_path)

    def test_vid_017_max_frames_bounded(self):
        """VID-017: Max frames parameter bounds extraction strictly."""
        frames = VideoFrameService.extract_keyframes(VALID_MP4, frame_interval_seconds=0.1, max_frames=2)
        assert len(frames) <= 2

    def test_vid_018_rotation_metadata(self):
        """VID-018: Video with rotation metadata is parsed correctly."""
        metadata = VideoMetadataService.extract_metadata(ROTATED_MP4, "rotated.mp4")
        assert metadata.rotation in (90, 180, 270)

    def test_vid_019_silent_video_pipeline(self):
        """VID-019: Silent video completes end-to-end without generating false transcripts."""
        result = asyncio_run(VideoService.process_video(NO_AUDIO_MP4, "no_audio.mp4", document_id="doc-silent"))
        assert result.has_audio is False
        assert result.transcription_segments == []
        assert len(result.chunks) >= 1

    def test_vid_020_end_to_end_pipeline_result(self):
        """VID-020: Full pipeline execution returns complete structured result."""
        result = asyncio_run(VideoService.process_video(TEXT_SLIDE_MP4, "text_slide.mp4", document_id="doc-e2e"))
        assert result.document_id == "doc-e2e"
        assert result.metadata.width == 640
        assert len(result.frames) > 0
        assert len(result.chunks) > 0
        assert len(result.chunk_texts) > 0
        assert len(result.combined_text) > 0


def asyncio_run(coro):
    import asyncio
    return asyncio.run(coro)
