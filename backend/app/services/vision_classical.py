"""Classical, no-model extraction adapter (Dev B).

Reads the same three facts a vision model would, with geometry and a small local
OCR engine instead of a network call:

* the clock, from the burned-in header;
* the destination, from the word painted on the van;
* the sticker, from the label on the case, by contour geometry.

No key, no network, deterministic, about half a second per frame. It is the
reliable path for a demo built on these synthetic stills, and the API adapter
stays one environment variable away.

Environment::

    TRACER_VISION_PROVIDER=classical     # opencv | local also accepted

Requires ``opencv-python-headless`` and, for text, ``rapidocr-onnxruntime``.
Without the OCR engine the adapter still reports markings and leaves every text
field null, which the ledger shows as "review needed" — it never guesses.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
import re
from typing import Any

from app.services.vision import ExtractionUnavailable, UploadedFrame

#: Sticker vocabulary of the demo. The inventory maps these to items; the
#: adapter only reports what the label shows.
MARKINGS = ("circle", "stripes", "triangle", "square", "star")

#: Words painted in the header bar, never a destination.
_HEADER_WORDS = {"cam", "cama", "camb", "desk", "dock", "cam a", "cam b"}

_CLOCK = re.compile(r"\b([01]?\d|2[0-3]):([0-5]\d):([0-5]\d)\b")

#: Below this, the engine is guessing: blurred digits still segment into
#: *something*. A confident wrong time is worse than no time, so the reading is
#: dropped and the field becomes a review task.
MIN_TEXT_SCORE = 0.80

#: Ignore the header strip when looking for a destination word.
_HEADER_HEIGHT = 60

#: How much edge detail the clock strip must carry before its digits mean
#: anything. Measured on the demo pack: every readable still scores 2730 or
#: more inside the clock strip, the deliberately obscured flash frame scores
#: 2141. Under the line the digits are gone, and reporting a time would be
#: inventing one, so the frame is flagged for the operator with the number.
MIN_CLOCK_SHARPNESS = 2500.0

#: The clock strip, as fractions of the frame: top-right of the header bar.
_CLOCK_BAND = (0.0, 0.10, 0.55, 1.0)

#: Grey level of the paper label on the case. The synthetic stills are lit
#: differently from scene to scene, so this sits below the brightest paper seen
#: (Scene-04's label tops out around 190) and above the brushed metal of the
#: case, which is the thing that must never be mistaken for the label.
LABEL_BRIGHTNESS = 180


def _cv2():
    try:
        import cv2
        import numpy as np
    except ImportError as error:  # pragma: no cover - depends on the machine
        raise ExtractionUnavailable(
            "The classical extractor needs opencv-python-headless and numpy. "
            "Install them, or set TRACER_VISION_PROVIDER to a model provider. "
            "Enter the observations manually meanwhile."
        ) from error
    return cv2, np


def _build_ocr():
    """Local OCR engine, or ``None`` when it cannot be used.

    A container image can have the package and still lack the native library it
    loads — ``onnxruntime`` wants ``libgomp``, which slim images leave out. That
    is not a reason to fail the upload: without an engine the adapter still names
    markings and leaves every text field null, which the ledger shows as "review
    needed". The reason is printed once so the server log says why times are
    missing instead of leaving it a mystery.
    """
    try:
        from rapidocr_onnxruntime import RapidOCR

        return RapidOCR()
    except Exception as error:  # noqa: BLE001 - any startup failure means "no OCR"
        print(f"ocr: engine unavailable ({error}); times will need review")
        return None


def _looks_like_stripes(parts: Sequence[Mapping[str, float]]) -> bool:
    """Three or more matching rectangular bars on one label.

    The demo's stripes measure ~0.75 aspect each, so "elongated" is the wrong
    test: what distinguishes them is repetition — several parts of equal area,
    each a clean quadrilateral, on a label that would otherwise carry one shape.
    """
    if len(parts) < 3:
        return False
    areas = [part["area"] for part in parts]
    if min(areas) <= 0 or max(areas) / min(areas) > 1.6:
        return False
    return all(
        part["approx"] in (4, 5)
        and 0.4 <= part["aspect"] <= 2.6
        and part["solidity"] >= 0.9
        for part in parts
    )


def _classify(parts: Sequence[Mapping[str, float]]) -> str | None:
    """Name the sticker from its geometry, or ``None`` when unsure.

    Rules, in order: repeated bars are stripes; then the polygon the contour
    approximates to; then roundness, then the concavity of a star.
    """
    if not parts:
        return None
    if len(parts) >= 2:
        return "stripes" if _looks_like_stripes(parts) else None

    part = parts[0]
    if part["approx"] == 3:
        return "triangle"
    if part["approx"] == 4 and 0.7 <= part["aspect"] <= 1.45:
        return "square"
    if part["circularity"] >= 0.82:
        return "circle"
    if part["approx"] >= 6 and part["solidity"] <= 0.85:
        return "star"
    return None


class ClassicalVisionAdapter:
    """Geometry plus local OCR. Same interface as the model adapters."""

    name = "classical"

    def __init__(self, ocr: Any | None = None, *, load_ocr: bool = True) -> None:
        self._engine = ocr
        self._load_ocr = load_ocr and ocr is None
        self._resolved = ocr is not None

    # ---------------------------------------------------------------- public
    def extract(
        self, frames: Sequence[UploadedFrame]
    ) -> Mapping[str, Mapping[str, object]]:
        return {frame.id: self._read(frame) for frame in frames}

    # ----------------------------------------------------------------- frame
    def _read(self, frame: UploadedFrame) -> Mapping[str, object]:
        cv2, np = _cv2()
        image = cv2.imdecode(np.frombuffer(frame.content, np.uint8), cv2.IMREAD_COLOR)
        if image is None:
            raise ExtractionUnavailable(
                f"Evidence {frame.id!r} is not a readable image. "
                "Enter the observations manually."
            )

        # A blurred clock is not a reading with low confidence, it is no
        # reading at all: a sharp-looking guess from mushy digits is the one
        # failure this adapter must not produce.
        blurred = self._clock_blur_note(image)
        readings: dict[str, object] = {
            "time": None if blurred else self._read_clock(image)
        }
        if frame.role == "desk":
            readings["marking"] = self._read_marking(image)
        elif frame.role == "dock":
            readings["destination"] = self._read_destination(image)
        if blurred is not None:
            readings["reviewNote"] = blurred
        return readings

    # ------------------------------------------------------------------ blur
    def clock_sharpness(self, image: Any) -> float:
        """Edge detail inside the clock strip — the blur number we can show.

        A blurred or masked clock keeps its layout but loses its edges, so the
        variance of the Laplacian over the strip collapses. Measured on a full
        frame the same blur is invisible, which is why the strip is cropped
        first: the rest of the still is sharp even when the digits are not.
        """
        cv2, _ = _cv2()
        height, width = image.shape[:2]
        top, bottom, left, right = _CLOCK_BAND
        strip = image[int(height * top) : int(height * bottom), int(width * left) : width]
        if strip.size == 0:
            return 0.0
        gray = cv2.cvtColor(strip, cv2.COLOR_BGR2GRAY)
        return float(cv2.Laplacian(gray, cv2.CV_64F).var())

    def _clock_blur_note(self, image: Any) -> str | None:
        sharpness = self.clock_sharpness(image)
        if sharpness >= MIN_CLOCK_SHARPNESS:
            return None
        return (
            f"clock strip looks blurred (sharpness {sharpness:.0f}, "
            f"needs {MIN_CLOCK_SHARPNESS:.0f}) — no time can be trusted from "
            "this frame; enter it by hand or supply a cleaner flash"
        )

    # ------------------------------------------------------------------- ocr
    def _ocr(self, image: Any) -> list[tuple[float, str, float]]:
        """``(top_y, text, score)`` for every token the engine reads."""
        if not self._resolved:
            self._engine = _build_ocr() if self._load_ocr else None
            self._resolved = True
        if self._engine is None:
            return []
        try:
            result, _ = self._engine(image)
        except Exception as error:  # noqa: BLE001 - engine failure is not fatal
            raise ExtractionUnavailable(
                f"The local OCR engine failed: {error}. Enter the observations "
                "manually."
            ) from error

        tokens: list[tuple[float, str, float]] = []
        for entry in result or []:
            try:
                box, text, score = entry
                top = min(float(point[1]) for point in box)
            except (TypeError, ValueError, IndexError):
                continue
            if text:
                tokens.append((top, str(text), float(score)))
        return tokens

    def _read_clock(self, image: Any) -> str | None:
        """Read the clock only when the engine is confident it read it."""
        for _, text, score in self._ocr(image):
            if score < MIN_TEXT_SCORE:
                continue
            match = _CLOCK.search(text)
            if match is None:
                continue
            hours, minutes, seconds = (int(group) for group in match.groups())
            return f"{hours:02d}:{minutes:02d}:{seconds:02d}"
        return None

    def _read_destination(self, image: Any) -> str | None:
        best: tuple[float, str] | None = None
        for top, text, score in self._ocr(image):
            if top < _HEADER_HEIGHT or score < MIN_TEXT_SCORE:
                continue
            word = text.strip().lower()
            if not word.isalpha() or not 3 <= len(word) <= 14:
                continue
            if word in _HEADER_WORDS:
                continue
            if best is None or score > best[0]:
                best = (score, word)
        return best[1] if best else None

    # --------------------------------------------------------------- marking
    def _label_box(self, gray: Any) -> tuple[int, int, int, int] | None:
        """The bright paper label on the case, whatever is printed on it."""
        cv2, np = _cv2()
        mask = (gray > LABEL_BRIGHTNESS).astype(np.uint8) * 255
        # Close across the printed shape: a star splits the white paper into
        # pieces, and the label must be found before its shape is measured.
        mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((17, 17), np.uint8))
        contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)

        best: tuple[float, int, int, int, int] | None = None
        for contour in contours:
            area = cv2.contourArea(contour)
            x, y, width, height = cv2.boundingRect(contour)
            if y < _HEADER_HEIGHT or area < 5_000:
                continue
            if not 80 <= width <= 420 or not 60 <= height <= 320:
                continue
            if not 0.7 < width / height < 2.4:
                continue
            if best is None or area > best[0]:
                best = (area, x, y, width, height)
        if best is None:
            return None
        _, x, y, width, height = best
        return x, y, width, height

    def _read_marking(self, image: Any) -> str | None:
        cv2, _ = _cv2()
        gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
        if gray.shape[0] < 120:
            return None
        box = self._label_box(gray)
        if box is None:
            return None

        x, y, width, height = box
        crop = gray[y + 6 : y + height - 6, x + 6 : x + width - 6]
        if crop.size == 0:
            return None
        return _classify(self._parts(crop))

    def _parts(self, crop: Any) -> list[dict[str, float]]:
        """Measure every dark shape printed on the label."""
        cv2, np = _cv2()
        dark = (crop < 90).astype(np.uint8) * 255
        contours, _ = cv2.findContours(dark, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)

        parts: list[dict[str, float]] = []
        for contour in contours:
            area = cv2.contourArea(contour)
            if area < 80:
                continue
            perimeter = cv2.arcLength(contour, True)
            if perimeter <= 0:
                continue
            hull_area = cv2.contourArea(cv2.convexHull(contour))
            _, _, part_width, part_height = cv2.boundingRect(contour)
            parts.append(
                {
                    "area": area,
                    "approx": len(cv2.approxPolyDP(contour, 0.04 * perimeter, True)),
                    "circularity": 4 * np.pi * area / (perimeter * perimeter),
                    "solidity": area / hull_area if hull_area else 0.0,
                    "aspect": part_width / part_height if part_height else 0.0,
                }
            )
        return parts
