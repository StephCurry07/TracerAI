from app.adapters.vision import OpenAICompatibleVisionAdapter, VisionAdapter
from app.adapters.witness import OpenAICompatibleWitnessAdapter, WitnessAdapter
from app.cache.extraction_cache import ExtractionCache, FileExtractionCache
from app.config import EXTRACTION_VERSION, LLMSettings, default_cache_dir
from app.explanation.llm_adapter import ExplanationAdapter, OpenAICompatibleExplanationAdapter


def get_vision_adapter() -> VisionAdapter | None:
    settings = LLMSettings.from_env()
    if settings is None:
        return None
    return OpenAICompatibleVisionAdapter(settings)


def get_witness_adapter() -> WitnessAdapter | None:
    settings = LLMSettings.from_env()
    if settings is None:
        return None
    return OpenAICompatibleWitnessAdapter(settings)


def get_explanation_adapter() -> ExplanationAdapter | None:
    settings = LLMSettings.from_env()
    if settings is None:
        return None
    return OpenAICompatibleExplanationAdapter(settings)


def get_extraction_cache() -> ExtractionCache:
    return FileExtractionCache(default_cache_dir())


def get_extraction_version() -> str:
    return EXTRACTION_VERSION
