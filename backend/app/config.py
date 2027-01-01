from dataclasses import dataclass
from pathlib import Path
import os

EXTRACTION_VERSION = "v1"
DEFAULT_LLM_BASE_URL = "https://api.openai.com/v1"


@dataclass(frozen=True)
class LLMSettings:
    api_key: str
    model: str
    base_url: str = DEFAULT_LLM_BASE_URL
    timeout_seconds: float = 30.0

    @classmethod
    def from_env(cls) -> "LLMSettings | None":
        api_key = os.getenv("TRACER_LLM_API_KEY", "").strip()
        model = os.getenv("TRACER_LLM_MODEL", "").strip()
        if not api_key or not model:
            return None
        base_url = os.getenv("TRACER_LLM_BASE_URL", DEFAULT_LLM_BASE_URL).strip() or DEFAULT_LLM_BASE_URL
        return cls(api_key=api_key, model=model, base_url=base_url)


def default_cache_dir() -> Path:
    configured = os.getenv("TRACER_CACHE_DIR", "").strip()
    if configured:
        return Path(configured).expanduser()
    return Path(__file__).resolve().parents[1] / "uploads" / "extraction-cache"
