import logging
import pytesseract
from PIL import Image, ImageEnhance, ImageFilter, ImageOps

logger = logging.getLogger(__name__)


class OCRService:

    @staticmethod
    def preprocess_for_ocr(image: Image.Image) -> Image.Image:
        """
        Enhances frame readability for OCR by converting to grayscale,
        normalizing contrast, and sharpening text edges.
        """
        # Convert to grayscale
        gray = image.convert("L")

        # Autocontrast to maximize dynamic range
        contrasted = ImageOps.autocontrast(gray, cutoff=2)

        # Enhance contrast further
        enhancer = ImageEnhance.Contrast(contrasted)
        enhanced = enhancer.enhance(1.5)

        # Mild sharpening filter
        sharpened = enhanced.filter(ImageFilter.SHARPEN)

        return sharpened

    @classmethod
    def extract_text(cls, image: Image.Image) -> str:
        """Standard OCR extraction on input image."""
        try:
            text = pytesseract.image_to_string(image)
            return text.strip()
        except Exception as e:
            logger.warning("OCR extraction failed: %s", str(e))
            return ""

    @classmethod
    def extract_frame_text(cls, image: Image.Image) -> str:
        """
        Optimized OCR extraction for video keyframes (slides, code, UI text).
        Attempts direct extraction, falling back to enhanced preprocessing
        (grayscale, contrast, inversion) if direct extraction yields no text.
        """
        try:
            # 1. First attempt: Direct OCR on source frame (handles color & inverted text natively)
            text = pytesseract.image_to_string(image)
            cleaned_lines = [
                line.strip() for line in text.splitlines()
                if len(line.strip()) > 1
            ]
            if cleaned_lines:
                return "\n".join(cleaned_lines).strip()

            # 2. Second attempt: Preprocessed contrast-enhanced grayscale
            preprocessed = cls.preprocess_for_ocr(image)
            text = pytesseract.image_to_string(preprocessed)
            cleaned_lines = [
                line.strip() for line in text.splitlines()
                if len(line.strip()) > 1
            ]
            if cleaned_lines:
                return "\n".join(cleaned_lines).strip()

            # 3. Third attempt: Inverted grayscale for light-on-dark backgrounds
            inverted = ImageOps.invert(image.convert("L"))
            text = pytesseract.image_to_string(inverted)
            cleaned_lines = [
                line.strip() for line in text.splitlines()
                if len(line.strip()) > 1
            ]
            return "\n".join(cleaned_lines).strip()
        except Exception as e:
            logger.warning("Frame OCR extraction failed: %s", str(e))
            return ""
