import os
import tempfile

from fastapi import APIRouter, File, HTTPException, UploadFile, Form
from PIL import Image

from app.models.schemas import OCRResponse
from app.services.ocr_service import OCRService

from app.models.schemas import PDFResponse
from app.services.pdf_service import PDFService

from app.models.schemas import ChunkResponse
from app.services.chunk_service import ChunkService

from app.models.schemas import SpeechResponse
from app.services.speech_service import speech_service

from app.services.vision_service import VisionService


router = APIRouter(
    prefix="/api/v1/multimodal",
    tags=["Multimodal"]
)


@router.post("/ocr", response_model=OCRResponse)
async def extract_text_from_image(
    file: UploadFile = File(...)
):

    try:
        image = Image.open(file.file)

        text = OCRService.extract_text(image)

        return OCRResponse(
            text=text
        )

    except Exception as e:
        raise HTTPException(
            status_code=400,
            detail=f"Unable to process image: {str(e)}"
        )


@router.post("/pdf/extract", response_model=PDFResponse)
async def extract_text_from_pdf(
    file: UploadFile = File(...)
):
    if file.content_type != "application/pdf":
        raise HTTPException(
            status_code=400,
            detail="Only PDF files are supported"
        )

    try:
        file_bytes = await file.read()

        if not file_bytes:
            raise HTTPException(
                status_code=400,
                detail="Uploaded PDF is empty"
            )

        text, page_count = PDFService.extract_text(file_bytes)

        if not text:
            raise HTTPException(
                status_code=422,
                detail="No text could be extracted from the PDF"
            )

        return PDFResponse(
            text=text,
            pages=page_count
        )

    except HTTPException:
        raise

    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Unable to process PDF"
        )


@router.post("/chunk", response_model=ChunkResponse)
async def create_chunks(
    text: str
):
    try:
        chunks = ChunkService.create_chunks(text)

        return ChunkResponse(
            chunks=chunks,
            total_chunks=len(chunks)
        )

    except ValueError as e:
        raise HTTPException(
            status_code=400,
            detail=str(e)
        )

    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Unable to create text chunks"
        )

SUPPORTED_AUDIO_EXTENSIONS = {".wav", ".mp3", ".flac", ".ogg", ".m4a", ".aac", ".wma"}


@router.post("/speech/transcribe", response_model=SpeechResponse)
async def transcribe_audio(
    file: UploadFile = File(...)
):
    suffix = os.path.splitext(file.filename or "")[1].lower()
    is_audio_mime = file.content_type and (
        file.content_type.startswith("audio/") or
        file.content_type in {"application/octet-stream", "video/ogg"}
    )
    is_audio_ext = suffix in SUPPORTED_AUDIO_EXTENSIONS

    if not is_audio_mime and not is_audio_ext:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type '{file.content_type}'. Supported audio formats: WAV, MP3, FLAC, OGG, M4A."
        )

    temp_path = None
    try:
        audio_bytes = await file.read()

        if not audio_bytes or len(audio_bytes) == 0:
            raise HTTPException(
                status_code=400,
                detail="Uploaded audio file is empty (0 bytes)"
            )

        with tempfile.NamedTemporaryFile(
            delete=False,
            suffix=suffix or ".wav"
        ) as temp_file:
            temp_file.write(audio_bytes)
            temp_path = temp_file.name

        result = speech_service.transcribe_audio_detailed(
            temp_path,
            filename=file.filename
        )

        return SpeechResponse(
            text=result["text"],
            language=result.get("language", "und"),
            duration=result.get("duration", 0.0),
            has_speech=result.get("has_speech", False),
            segments=result.get("segments", []),
            chunk_count=result.get("chunk_count", 1)
        )

    except HTTPException:
        raise
    except ValueError as e:
        raise HTTPException(
            status_code=400,
            detail=f"Audio decoding failure: {str(e)}"
        )
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Unable to transcribe audio: {str(e)}"
        )
    finally:
        if temp_path and os.path.exists(temp_path):
            try:
                os.remove(temp_path)
            except Exception:
                pass


@router.post("/vision/analyze")
async def analyze_image(
    file: UploadFile = File(...),
    prompt: str = Form(
        "Describe this image in detail. "
        "Extract all important information that could be useful for a RAG system."
    )
):
    try:

        if not file.content_type or not file.content_type.startswith("image/"):
            raise HTTPException(
                status_code=400,
                detail="Only image files are supported"
            )

        image_bytes = await file.read()

        result = await VisionService.analyze_image(
            image_bytes=image_bytes,
            prompt=prompt
        )

        return {
            "filename": file.filename,
            "text": result
        }

    except HTTPException:
        raise

    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Unable to analyze image: {str(e)}"
        )