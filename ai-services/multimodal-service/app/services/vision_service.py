import asyncio
import base64
import io
import logging
from typing import Optional, Tuple
import httpx
from PIL import Image

from app.config.settings import settings

logger = logging.getLogger(__name__)

CONTROLLED_FRAME_VISION_PROMPT = (
    "Analyze this video frame for an offline multimodal knowledge retrieval system. "
    "Provide an objective, concise description of observable visual content only:\n"
    "- Key visual objects, diagrams, slides, or user interface elements\n"
    "- Visible actions, workflows, or architectural components\n"
    "Do not extrapolate, assume, or invent information not clearly observable in the frame."
)


class VisionService:

    @classmethod
    async def check_model_available(cls) -> bool:
        """Checks if the configured vision model is loaded and ready in Ollama."""
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                res = await client.get(f"{settings.OLLAMA_BASE_URL}/api/tags")
                if res.status_code != 200:
                    return False
                data = res.json()
                models = data.get("models", [])
                target = settings.OLLAMA_VISION_MODEL.lower()
                for m in models:
                    name = m.get("name", "").lower()
                    if target in name or name.startswith(target):
                        return True
                return False
        except Exception as e:
            logger.debug("Failed to check Ollama vision model availability: %s", str(e))
            return False

    @classmethod
    async def analyze_image(
        cls,
        image_bytes: bytes,
        prompt: str = CONTROLLED_FRAME_VISION_PROMPT,
        timeout: float = 60.0,
        max_retries: int = 2
    ) -> str:
        """
        Sends an image to the local Ollama vision model with timeout and retry logic.
        """
        image_base64 = base64.b64encode(image_bytes).decode("utf-8")

        payload = {
            "model": settings.OLLAMA_VISION_MODEL,
            "messages": [
                {
                    "role": "user",
                    "content": prompt,
                    "images": [image_base64]
                }
            ],
            "stream": False,
            "options": {
                "temperature": 0.1,  # Low temperature for factual, deterministic descriptions
                "num_predict": 256   # Concise factual summaries
            }
        }

        last_error = None
        for attempt in range(max_retries):
            try:
                async with httpx.AsyncClient(timeout=timeout) as client:
                    response = await client.post(
                        f"{settings.OLLAMA_BASE_URL}/api/chat",
                        json=payload
                    )
                    response.raise_for_status()
                    data = response.json()
                    content = data.get("message", {}).get("content", "").strip()
                    if content:
                        return content
                    raise ValueError("Empty vision response content received from Ollama.")
            except Exception as e:
                last_error = e
                logger.warning(
                    "Ollama vision inference attempt %d/%d failed: %s",
                    attempt + 1, max_retries, str(e)
                )
                if attempt < max_retries - 1:
                    await asyncio.sleep(1.0 * (attempt + 1))

        raise RuntimeError(f"Vision analysis failed after {max_retries} attempts: {str(last_error)}")

    @classmethod
    async def analyze_frame_pil(
        cls,
        pil_image: Image.Image,
        prompt: str = CONTROLLED_FRAME_VISION_PROMPT,
        max_dimension: int = 768
    ) -> Tuple[str, str, Optional[str]]:
        """
        Helper for video frame analysis. Downscales image if needed for efficient
        inference, converts to JPEG bytes, and handles degraded failure gracefully.
        Returns: (description, status, error_message)
        """
        if not settings.VIDEO_VISION_ENABLED:
            return "", "DISABLED", None

        # Resize for fast vision inference
        img = pil_image.copy()
        if max(img.size) > max_dimension:
            img.thumbnail((max_dimension, max_dimension), Image.Resampling.LANCZOS)

        buffer = io.BytesIO()
        img.save(buffer, format="JPEG", quality=85)
        image_bytes = buffer.getvalue()

        try:
            description = await cls.analyze_image(image_bytes, prompt=prompt, timeout=45.0, max_retries=2)
            return description, "PROCESSED", None
        except Exception as e:
            logger.warning("Vision analysis degraded for frame: %s", str(e))
            return "", "DEGRADED", str(e)
