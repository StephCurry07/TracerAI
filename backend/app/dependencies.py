import os

from fastapi import HTTPException

from app.adapters.vision import (
    OpenAICompatibleVisionAdapter,
    ServiceVisionAdapter,
    VisionAdapter,
)
from app.adapters.witness import OpenAICompatibleWitnessAdapter, WitnessAdapter
from app.cache.extraction_cache import ExtractionCache, FileExtractionCache
from app.config import EXTRACTION_VERSION, LLMSettings, default_cache_dir
from app.explanation.llm_adapter import ExplanationAdapter, OpenAICompatibleExplanationAdapter
from app.services.vision import ExtractionUnavailable, build_vision_adapter as build_service_vision_adapter


def get_vision_adapter() -> VisionAdapter | None:
    provider = os.getenv("TRACER_VISION_PROVIDER")
    if provider is not None:
        cleaned = provider.strip().lower()
        if cleaned in {"", "null", "none", "off"}:
            return None
        try:
            return ServiceVisionAdapter(build_service_vision_adapter(os.environ))
        except ExtractionUnavailable as error:
            raise HTTPException(status_code=503, detail=str(error)) from error
    settings = LLMSettings.from_env()
    if settings is not None:
        return OpenAICompatibleVisionAdapter(settings)
    return ServiceVisionAdapter(
        build_service_vision_adapter({"TRACER_VISION_PROVIDER": "classical"})
    )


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
