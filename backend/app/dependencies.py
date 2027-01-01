import os

from fastapi import HTTPException

from app.adapters.vision import (
    ServiceVisionAdapter,
    VisionAdapter,
)
from app.adapters.witness import OpenAICompatibleWitnessAdapter, WitnessAdapter
from app.cache.extraction_cache import ExtractionCache, FileExtractionCache
from app.config import EXTRACTION_VERSION, LLMSettings, default_cache_dir
from app.explanation.llm_adapter import ExplanationAdapter, OpenAICompatibleExplanationAdapter
from app.services.vision import ExtractionUnavailable, build_vision_adapter as build_service_vision_adapter


def resolved_vision_provider() -> str:
    """The one place a provider name is decided: UI setting, then environment.

    Unset or empty means the no-model reader, never "null", so a fresh shell and
    a stale one cannot disagree about what is running.
    """
    from app.services.vision_settings import provider_name

    return provider_name()


def get_vision_adapter() -> VisionAdapter | None:
    """One decision, one variable: ``TRACER_VISION_PROVIDER``.

    There is deliberately no implicit OpenAI/gateway path here: a leftover
    ``TRACER_LLM_API_KEY`` must never decide which camera reader runs, and a
    Gemini key must never be sent to api.openai.com.
    """
    from app.services.vision_settings import effective_env

    provider = resolved_vision_provider()
    if provider in {"null", "none", "off"}:
        return None
    # Hand the factory the *resolved* name: an unset or empty variable means the
    # no-model reader, not "null".
    resolved = {**effective_env(), "TRACER_VISION_PROVIDER": provider}
    try:
        return ServiceVisionAdapter(build_service_vision_adapter(resolved))
    except ExtractionUnavailable as error:
        raise HTTPException(status_code=503, detail=str(error)) from error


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
