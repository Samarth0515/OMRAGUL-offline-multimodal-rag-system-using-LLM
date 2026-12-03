import logging
import os
import shutil
import tempfile
from typing import Optional
from fastapi import APIRouter, File, Form, HTTPException, UploadFile, status

from app.config.settings import settings
from app.models.video_models import VideoMetadata, VideoProcessingResult
from app.services.video_metadata_service import VideoMetadataService
from app.services.video_service import VideoService
from app.services.vision_service import VisionService

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/api/v1/multimodal/video",
    tags=["Video Processing"]
)


def _get_temp_dir() -> str:
    temp_dir = settings.VIDEO_TEMP_DIRECTORY
    os.makedirs(temp_dir, exist_ok=True)
    return temp_dir


@router.post("/process", response_model=VideoProcessingResult)
async def process_video_endpoint(
    file: Optional[UploadFile] = File(None),
    file_path: Optional[str] = Form(None),
    filename: Optional[str] = Form(None),
    document_id: Optional[str] = Form(None),
    knowledge_base_id: Optional[str] = Form(None)
):
    """
    Ingests and processes a video file:
    - Metadata extraction
    - Keyframe & scene change extraction
    - Audio extraction & speech-to-text transcription
    - Frame OCR
    - Offline vision model analysis
    - Temporal multimodal fusion
    - Timestamp-aware chunk generation
    """
    if not settings.VIDEO_PROCESSING_ENABLED:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Video processing is currently disabled by server configuration."
        )

    if not file and not file_path:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Either a video file upload or a local file_path must be provided."
        )

    temp_created = False
    target_path = file_path
    resolved_filename = filename or (file.filename if file else os.path.basename(file_path or "video.mp4"))

    try:
        if file:
            suffix = os.path.splitext(file.filename or "")[1] or ".mp4"
            fd, temp_file_path = tempfile.mkstemp(suffix=suffix, dir=_get_temp_dir())
            os.close(fd)
            temp_created = True
            target_path = temp_file_path

            # Stream write uploaded bytes
            with open(target_path, "wb") as f:
                shutil.copyfileobj(file.file, f)
        else:
            if not os.path.exists(target_path):
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Specified local video file_path does not exist: {target_path}"
                )

        result = await VideoService.process_video(
            video_path=target_path,
            original_filename=resolved_filename,
            document_id=document_id,
            knowledge_base_id=knowledge_base_id
        )
        return result

    except ValueError as e:
        logger.warning("Video validation/processing error: %s", str(e))
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e)
        )
    except FileNotFoundError as e:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(e)
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.error("Unhandled error in video processing endpoint: %s", str(e), exc_info=True)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Video processing failed: {str(e)}"
        )
    finally:
        if temp_created and target_path and os.path.exists(target_path):
            try:
                os.remove(target_path)
            except Exception as e:
                logger.debug("Failed to remove temporary video file %s: %s", target_path, str(e))


@router.post("/metadata", response_model=VideoMetadata)
async def extract_metadata_endpoint(
    file: Optional[UploadFile] = File(None),
    file_path: Optional[str] = Form(None),
    filename: Optional[str] = Form(None)
):
    """
    Extracts comprehensive metadata from a video file without performing full
    transcription or frame extraction.
    """
    if not file and not file_path:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Either a video file upload or a local file_path must be provided."
        )

    temp_created = False
    target_path = file_path
    resolved_filename = filename or (file.filename if file else os.path.basename(file_path or "video.mp4"))

    try:
        if file:
            suffix = os.path.splitext(file.filename or "")[1] or ".mp4"
            fd, temp_file_path = tempfile.mkstemp(suffix=suffix, dir=_get_temp_dir())
            os.close(fd)
            temp_created = True
            target_path = temp_file_path

            with open(target_path, "wb") as f:
                shutil.copyfileobj(file.file, f)
        else:
            if not os.path.exists(target_path):
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Specified local video file_path does not exist: {target_path}"
                )

        metadata = VideoMetadataService.extract_metadata(target_path, resolved_filename)
        return metadata

    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e)
        )
    except Exception as e:
        logger.error("Metadata extraction error: %s", str(e))
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to extract video metadata: {str(e)}"
        )
    finally:
        if temp_created and target_path and os.path.exists(target_path):
            try:
                os.remove(target_path)
            except Exception:
                pass


@router.get("/diagnostics")
async def video_diagnostics():
    """Returns diagnostics for video processing dependencies."""
    ffmpeg_available = False
    ffprobe_available = False
    try:
        VideoMetadataService.get_ffmpeg_path()
        ffmpeg_available = True
    except Exception:
        pass

    try:
        VideoMetadataService.get_ffprobe_path()
        ffprobe_available = True
    except Exception:
        pass

    vision_model_ready = await VisionService.check_model_available()

    return {
        "status": "UP",
        "service": "multimodal-service",
        "video_processing_enabled": settings.VIDEO_PROCESSING_ENABLED,
        "ffmpeg_available": ffmpeg_available,
        "ffprobe_available": ffprobe_available,
        "vision_model_configured": settings.VIDEO_VISION_MODEL,
        "vision_model_ready": vision_model_ready,
        "ocr_enabled": settings.VIDEO_OCR_ENABLED,
        "transcription_enabled": settings.VIDEO_TRANSCRIPTION_ENABLED,
        "whisper_model": settings.WHISPER_MODEL
    }
