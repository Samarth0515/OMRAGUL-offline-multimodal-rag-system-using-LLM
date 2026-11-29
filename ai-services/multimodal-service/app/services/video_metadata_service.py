import json
import logging
import os
import shutil
import subprocess
from typing import Dict, Any, Optional

from app.config.settings import settings
from app.models.video_models import VideoMetadata

logger = logging.getLogger(__name__)

SUPPORTED_VIDEO_EXTENSIONS = {
    ".mp4", ".mov", ".avi", ".mkv", ".webm", ".mpeg", ".mpg", ".m4v"
}

SUPPORTED_VIDEO_MIMES = {
    "video/mp4", "video/quicktime", "video/x-msvideo", "video/x-matroska",
    "video/webm", "video/mpeg", "video/x-m4v"
}


class VideoMetadataService:

    @staticmethod
    def get_ffprobe_path() -> str:
        ffprobe = shutil.which("ffprobe")
        if not ffprobe:
            # Check standard Windows paths if not found in PATH
            candidates = [
                r"C:\Users\MyLOQ\AppData\Local\Microsoft\WinGet\Packages\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\ffmpeg-9.1-full_build\bin\ffprobe.exe",
                r"C:\Program Files\ffmpeg\bin\ffprobe.exe",
            ]
            for c in candidates:
                if os.path.isfile(c):
                    return c
            raise RuntimeError("ffprobe executable not found on system PATH or standard directories.")
        return ffprobe

    @staticmethod
    def get_ffmpeg_path() -> str:
        ffmpeg = shutil.which("ffmpeg")
        if not ffmpeg:
            candidates = [
                r"C:\Users\MyLOQ\AppData\Local\Microsoft\WinGet\Packages\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\ffmpeg-9.1-full_build\bin\ffmpeg.exe",
                r"C:\Program Files\ffmpeg\bin\ffmpeg.exe",
            ]
            for c in candidates:
                if os.path.isfile(c):
                    return c
            raise RuntimeError("ffmpeg executable not found on system PATH or standard directories.")
        return ffmpeg

    @classmethod
    def validate_video_file(cls, file_path: str, original_filename: str) -> None:
        """Validates file existence, non-emptiness, extension, file size, and probeable stream."""
        if not os.path.exists(file_path):
            raise FileNotFoundError(f"Video file not found: {file_path}")

        file_size = os.path.getsize(file_path)
        if file_size == 0:
            raise ValueError("Uploaded video file is empty (0 bytes).")

        max_bytes = settings.VIDEO_MAX_FILE_SIZE_MB * 1024 * 1024
        if file_size > max_bytes:
            raise ValueError(
                f"Video file size ({file_size / (1024*1024):.1f}MB) exceeds configured maximum limit of {settings.VIDEO_MAX_FILE_SIZE_MB}MB."
            )

        ext = os.path.splitext(original_filename)[1].lower()
        if ext and ext not in SUPPORTED_VIDEO_EXTENSIONS:
            raise ValueError(
                f"Unsupported video file format '{ext}'. Supported formats: {', '.join(sorted(SUPPORTED_VIDEO_EXTENSIONS))}"
            )

    @classmethod
    def extract_metadata(cls, file_path: str, original_filename: str) -> VideoMetadata:
        """Uses ffprobe to extract comprehensive container and stream metadata."""
        cls.validate_video_file(file_path, original_filename)
        ffprobe_bin = cls.get_ffprobe_path()

        cmd = [
            ffprobe_bin,
            "-v", "error",
            "-show_format",
            "-show_streams",
            "-print_format", "json",
            file_path
        ]

        try:
            result = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                timeout=30,
                check=False
            )
        except subprocess.TimeoutExpired as e:
            raise RuntimeError("ffprobe metadata extraction timed out.") from e
        except Exception as e:
            raise RuntimeError(f"Failed to execute ffprobe: {str(e)}") from e

        if result.returncode != 0:
            err = result.stderr.strip() if result.stderr else "Unknown probe error"
            raise ValueError(f"Corrupted or invalid video media stream: {err}")

        try:
            data = json.loads(result.stdout)
        except json.JSONDecodeError as e:
            raise ValueError("Failed to parse ffprobe JSON output.") from e

        format_info = data.get("format", {})
        streams = data.get("streams", [])

        if not streams:
            raise ValueError("No media streams detected in video file.")

        # Identify video stream
        video_stream: Optional[Dict[str, Any]] = None
        audio_stream: Optional[Dict[str, Any]] = None
        has_subtitles = False

        for s in streams:
            codec_type = s.get("codec_type")
            if codec_type == "video" and not video_stream:
                video_stream = s
            elif codec_type == "audio" and not audio_stream:
                audio_stream = s
            elif codec_type == "subtitle":
                has_subtitles = True

        if not video_stream:
            raise ValueError("No video stream found in media file. Expected a video container.")

        # Duration in seconds
        duration = 0.0
        if "duration" in format_info:
            try:
                duration = float(format_info["duration"])
            except (ValueError, TypeError):
                duration = 0.0
        if duration <= 0.0 and "duration" in video_stream:
            try:
                duration = float(video_stream["duration"])
            except (ValueError, TypeError):
                duration = 0.0

        if duration > settings.VIDEO_MAX_DURATION_SECONDS:
            raise ValueError(
                f"Video duration ({duration:.1f}s) exceeds maximum allowed duration of {settings.VIDEO_MAX_DURATION_SECONDS}s."
            )

        # Resolution, width, height
        width = video_stream.get("width")
        height = video_stream.get("height")
        resolution = f"{width}x{height}" if width and height else None

        # Framerate (fps)
        fps = None
        r_frame_rate = video_stream.get("r_frame_rate")
        if r_frame_rate and "/" in r_frame_rate:
            try:
                num, den = r_frame_rate.split("/")
                fps = round(float(num) / float(den), 2) if float(den) > 0 else None
            except Exception:
                fps = None

        # Bitrate
        bitrate = None
        if "bit_rate" in format_info:
            try:
                bitrate = int(format_info["bit_rate"])
            except (ValueError, TypeError):
                bitrate = None

        # Rotation
        rotation = 0
        side_data_list = video_stream.get("side_data_list", [])
        for sd in side_data_list:
            if "rotation" in sd:
                try:
                    rotation = int(sd["rotation"])
                except Exception:
                    pass
        if rotation == 0 and "tags" in video_stream:
            rot_tag = video_stream["tags"].get("rotate")
            if rot_tag:
                try:
                    rotation = int(rot_tag)
                except Exception:
                    pass

        # Audio stream info
        has_audio = audio_stream is not None
        audio_codec = audio_stream.get("codec_name") if audio_stream else None
        audio_channels = audio_stream.get("channels") if audio_stream else None
        audio_sample_rate = int(audio_stream.get("sample_rate", 0)) if audio_stream and audio_stream.get("sample_rate") else None

        file_size_bytes = os.path.getsize(file_path)
        format_name = format_info.get("format_name", os.path.splitext(original_filename)[1].lstrip("."))

        return VideoMetadata(
            filename=original_filename,
            file_size_bytes=file_size_bytes,
            duration_seconds=round(duration, 2),
            format_name=format_name,
            video_codec=video_stream.get("codec_name"),
            audio_codec=audio_codec,
            resolution=resolution,
            width=width,
            height=height,
            fps=fps,
            bitrate=bitrate,
            has_audio=has_audio,
            audio_channels=audio_channels,
            audio_sample_rate=audio_sample_rate,
            has_subtitles=has_subtitles,
            stream_count=len(streams),
            rotation=rotation
        )
