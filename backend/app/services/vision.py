"""Vision extraction adapter (Dev B).

Every model call in the product lives behind this interface, so the solver can
never depend on a provider and the demo can run with no model at all.

Environment (backend only, never in the browser):

    TRACER_VISION_PROVIDER   "null" (default) | "classical" | "openai" | "gemini"
    TRACER_VISION_MODEL      provider model identifier
    TRACER_VISION_API_KEY    provider credential (omit only for a loopback endpoint)
    TRACER_VISION_BASE_URL   optional self-hosted or gateway endpoint

Adapters, one per provider family: ``vision_classical.py`` (OpenCV + local OCR,
no key), ``vision_openai.py`` (any OpenAI-compatible endpoint) and
``vision_gemini.py`` (native ``generateContent``). Each is imported only when it
is selected, so the rest of the suite needs no network and no key.

With no provider configured the route answers 503 and the operator is offered
manual entry — the honest behaviour, and the one that keeps the demo alive.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
import os
import re
from typing import Protocol

from app.schemas.extraction import ManifestEntry, Observation
from app.services.vision_settings import record_reader


class ExtractionUnavailable(RuntimeError):
    """No provider configured, or the provider failed. The route answers 503."""


@dataclass(frozen=True, slots=True)
class UploadedFrame:
    """One uploaded still, already matched to its manifest entry."""

    entry: ManifestEntry
    filename: str
    content: bytes

    @property
    def id(self) -> str:
        return self.entry.id

    @property
    def role(self) -> str:
        return self.entry.role


class VisionAdapter(Protocol):
    name: str

    def extract(
        self, frames: Sequence[UploadedFrame]
    ) -> Mapping[str, Mapping[str, object]]:
        """Return *raw* readings keyed by evidence id. Output is untrusted."""


class NullVisionAdapter:
    """Default adapter: refuses instead of guessing."""

    name = "null"

    def extract(
        self, frames: Sequence[UploadedFrame]
    ) -> Mapping[str, Mapping[str, object]]:
        raise ExtractionUnavailable(
            "No vision provider is configured, so nothing was extracted. "
            "Enter the observations manually, or set TRACER_VISION_PROVIDER "
            "and TRACER_VISION_API_KEY on the backend."
        )


_CLOCK = re.compile(r"^(\d{1,2}):(\d{2}):(\d{2})$")


def _clean(value: object) -> str | None:
    if not isinstance(value, str):
        return None
    text = value.strip()
    return text or None


def _label(value: object) -> str | None:
    """Labels are matched against lowercase inventory keys and destinations.

    Models habitually answer ``"Circle"`` or ``"North"``; the contract spells
    them ``circle`` and ``north``, and the operator should not have to re-type a
    correct reading just to fix its case.
    """
    text = _clean(value)
    return text.lower() if text else None


def _normalize_clock(value: object) -> str | None:
    """Accept only HH:MM:SS. Anything else becomes None and needs review."""
    text = _clean(value)
    if text is None:
        return None
    match = _CLOCK.match(text)
    if match is None:
        return None
    hours, minutes, seconds = (int(part) for part in match.groups())
    if hours > 23 or minutes > 59 or seconds > 59:
        return None
    return f"{hours:02d}:{minutes:02d}:{seconds:02d}"


def normalize_record(
    entry: ManifestEntry,
    record: Mapping[str, object] | None,
) -> Observation:
    """Enforce the contract on untrusted model output.

    The anti-hallucination rules, in code:

    * a dock record never carries a marking — a plain back is unreadable and
      the value stays null instead of being inferred;
    * a flash record carries a timestamp and nothing else;
    * a desk record with no readable marking is flagged for review, because the
      sticker is what maps a case to an inventory item.
    """
    payload: Mapping[str, object] = record or {}
    time = _normalize_clock(payload.get("time"))

    if entry.role == "dock":
        marking = None
        destination = _label(payload.get("destination"))
    elif entry.role == "desk":
        marking = _label(payload.get("marking"))
        destination = None
    else:  # flashA / flashB: the clock pair, nothing else
        marking = None
        destination = None

    needs_review = time is None
    if entry.role == "desk" and marking is None:
        needs_review = True
    if entry.role == "dock" and destination is None:
        needs_review = True

    return Observation(
        id=entry.id,
        role=entry.role,
        time=time,
        marking=marking,
        destination=destination,
        needsReview=needs_review,
        reviewNote=_clean(payload.get("reviewNote")),
    )


#: Provider names that share the OpenAI chat-completions shape.
_OPENAI_COMPATIBLE = {
    "openai",
    "openai-compatible",
    "compatible",
    "groq",
    "openrouter",
    "mistral",
    "ollama",
    "vllm",
}


class FallbackVisionAdapter:
    """One primary reader, one labelled fallback.

    The fallback is never silent: :func:`vision_settings.record_reader` stores
    which adapter actually answered and why the primary failed, so the screen can
    say "read by classical (gemini unreachable)" instead of pretending.
    """

    def __init__(self, primary: "VisionAdapter", fallback: "VisionAdapter") -> None:
        self.primary = primary
        self.fallback = fallback
        self.name = f"{primary.name}+{fallback.name}"

    def extract(
        self, frames: Sequence[UploadedFrame]
    ) -> Mapping[str, Mapping[str, object]]:
        try:
            readings = self.primary.extract(frames)
        except ExtractionUnavailable as error:
            readings = self.fallback.extract(frames)
            record_reader(self.fallback.name, str(error))
            return readings
        record_reader(self.primary.name)
        return readings


_CROSSCHECK_FIELDS = ("time", "marking", "destination")


def _comparable(value: object) -> str | None:
    if not isinstance(value, str):
        return None
    text = value.strip().lower()
    return text or None


class UnavailableReader:
    """A second reader that cannot run: its absence is reported, not raised."""

    def __init__(self, name: str, reason: str) -> None:
        self.name = name
        self.reason = reason

    def extract(
        self, frames: Sequence[UploadedFrame]
    ) -> Mapping[str, Mapping[str, object]]:
        raise ExtractionUnavailable(self.reason)


class ConsensusVisionAdapter:
    """Two readers per still; a field is accepted only when they agree.

    A disagreement is never settled by preferring the more fluent answer: the
    field becomes null, the normalizer asks for review, and ``reviewNote`` names
    both candidates so the operator can check the still.

    An *unavailable* reader is not the same as a disagreeing one. An outage must
    not blank good evidence, so the surviving reading stands and the note says the
    cross-check did not run.
    """

    def __init__(self, primary: "VisionAdapter", secondary: "VisionAdapter") -> None:
        self.primary = primary
        self.secondary = secondary
        self.name = f"{primary.name}+{secondary.name}"

    def extract(
        self, frames: Sequence[UploadedFrame]
    ) -> Mapping[str, Mapping[str, object]]:
        return {frame.id: self._merge(frame) for frame in frames}

    def _merge(self, frame: UploadedFrame) -> Mapping[str, object]:
        first = dict(self.primary.extract([frame]).get(frame.id) or {})
        try:
            second = dict(self.secondary.extract([frame]).get(frame.id) or {})
        except ExtractionUnavailable as error:
            first["reviewNote"] = f"cross-check did not run ({error})"
            record_reader(self.primary.name, "cross-check did not run")
            return first

        merged: dict[str, object] = {}
        # The primary explains *why* a field is blank (blurred clock, unreadable
        # label). That reason must survive the cross-check, or the operator sees
        # an empty box with no explanation.
        first_note = _clean(first.get("reviewNote"))
        notes: list[str] = [first_note] if first_note else []
        for field in _CROSSCHECK_FIELDS:
            left = _comparable(first.get(field))
            right = _comparable(second.get(field))
            if left and right and left == right:
                merged[field] = left
            elif left and right:
                notes.append(f"{field}: readers disagree ({left} vs {right})")
                merged[field] = None
            elif left or right:
                notes.append(f"{field}: read by one reader only ({left or right})")
                merged[field] = None
            else:
                merged[field] = None
        record_reader(f"{self.primary.name}+{self.secondary.name}")
        if notes:
            merged["reviewNote"] = "; ".join(notes)
        return merged


def _build_one(values: Mapping[str, str], provider: str) -> VisionAdapter:
    if provider in {"", "null", "none", "off"}:
        return NullVisionAdapter()
    if provider == "gemini":
        # Native generateContent: the shape verified against the demo key.
        from app.services.vision_gemini import GeminiVisionAdapter

        return GeminiVisionAdapter.from_env(values)
    if provider in _OPENAI_COMPATIBLE:
        # Imported here, not at module import time: the adapter is optional and
        # the rest of the suite must run with no provider configured.
        from app.services.vision_openai import OpenAICompatibleVisionAdapter

        return OpenAICompatibleVisionAdapter.from_env(values)
    if provider in {"classical", "opencv", "local"}:
        # Geometry plus a local OCR engine: no key, no network, deterministic.
        from app.services.vision_classical import ClassicalVisionAdapter

        return ClassicalVisionAdapter()
    raise ExtractionUnavailable(
        f"Vision provider {provider!r} is not supported. Use 'gemini' for the "
        "native Gemini API, 'openai' for any OpenAI-compatible endpoint, "
        "'classical' for the no-model reader, or leave it unset to enter the "
        "observations manually."
    )


def build_vision_adapter(env: Mapping[str, str] | None = None) -> VisionAdapter:
    """Select an adapter from the environment. Unknown providers fail closed.

    ``TRACER_VISION_CROSSCHECK`` names a second reader for the *same* still; a
    field survives only when both agree. ``TRACER_VISION_FALLBACK`` names a reader
    used when the first cannot answer at all. Every use of either is recorded and
    reported, never hidden.
    """
    values = os.environ if env is None else env
    provider = (values.get("TRACER_VISION_PROVIDER") or "null").strip().lower()
    primary = _build_one(values, provider)

    crosscheck = (values.get("TRACER_VISION_CROSSCHECK") or "").strip().lower()
    if crosscheck not in {"", "null", "none", "off"} and crosscheck != provider:
        try:
            second = _build_one(values, crosscheck)
        except ExtractionUnavailable as error:
            # A cross-check is an enhancement, not a requirement. Without its key
            # the first reader still works; the note per observation says the
            # second opinion never ran instead of failing the whole upload.
            second = UnavailableReader(crosscheck, str(error))
        primary = ConsensusVisionAdapter(primary, second)

    fallback = (values.get("TRACER_VISION_FALLBACK") or "").strip().lower()
    if fallback in {"", "null", "none", "off"} or fallback == provider:
        return primary
    return FallbackVisionAdapter(primary, _build_one(values, fallback))
