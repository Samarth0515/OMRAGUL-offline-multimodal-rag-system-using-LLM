from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):

    APP_NAME: str = "OMRAGUL Multimodal Service"
    APP_VERSION: str = "1.0.0"

    HOST: str = "0.0.0.0"
    PORT: int = 8004

    WHISPER_MODEL: str = "small"
    WHISPER_DEVICE: str = "cpu"
    WHISPER_COMPUTE_TYPE: str = "int8"

    OLLAMA_BASE_URL: str = "http://localhost:11434"
    OLLAMA_VISION_MODEL: str = "moondream"

    # Video Processing Configuration
    VIDEO_PROCESSING_ENABLED: bool = True
    VIDEO_MAX_FILE_SIZE_MB: int = 500
    VIDEO_MAX_DURATION_SECONDS: int = 3600
    VIDEO_FRAME_INTERVAL_SECONDS: float = 5.0
    VIDEO_MAX_FRAMES: int = 300
    VIDEO_SEGMENT_DURATION_SECONDS: float = 30.0
    VIDEO_SCENE_THRESHOLD: float = 0.35
    VIDEO_MAX_CONCURRENT_JOBS: int = 1
    VIDEO_VISION_ENABLED: bool = True
    VIDEO_OCR_ENABLED: bool = True
    VIDEO_TRANSCRIPTION_ENABLED: bool = True
    VIDEO_VISION_MODEL: str = "moondream"
    VIDEO_TEMP_DIRECTORY: str = "./storage/temp_video"
    VIDEO_SIMILARITY_THRESHOLD: float = 0.90
    VIDEO_MIN_QUALITY_THRESHOLD: float = 10.0


    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore"
    )
    


settings = Settings()