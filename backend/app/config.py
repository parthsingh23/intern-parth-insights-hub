import os
from dataclasses import dataclass
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]

SALES_DATA_PATH = PROJECT_ROOT / "data_pipeline" / "output" / "clean_sales.csv"


@dataclass
class Settings:
    ollama_base_url: str = "http://localhost:11434"
    llm_model_label: str = "llama3.1:8b"
    llm_model_chat: str = "llama3.1:8b"
    llm_timeout: int = 120
    llm_max_retries: int = 1
    embedding_model: str = "BAAI/bge-small-en-v1.5"
    embedding_dimension: int = 384

    def __post_init__(self) -> None:
        if self.llm_timeout <= 0:
            raise ValueError(f"llm_timeout must be positive, got {self.llm_timeout}")
        if self.llm_max_retries < 0:
            raise ValueError(
                f"llm_max_retries cannot be negative, got {self.llm_max_retries}"
            )
        if self.embedding_dimension <= 0:
            raise ValueError(
                f"embedding_dimension must be positive, got {self.embedding_dimension}"
            )


def get_settings() -> Settings:
    return Settings(
        ollama_base_url=os.getenv("OLLAMA_BASE_URL", Settings.ollama_base_url),
        llm_model_label=os.getenv("LLM_MODEL_LABEL", Settings.llm_model_label),
        llm_model_chat=os.getenv("LLM_MODEL_CHAT", Settings.llm_model_chat),
        llm_timeout=int(os.getenv("LLM_TIMEOUT", Settings.llm_timeout)),
        llm_max_retries=int(os.getenv("LLM_MAX_RETRIES", Settings.llm_max_retries)),
        embedding_model=os.getenv("EMBEDDING_MODEL", Settings.embedding_model),
        embedding_dimension=int(
            os.getenv("EMBEDDING_DIMENSION", Settings.embedding_dimension)
        ),
    )
