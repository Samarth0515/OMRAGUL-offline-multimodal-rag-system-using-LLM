import logging
import os
import subprocess
import tempfile
from typing import List, Tuple, Optional

from app.models.video_models import TranscriptSegment
from app.services.speech_service import speech_service
from app.services.video_metadata_service import VideoMetadataService

logger = logging.getLogger(__name__)


class VideoAudioService:

    @classmethod
    def extract_and_transcribe_audio(
        cls,
        video_path: str,
        has_audio: bool
    ) -> Tuple[List[TranscriptSegment], Optional[str]]:
        """
        Extracts 16kHz mono audio from video file and performs timestamped
        speech-to-text transcription via Faster-Whisper.
        Missing or silent audio does not fail the pipeline.
        """
        if not has_audio:
            logger.info("Video %s has no audio stream; skipping transcription.", video_path)
            return [], None

        ffmpeg_bin = VideoMetadataService.get_ffmpeg_path()
        temp_wav: Optional[str] = None

        try:
            with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
                temp_wav = tf.name

            # Extract 16kHz mono audio track
            cmd = [
                ffmpeg_bin,
                "-y",
                "-i", video_path,
                "-vn",
                "-acodec", "pcm_s16le",
                "-ar", "16000",
                "-ac", "1",
                temp_wav
            ]

            res = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                timeout=120,
                check=False
            )

            if res.returncode != 0:
                logger.warning(
                    "FFmpeg audio demuxing returned non-zero code for %s: %s",
                    video_path, res.stderr.strip() if res.stderr else "unknown error"
                )
                return [], None

            if not os.path.exists(temp_wav) or os.path.getsize(temp_wav) == 0:
                logger.info("Extracted audio file is empty for %s; skipping transcription.", video_path)
                return [], None

            # Transcribe with Faster-Whisper
            logger.info("Transcribing extracted audio from %s using Faster-Whisper", video_path)
            segments, info = speech_service.model.transcribe(
                temp_wav,
                beam_size=5,
                vad_filter=True  # Filter out silence and background noise
            )

            transcript_segments: List[TranscriptSegment] = []
            for idx, s in enumerate(segments):
                text = s.text.strip()
                if not text:
                    continue

                transcript_segments.append(TranscriptSegment(
                    segment_id=f"audio-{idx + 1:03d}",
                    start_time=round(float(s.start), 2),
                    end_time=round(float(s.end), 2),
                    text=text,
                    language=info.language or "en",
                    confidence=round(float(s.avg_logprob), 4) if hasattr(s, "avg_logprob") and s.avg_logprob is not None else None
                ))

            logger.info(
                "Successfully generated %d transcript segments in language '%s' for %s",
                len(transcript_segments), info.language, video_path
            )
            return transcript_segments, info.language

        except subprocess.TimeoutExpired:
            logger.error("FFmpeg audio extraction timed out for %s", video_path)
            return [], None
        except Exception as e:
            logger.warning("Error during audio extraction/transcription for %s: %s", video_path, str(e))
            return [], None
        finally:
            if temp_wav and os.path.exists(temp_wav):
                try:
                    os.remove(temp_wav)
                except Exception:
                    pass
