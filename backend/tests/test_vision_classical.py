"""Classical extraction: the geometry rules, then the real synthetic stills.

The image tests are the honest ones: they read the frames in ``data/`` exactly
as an upload would, so a change that breaks the demo breaks a test here.
"""

from __future__ import annotations

import pytest

from app.schemas.extraction import ManifestEntry
from app.services.vision import UploadedFrame, normalize_record
from tests.conftest import ROOT

pytest.importorskip("cv2", reason="classical extraction needs opencv-python-headless")

from app.services.vision_classical import ClassicalVisionAdapter, _classify  # noqa: E402


def part(
    approx: int,
    *,
    circularity: float = 1.0,
    solidity: float = 1.0,
    aspect: float = 1.0,
) -> dict:
    return {
        "approx": approx,
        "circularity": circularity,
        "solidity": solidity,
        "aspect": aspect,
        "area": 1_000.0,
    }


def frame(scene: str, name: str, role: str, evidence_id: str = "E01") -> UploadedFrame:
    path = ROOT / "data" / scene / f"{name}.jpg"
    if not path.exists():  # pragma: no cover - data ships with the branch
        pytest.skip(f"{path} is missing")
    return UploadedFrame(
        entry=ManifestEntry(id=evidence_id, role=role),
        filename=path.name,
        content=path.read_bytes(),
    )


# --------------------------------------------------------------- the rules


def test_geometry_names_each_sticker() -> None:
    assert _classify([part(8, circularity=0.9)]) == "circle"
    assert _classify([part(3, solidity=1.0)]) == "triangle"
    assert _classify([part(4, aspect=1.02)]) == "square"
    assert _classify([part(10, circularity=0.45, solidity=0.55)]) == "star"
    assert (
        _classify([part(4, aspect=0.72), part(4, aspect=0.76), part(4, aspect=0.76)])
        == "stripes"
    )


def test_geometry_refuses_what_it_cannot_name() -> None:
    assert _classify([]) is None
    assert _classify([part(7, circularity=0.6, solidity=0.95)]) is None
    assert _classify([part(4, aspect=1.0), part(4, aspect=1.0)]) is None


# ------------------------------------------------------------ the real stills


def test_scene_one_stills_read_exactly() -> None:
    """The fixture timestamps, read off the frames rather than typed in."""
    pytest.importorskip("rapidocr_onnxruntime", reason="local OCR not installed")
    adapter = ClassicalVisionAdapter()
    expected = {
        ("A1", "desk"): ("16:02:10", "circle"),
        ("A2", "desk"): ("16:02:14", "stripes"),
        ("B1", "dock"): ("16:02:23", None),
        ("B2", "dock"): ("16:02:26", None),
    }
    for (name, role), (clock, marking) in expected.items():
        readings = adapter.extract([frame("Scene-1", name, role)])["E01"]
        assert readings["time"] == clock, f"{name} clock"
        if role == "desk":
            assert readings["marking"] == marking, f"{name} marking"


def test_destinations_are_read_from_the_van() -> None:
    pytest.importorskip("rapidocr_onnxruntime", reason="local OCR not installed")
    adapter = ClassicalVisionAdapter()
    assert adapter.extract([frame("Scene-1", "B1", "dock")])["E01"]["destination"] == "north"
    assert adapter.extract([frame("Scene-1", "B2", "dock")])["E01"]["destination"] == "south"


@pytest.mark.parametrize(
    ("scene", "expected"),
    [
        ("Scene-2", {"triangle", "square"}),
        ("Scene-3", {"star", "triangle"}),
    ],
)
def test_every_desk_marking_in_the_demo_set(scene: str, expected: set[str]) -> None:
    """Geometry only, so this holds with no OCR engine installed."""
    adapter = ClassicalVisionAdapter(load_ocr=False)
    read = {
        adapter.extract([frame(scene, name, "desk")])["E01"]["marking"]
        for name in ("A1", "A2")
    }
    assert read == expected


def test_a_dock_reading_can_never_carry_a_marking() -> None:
    adapter = ClassicalVisionAdapter(load_ocr=False)
    readings = adapter.extract([frame("Scene-1", "B1", "dock")])["E01"]
    observation = normalize_record(ManifestEntry(id="E01", role="dock"), readings)
    assert observation.marking is None


def test_the_factory_selects_the_classical_adapter_with_no_key() -> None:
    from app.services.vision import build_vision_adapter

    adapter = build_vision_adapter({"TRACER_VISION_PROVIDER": "classical"})
    assert adapter.name == "classical"


# ------------------------------------------------------- full demo walkthrough

SCENES = {
    # Inventory and goal per scene, from data/README.txt. The times, markings and
    # destinations are not written here: the adapter must read them.
    "Scene-1": {
        "items": {"circle": "projector", "stripes": "mixer"},
        "target": {"destination": "north", "requiredItem": "projector"},
        "status": "INCONCLUSIVE",
    },
    "Scene-2": {
        "items": {"triangle": "projector", "square": "mixer"},
        "target": {"destination": "west", "requiredItem": "projector"},
        "status": "VERIFIED",
    },
    "Scene-3": {
        "items": {"star": "mixer", "triangle": "projector"},
        "target": {"destination": "east", "requiredItem": "projector"},
        "status": "MISROUTED",
    },
}


@pytest.mark.parametrize("scene", sorted(SCENES))
def test_a_scene_solves_to_its_documented_verdict(scene: str) -> None:
    """Four stills in, the readme's verdict out — no model, no key, no typing."""
    pytest.importorskip("rapidocr_onnxruntime", reason="local OCR not installed")
    from app.solver import solve

    spec = SCENES[scene]
    adapter = ClassicalVisionAdapter()
    frames = [
        frame(scene, "A1", "desk", "E01"),
        frame(scene, "A2", "desk", "E02"),
        frame(scene, "B1", "dock", "E03"),
        frame(scene, "B2", "dock", "E04"),
    ]
    read = adapter.extract(frames)
    for evidence_id in ("E01", "E02", "E03", "E04"):
        assert read[evidence_id]["time"] is not None, f"{evidence_id} time"

    snapshot = {
        "departures": [
            {
                "id": evidence_id,
                "time": read[evidence_id]["time"],
                "marking": read[evidence_id]["marking"],
                "item": spec["items"][read[evidence_id]["marking"]],
            }
            for evidence_id in ("E01", "E02")
        ],
        "arrivals": [
            {
                "id": evidence_id,
                "time": read[evidence_id]["time"],
                "destination": read[evidence_id]["destination"],
                "marking": None,
            }
            for evidence_id in ("E03", "E04")
        ],
        "target": spec["target"],
        "travel": {"id": "E05", "min": 4, "max": 11},
        "clock": {"id": "E06", "offsets": [5, 6, 7]},
        "calibration": None,
        "witness": None,
    }

    result = solve(snapshot)

    assert result.status == spec["status"], [
        (row.offset, [(leg.departureId, leg.arrivalId, leg.seconds) for leg in row.legs], row.violations)
        for row in result.scenarios
    ]
