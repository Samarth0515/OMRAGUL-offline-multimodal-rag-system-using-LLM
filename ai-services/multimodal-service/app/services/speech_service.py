import json
import logging
import os
import subprocess
import tempfile
from typing import Dict, List, Optional, Tuple
from faster_whisper import WhisperModel

from app.config.settings import settings
from app.services.video_metadata_service import VideoMetadataService

logger = logging.getLogger(__name__)


def format_seconds_to_timestamp(seconds: float) -> str:
    """Formats float seconds into HH:MM:SS string."""
    try:
        s = max(0, int(round(seconds)))
        hrs = s // 3600
        mins = (s % 3600) // 60
        secs = s % 60
        return f"{hrs:02d}:{mins:02d}:{secs:02d}"
    except Exception:
        return "00:00:00"


class SpeechService:

    def __init__(self):
        self.device = settings.WHISPER_DEVICE
        self.compute_type = settings.WHISPER_COMPUTE_TYPE
        self.model_name = settings.WHISPER_MODEL

        try:
            logger.info("Initializing Faster-Whisper '%s' on %s (%s)...", self.model_name, self.device, self.compute_type)
            self.model = WhisperModel(
                self.model_name,
                device=self.device,
                compute_type=self.compute_type
            )
            logger.info("Faster-Whisper model initialized successfully on %s.", self.device)
        except Exception as e:
            logger.warning("Failed to initialize Faster-Whisper on %s (%s): %s. Falling back to CPU int8.",
                           self.device, self.compute_type, str(e))
            self.device = "cpu"
            self.compute_type = "int8"
            self.model = WhisperModel(
                self.model_name,
                device="cpu",
                compute_type="int8"
            )
            logger.info("Faster-Whisper fallback to CPU int8 completed.")

    def get_ffmpeg_and_ffprobe(self) -> Tuple[str, str]:
        ffmpeg_bin = VideoMetadataService.get_ffmpeg_path()
        ffprobe_bin = ffmpeg_bin.replace("ffmpeg.exe", "ffprobe.exe") if ffmpeg_bin.endswith("ffmpeg.exe") else "ffprobe"
        return ffmpeg_bin, ffprobe_bin

    def probe_audio(self, audio_path: str) -> Dict[str, any]:
        """Probes audio file using ffprobe to validate format, duration, and streams."""
        if not os.path.exists(audio_path) or os.path.getsize(audio_path) == 0:
            raise ValueError(f"Audio file does not exist or is empty: {audio_path}")

        _, ffprobe_bin = self.get_ffmpeg_and_ffprobe()
        cmd = [
            ffprobe_bin,
            "-v", "error",
            "-print_format", "json",
            "-show_format",
            "-show_streams",
            audio_path
        ]

        try:
            res = subprocess.run(cmd, capture_output=True, text=True, check=True, timeout=30)
            data = json.loads(res.stdout)
            fmt = data.get("format", {})
            duration = float(fmt.get("duration", 0.0))
            return {
                "duration": duration,
                "format_name": fmt.get("format_name", ""),
                "bit_rate": fmt.get("bit_rate"),
                "streams": data.get("streams", [])
            }
        except subprocess.CalledProcessError as e:
            logger.error("ffprobe failed on %s: %s", audio_path, e.stderr)
            raise ValueError(f"Corrupted or invalid audio file: {e.stderr.strip() if e.stderr else 'unreadable audio'}")
        except Exception as e:
            logger.error("Audio probe error on %s: %s", audio_path, str(e))
            raise ValueError(f"Unable to probe audio: {str(e)}")

    def normalize_to_wav(self, input_path: str) -> str:
        """Converts and normalizes any audio format (WAV, MP3, FLAC, OGG) to 16kHz mono PCM WAV."""
        ffmpeg_bin, _ = self.get_ffmpeg_and_ffprobe()
        temp_wav = tempfile.NamedTemporaryFile(suffix=".wav", delete=False)
        temp_wav.close()

        cmd = [
            ffmpeg_bin,
            "-y",
            "-i", input_path,
            "-vn",
            "-acodec", "pcm_s16le",
            "-ar", "16000",
            "-ac", "1",
            temp_wav.name
        ]

        try:
            res = subprocess.run(cmd, capture_output=True, text=True, check=True, timeout=60)
            if not os.path.exists(temp_wav.name) or os.path.getsize(temp_wav.name) == 0:
                raise ValueError("FFmpeg normalized audio output is empty")
            return temp_wav.name
        except subprocess.CalledProcessError as e:
            if os.path.exists(temp_wav.name):
                os.remove(temp_wav.name)
            logger.error("FFmpeg audio normalization failed on %s: %s", input_path, e.stderr)
            raise ValueError(f"Failed to normalize audio with FFmpeg: {e.stderr.strip() if e.stderr else 'unknown error'}")

    def transcribe_audio_detailed(
        self,
        audio_path: str,
        filename: Optional[str] = None
    ) -> Dict[str, any]:
        """
        Validates, normalizes, and transcribes audio using Faster-Whisper.
        Produces timestamp-aware segmentation chunks with modality headers.
        Gracefully handles silent audio and formats without speech.
        """
        clean_filename = filename or os.path.basename(audio_path) or "audio_file"
        metadata = self.probe_audio(audio_path)
        duration = metadata.get("duration", 0.0)

        normalized_wav = self.normalize_to_wav(audio_path)
        try:
            segments_gen, info = self.model.transcribe(
                normalized_wav,
                beam_size=5,
                vad_filter=True
            )

            segments_list = []
            raw_text_parts = []
            for s in segments_gen:
                t = s.text.strip()
                if t:
                    segments_list.append({
                        "start_time": round(float(s.start), 2),
                        "end_time": round(float(s.end), 2),
                        "text": t
                    })
                    raw_text_parts.append(t)

            detected_lang = info.language if info and info.language else "en"

            if segments_list:
                # Group segments into temporal chunks (max ~30s or segment-based)
                chunk_blocks = []
                current_block_texts = []
                block_start = segments_list[0]["start_time"]
                block_end = segments_list[0]["end_time"]

                for seg in segments_list:
                    # If current chunk exceeds 25 seconds, start new chunk
                    if seg["end_time"] - block_start > 25.0 and current_block_texts:
                        start_ts = format_seconds_to_timestamp(block_start)
                        end_ts = format_seconds_to_timestamp(block_end)
                        chunk_text = f"Audio: {clean_filename}\nTime range: {start_ts}–{end_ts}\n\nTranscription:\n{' '.join(current_block_texts)}"
                        chunk_blocks.append(chunk_text)
                        current_block_texts = [seg["text"]]
                        block_start = seg["start_time"]
                        block_end = seg["end_time"]
                    else:
                        current_block_texts.append(seg["text"])
                        block_end = seg["end_time"]

                if current_block_texts:
                    start_ts = format_seconds_to_timestamp(block_start)
                    end_ts = format_seconds_to_timestamp(block_end)
                    chunk_text = f"Audio: {clean_filename}\nTime range: {start_ts}–{end_ts}\n\nTranscription:\n{' '.join(current_block_texts)}"
                    chunk_blocks.append(chunk_text)

                combined_text = "\n\n---\n\n".join(chunk_blocks)
                return {
                    "text": combined_text,
                    "language": detected_lang,
                    "duration": duration,
                    "has_speech": True,
                    "segments": segments_list,
                    "chunk_count": len(chunk_blocks)
                }
            else:
                # Silent audio or no detectable speech
                logger.info("No speech detected in audio file: %s (duration: %.2fs)", clean_filename, duration)
                duration_ts = format_seconds_to_timestamp(duration)
                silent_text = f"Audio: {clean_filename}\nTime range: 00:00:00–{duration_ts}\n\nTranscription:\n[No speech detected in audio clip: {clean_filename}]"
                return {
                    "text": silent_text,
                    "language": "und",
                    "duration": duration,
                    "has_speech": False,
                    "segments": [],
                    "chunk_count": 1
                }

        finally:
            if os.path.exists(normalized_wav):
                try:
                    os.remove(normalized_wav)
                except Exception:
                    pass

    def transcribe(self, audio_path: str) -> Tuple[str, str]:
        """Legacy compatibility wrapper."""
        result = self.transcribe_audio_detailed(audio_path)
        return result["text"], result["language"]


speech_service = SpeechService()
