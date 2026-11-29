import logging
import os
from typing import List, Tuple, Optional
import cv2
import numpy as np
from PIL import Image

from app.config.settings import settings
from app.models.video_models import VideoFrameInfo

logger = logging.getLogger(__name__)


class VideoFrameService:

    @staticmethod
    def rotate_frame(frame: np.ndarray, rotation: int) -> np.ndarray:
        """Applies rotation according to metadata degrees (90, 180, 270)."""
        if rotation == 90:
            return cv2.rotate(frame, cv2.ROTATE_90_CLOCKWISE)
        elif rotation == 180:
            return cv2.rotate(frame, cv2.ROTATE_180)
        elif rotation == 270:
            return cv2.rotate(frame, cv2.ROTATE_90_COUNTERCLOCKWISE)
        return frame

    @staticmethod
    def calculate_frame_quality(gray_frame: np.ndarray) -> float:
        """Calculates image sharpness metric via Laplacian variance."""
        return float(cv2.Laplacian(gray_frame, cv2.CV_64F).var())

    @staticmethod
    def calculate_frame_similarity(hist1: np.ndarray, hist2: np.ndarray) -> float:
        """Calculates histogram correlation between two frames in [0, 1]."""
        if hist1 is None or hist2 is None:
            return 0.0
        return float(cv2.compareHist(hist1, hist2, cv2.HISTCMP_CORREL))

    @staticmethod
    def compute_color_histogram(frame: np.ndarray) -> np.ndarray:
        """Computes a compact normalized HSV color histogram for fast similarity comparison."""
        hsv = cv2.cvtColor(frame, cv2.COLOR_BGR2HSV)
        hist = cv2.calcHist([hsv], [0, 1], None, [16, 16], [0, 180, 0, 256])
        cv2.normalize(hist, hist, alpha=0, beta=1, norm_type=cv2.NORM_MINMAX)
        return hist

    @staticmethod
    def resize_frame_bounded(frame: np.ndarray, max_dim: int = 1280) -> np.ndarray:
        """Scales down frame if larger than max_dim while preserving aspect ratio."""
        h, w = frame.shape[:2]
        if max(h, w) <= max_dim:
            return frame

        scale = max_dim / float(max(h, w))
        new_w = int(w * scale)
        new_h = int(h * scale)
        return cv2.resize(frame, (new_w, new_h), interpolation=cv2.INTER_AREA)

    @classmethod
    def extract_keyframes(
        cls,
        video_path: str,
        rotation: int = 0,
        frame_interval_seconds: Optional[float] = None,
        max_frames: Optional[int] = None
    ) -> List[Tuple[VideoFrameInfo, Image.Image]]:
        """
        Hybrid keyframe extraction using:
        - Fixed interval sampling
        - Scene change detection
        - Duplicate and near-duplicate removal
        - Frame quality filtering
        - Memory bounded processing
        """
        interval_sec = frame_interval_seconds or settings.VIDEO_FRAME_INTERVAL_SECONDS
        max_frame_count = max_frames or settings.VIDEO_MAX_FRAMES
        scene_threshold = settings.VIDEO_SCENE_THRESHOLD
        similarity_threshold = settings.VIDEO_SIMILARITY_THRESHOLD
        min_quality = settings.VIDEO_MIN_QUALITY_THRESHOLD

        cap = cv2.VideoCapture(video_path)
        if not cap.isOpened():
            raise ValueError(f"Failed to open video file with OpenCV: {video_path}")

        try:
            fps = cap.get(cv2.CAP_PROP_FPS)
            total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
            duration = total_frames / fps if fps and fps > 0 else 0.0

            if fps <= 0:
                fps = 25.0  # Fallback standard fps

            frame_step = max(1, int(fps * interval_sec))

            extracted_items: List[Tuple[VideoFrameInfo, Image.Image]] = []
            prev_hist: Optional[np.ndarray] = None
            prev_small_frame: Optional[np.ndarray] = None
            scene_id = 1
            frame_idx = 0
            candidate_count = 0

            while cap.isOpened():
                ret, frame = cap.read()
                if not ret:
                    break

                timestamp_sec = round(frame_idx / fps, 3)

                # Check if this frame is at interval or if we need to check scene boundary
                is_interval_frame = (frame_idx % frame_step == 0)

                # Small downscaled frame for lightweight scene change computation
                small_frame = cv2.resize(frame, (160, 90), interpolation=cv2.INTER_NEAREST)

                is_scene_change = False
                if prev_small_frame is not None:
                    # Normalized absolute color difference (captures both luminance & chromatic scene cuts)
                    diff = cv2.absdiff(small_frame, prev_small_frame)
                    norm_diff = np.mean(diff) / 255.0
                    if norm_diff > scene_threshold:
                        is_scene_change = True
                        scene_id += 1

                prev_small_frame = small_frame

                # Consider frame if it's interval frame or scene change
                if is_interval_frame or is_scene_change:
                    candidate_count += 1

                    # Apply rotation if present
                    if rotation != 0:
                        frame = cls.rotate_frame(frame, rotation)

                    # Bounded resize for OCR & vision analysis
                    frame_resized = cls.resize_frame_bounded(frame, max_dim=1280)
                    gray_full = cv2.cvtColor(frame_resized, cv2.COLOR_BGR2GRAY)

                    # Quality check
                    quality = cls.calculate_frame_quality(gray_full)
                    if quality < min_quality and not is_scene_change and len(extracted_items) > 0:
                        # Skip low-quality blurred/blank frames unless it represents a new scene
                        frame_idx += 1
                        continue

                    # Duplicate check against the most recently extracted frame
                    curr_hist = cls.compute_color_histogram(frame_resized)
                    if prev_hist is not None and not is_scene_change:
                        sim = cls.calculate_frame_similarity(curr_hist, prev_hist)
                        if sim >= similarity_threshold:
                            # Skip duplicate/near-identical frame
                            frame_idx += 1
                            continue

                    # Frame accepted
                    prev_hist = curr_hist
                    h, w = frame_resized.shape[:2]
                    frame_id = f"frame-{len(extracted_items) + 1:03d}"

                    frame_info = VideoFrameInfo(
                        frame_id=frame_id,
                        frame_number=frame_idx,
                        timestamp=timestamp_sec,
                        scene_id=scene_id,
                        width=w,
                        height=h,
                        frame_quality=round(quality, 2),
                        status="EXTRACTED"
                    )

                    # Convert BGR to RGB PIL Image
                    rgb_frame = cv2.cvtColor(frame_resized, cv2.COLOR_BGR2RGB)
                    pil_img = Image.fromarray(rgb_frame)

                    extracted_items.append((frame_info, pil_img))

                    if len(extracted_items) >= max_frame_count:
                        logger.info(
                            "Reached maximum keyframe extraction limit (%d frames). Bounding extraction.",
                            max_frame_count
                        )
                        break

                frame_idx += 1

            # Ensure at least 1 keyframe was captured for very short or static videos
            if not extracted_items and total_frames > 0:
                cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
                ret, frame = cap.read()
                if ret:
                    if rotation != 0:
                        frame = cls.rotate_frame(frame, rotation)
                    frame_resized = cls.resize_frame_bounded(frame, max_dim=1280)
                    gray_full = cv2.cvtColor(frame_resized, cv2.COLOR_BGR2GRAY)
                    quality = cls.calculate_frame_quality(gray_full)
                    h, w = frame_resized.shape[:2]
                    frame_info = VideoFrameInfo(
                        frame_id="frame-001",
                        frame_number=0,
                        timestamp=0.0,
                        scene_id=1,
                        width=w,
                        height=h,
                        frame_quality=round(quality, 2),
                        status="EXTRACTED"
                    )
                    rgb_frame = cv2.cvtColor(frame_resized, cv2.COLOR_BGR2RGB)
                    extracted_items.append((frame_info, Image.fromarray(rgb_frame)))

            logger.info(
                "Extracted %d keyframes from %s across %d scenes (total frames inspected: %d)",
                len(extracted_items), video_path, scene_id, frame_idx
            )
            return extracted_items

        finally:
            cap.release()
