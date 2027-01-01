"""Runtime vision settings (Dev B).

Typing environment variables before a demo is a failure mode, so the reader can
be configured from the browser instead. The key then lives in **this process's
memory only**: it is never written to disk, never logged, and never returned by
an endpoint — the status reports ``hasKey`` and where the key came from, not the
key itself. A restart clears it.

Precedence, highest first: runtime settings set from the UI, then the process
environment, then the no-model reader.
"""

from __future__ import annotations

from dataclasses import dataclass, replace
import os
from typing import Any

MODEL_PROVIDERS = {"gemini", "openai", "openai-compatible", "compatible", "groq",
                   "openrouter", "mistral", "ollama", "vllm"}
NO_MODEL_PROVIDERS = {"classical", "opencv", "local"}
DISABLED = {"null", "none", "off", ""}


@dataclass(frozen=True, slots=True)
class VisionSettings:
    provider: str | None = None
    model: str | None = None
    api_key: str | None = None
    base_url: str | None = None
    fallback: str | None = None


_runtime: VisionSettings | None = None
_last_reader: str | None = None
_last_fallback_reason: str | None = None


# ---------------------------------------------------------------- mutating
def runtime() -> VisionSettings | None:
    """The settings currently set from the UI, if any."""
    return _runtime


def set_runtime(settings: VisionSettings | None) -> None:
    global _runtime
    _runtime = settings


def clear_runtime() -> None:
    global _runtime
    _runtime = None


def record_reader(reader: str, fallback_reason: str | None = None) -> None:
    """Remember which adapter actually produced the last readings."""
    global _last_reader, _last_fallback_reason
    _last_reader = reader
    _last_fallback_reason = fallback_reason


# ---------------------------------------------------------------- reading
def provider_name() -> str:
    if _runtime is not None and _runtime.provider:
        return _runtime.provider.strip().lower()
    return (os.environ.get("TRACER_VISION_PROVIDER") or "classical").strip().lower()


def model_name() -> str | None:
    if _runtime is not None and _runtime.model:
        return _runtime.model.strip()
    return (os.environ.get("TRACER_VISION_MODEL") or "").strip() or None


def base_url_name() -> str | None:
    if _runtime is not None and _runtime.base_url:
        return _runtime.base_url.strip()
    return (os.environ.get("TRACER_VISION_BASE_URL") or "").strip() or None


def key_source() -> str:
    if _runtime is not None and _runtime.api_key:
        return "ui"
    return "env" if (os.environ.get("TRACER_VISION_API_KEY") or "").strip() else "none"


def has_key() -> bool:
    return key_source() != "none"


def fallback_name() -> str | None:
    """The reader tried when the primary fails.

    Explicit ``TRACER_VISION_FALLBACK`` wins; otherwise a model provider falls
    back to the no-model reader, and a no-model reader has nothing behind it.
    """
    if _runtime is not None and _runtime.fallback is not None:
        value = _runtime.fallback.strip().lower()
    elif "TRACER_VISION_FALLBACK" in os.environ:
        value = (os.environ.get("TRACER_VISION_FALLBACK") or "").strip().lower()
    else:
        return "classical" if provider_name() in MODEL_PROVIDERS else None
    return None if value in DISABLED else value


def effective_env() -> dict[str, str]:
    """Process environment with the runtime overrides applied."""
    env = dict(os.environ)
    env["TRACER_VISION_PROVIDER"] = provider_name()
    if model_name() is not None:
        env["TRACER_VISION_MODEL"] = model_name() or ""
    if _runtime is not None and _runtime.api_key:
        env["TRACER_VISION_API_KEY"] = _runtime.api_key
    if base_url_name() is not None:
        env["TRACER_VISION_BASE_URL"] = base_url_name() or ""
    fallback = fallback_name()
    if fallback is None:
        env.pop("TRACER_VISION_FALLBACK", None)
    else:
        env["TRACER_VISION_FALLBACK"] = fallback
    return env


def status() -> dict[str, Any]:
    """Everything a screen may show. Never the credential."""
    return {
        "provider": provider_name(),
        "model": model_name(),
        "baseUrl": base_url_name(),
        "hasKey": has_key(),
        "keySource": key_source(),
        "fallback": fallback_name(),
        "lastReader": _last_reader,
        "lastFallbackReason": _last_fallback_reason,
    }


def merged(provider: str, **changes: Any) -> VisionSettings:
    """Overlay a UI edit on the settings currently in force."""
    base = _runtime or VisionSettings(provider=provider_name())
    return replace(base, **changes)
