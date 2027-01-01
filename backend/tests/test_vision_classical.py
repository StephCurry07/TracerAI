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
# ------------------------------------------------------------ the real stills
#
# Every assertion below is a frame in ``data/`` read as an upload would read it.
# The pack ships four stills per scene; the times, markings and destinations are
# never written into the test, because the point is that the reader recovers
# them. Expectations come from ``data/START-HERE.txt`` (inventory) and
# ``data/ANSWERS.txt`` (operator answer key).

#: Scene -> the two desk stickers, projector first. From START-HERE.txt.
PACK = {
    "Scene-04": ("star", "square"),
    "Scene-05": ("circle", "stripes"),
    "Scene-06": ("triangle", "square"),
    "Scene-07": ("circle", "stripes"),
    "Scene-08": ("triangle", "star"),
    "Scene-09": ("triangle", "square"),
    "Scene-10": ("star", "square"),
    "Scene-11": ("circle", "stripes"),
    "Scene-12": ("star", "triangle"),
    "Scene-13": ("triangle", "square"),
}


def test_the_hour_rollover_scene_is_read_exactly() -> None:
    """Scene-08, the still whose clock crosses an hour. Nothing is typed in."""
    pytest.importorskip("rapidocr_onnxruntime", reason="local OCR not installed")
    adapter = ClassicalVisionAdapter()
    expected = {
        ("A1", "desk"): ("12:59:52", "star"),
        ("A2", "desk"): ("12:59:56", "triangle"),
        ("B1", "dock"): ("13:00:04", None),
        ("B2", "dock"): ("13:00:08", None),
    }
    for (name, role), (clock, marking) in expected.items():
        readings = adapter.extract([frame("Scene-08", name, role)])["E01"]
        assert readings["time"] == clock, f"{name} clock"
        if role == "desk":
            assert readings["marking"] == marking, f"{name} marking"


def test_destinations_are_read_from_the_van() -> None:
    pytest.importorskip("rapidocr_onnxruntime", reason="local OCR not installed")
    adapter = ClassicalVisionAdapter()
    read = adapter.extract(
        [frame("Scene-08", "B1", "dock", "E03"), frame("Scene-08", "B2", "dock", "E04")]
    )
    assert read["E03"]["destination"] == "east"
    assert read["E04"]["destination"] == "west"


@pytest.mark.parametrize("scene", sorted(PACK))
def test_every_desk_marking_in_the_pack_is_read(scene: str) -> None:
    """Geometry only, so this holds with no OCR engine installed.

    Scene-06 is the exception the demo is built on: its second still is motion
    blurred, so the label is found but the shape is not named, and the operator
    is asked instead of told.
    """
    adapter = ClassicalVisionAdapter(load_ocr=False)
    readings = [
        adapter.extract([frame(scene, name, "desk")])["E01"]["marking"]
        for name in ("A1", "A2")
    ]

    expected = set(PACK[scene])
    if scene == "Scene-06":
        expected.discard("square")  # motion blurred: refused, not guessed
    assert {marking for marking in readings if marking} == expected


def test_a_dock_reading_can_never_carry_a_marking() -> None:
    adapter = ClassicalVisionAdapter(load_ocr=False)
    readings = adapter.extract([frame("Scene-08", "B1", "dock")])["E01"]
    observation = normalize_record(ManifestEntry(id="E01", role="dock"), readings)
    assert observation.marking is None


def test_the_factory_selects_the_classical_adapter_with_no_key() -> None:
    from app.services.vision import build_vision_adapter

    adapter = build_vision_adapter({"TRACER_VISION_PROVIDER": "classical"})
    assert adapter.name == "classical"


# ------------------------------------------------------- full demo walkthrough

SCENES = {
    # Only the scenes whose four stills are read cleanly: no operator correction
    # is needed, so the verdict must fall out of the pixels alone. The inventory
    # and goal come from START-HERE.txt; the expected counts from ANSWERS.txt.
    "Scene-04": {
        "items": {"star": "projector", "square": "mixer"},
        "target": {"destination": "north", "requiredItem": "projector"},
        "status": "INCONCLUSIVE",
        "feasible": 4,
        "assignments": 2,
    },
    "Scene-08": {
        "items": {"triangle": "projector", "star": "mixer"},
        "target": {"destination": "east", "requiredItem": "projector"},
        "status": "MISROUTED",
        "feasible": 3,
        "assignments": 1,
    },
    "Scene-09": {
        "items": {"triangle": "projector", "square": "mixer"},
        "target": {"destination": "west", "requiredItem": "projector"},
        "status": "INCONSISTENT",
        "feasible": 0,
        "assignments": 0,
    },
    "Scene-10": {
        "items": {"star": "projector", "square": "mixer"},
        "target": {"destination": "north", "requiredItem": "projector"},
        "status": "INCONCLUSIVE",
        "feasible": 6,
        "assignments": 2,
    },
    "Scene-11": {
        # Reverse chronology: the circle departs second and still goes north.
        "items": {"circle": "projector", "stripes": "mixer"},
        "target": {"destination": "north", "requiredItem": "projector"},
        "status": "VERIFIED",
        "feasible": 3,
        "assignments": 1,
    },
}


def _snapshot(scene: str, spec: dict) -> dict:
    adapter = ClassicalVisionAdapter()
    frames = [
        frame(scene, "A1", "desk", "E01"),
        frame(scene, "A2", "desk", "E02"),
        frame(scene, "B1", "dock", "E03"),
        frame(scene, "B2", "dock", "E04"),
    ]
    read = adapter.extract(frames)
    return {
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


@pytest.mark.parametrize("scene", sorted(SCENES))
def test_a_scene_solves_to_its_documented_verdict(scene: str) -> None:
    """Four stills in, the answer key's verdict out — no model, no key, no typing."""
    pytest.importorskip("rapidocr_onnxruntime", reason="local OCR not installed")
    from app.solver import solve

    spec = SCENES[scene]
    result = solve(_snapshot(scene, spec))

    detail = [
        (row.offset, [(leg.departureId, leg.arrivalId, leg.seconds) for leg in row.legs], row.violations)
        for row in result.scenarios
    ]
    assert result.status == spec["status"], detail
    assert result.feasibleCount == spec["feasible"], detail
    assert result.assignmentCount == spec["assignments"], detail


@pytest.mark.parametrize(
    ("scene", "evidence_id", "field"),
    [
        # The three scenes the operator must finish. Each refuses exactly one
        # field and keeps the verdict back: a reader that guessed the right value
        # here would have failed the test the demo is about.
        ("Scene-05", "B1", "time"),
        ("Scene-06", "A2", "marking"),
        ("Scene-07", "B1", "destination"),
    ],
)
def test_an_unreadable_field_is_refused_not_guessed(
    scene: str, evidence_id: str, field: str
) -> None:
    pytest.importorskip("rapidocr_onnxruntime", reason="local OCR not installed")
    adapter = ClassicalVisionAdapter()
    role = "desk" if evidence_id.startswith("A") else "dock"
    readings = adapter.extract([frame(scene, evidence_id, role)])["E01"]

    assert readings.get(field) is None, readings
# ------------------------------------------------------- the blurred clock

def test_a_sharp_flash_frame_keeps_its_time() -> None:
    """Scene 04 flashB is readable: a time, and no blur complaint."""
    adapter = ClassicalVisionAdapter()
    read = adapter.extract([frame("Scene-04", "calibration/flashB", "flashB", "E09")])

    assert read["E09"]["time"] == "20:41:07"
    assert "reviewNote" not in read["E09"]


def test_the_obscured_flash_frame_reports_no_time_and_says_why() -> None:
    """Scene 12 flashB has its clock obscured: null time, measured reason.

    The point of the test is the refusal. A model that answers 20:41:06 here has
    invented the offset that decides the whole case.
    """
    adapter = ClassicalVisionAdapter()
    read = adapter.extract([frame("Scene-12", "calibration/flashB", "flashB", "E09")])

    assert read["E09"]["time"] is None
    note = str(read["E09"]["reviewNote"])
    assert "blurred" in note and "sharpness" in note


def test_a_flat_clock_strip_is_flagged_with_a_number() -> None:
    """The metric is a measurement, not a lucky comparison with one file."""
    np = pytest.importorskip("numpy")
    adapter = ClassicalVisionAdapter()
    flat = np.full((480, 640, 3), 200, dtype=np.uint8)

    assert adapter.clock_sharpness(flat) == 0.0
    assert adapter._clock_blur_note(flat) is not None


def test_the_consensus_merge_keeps_the_reason_a_field_is_blank() -> None:
    from app.services.vision import ConsensusVisionAdapter

    class Blurred:
        name = "blurred"

        def extract(self, frames):
            return {f.id: {"time": None, "marking": "circle", "reviewNote": "clock strip looks blurred (sharpness 2141, needs 2500)"} for f in frames}

    class Agreeing:
        name = "agreeing"

        def extract(self, frames):
            return {f.id: {"time": None, "marking": "circle"} for f in frames}

    merged = ConsensusVisionAdapter(Blurred(), Agreeing()).extract(
        [frame("Scene-04", "A1", "desk", "E01")]
    )

    assert merged["E01"]["marking"] == "circle"
    assert "sharpness 2141" in str(merged["E01"]["reviewNote"])


def test_the_calibration_pairs_read_the_offsets_the_key_states() -> None:
    """Scene-04 is +7, Scene-13 is +5, Scene-12's dock frame says nothing.

    Both facts are read from the frames, so this test fails if the reader drifts
    away from the pack the demo uses.
    """
    pytest.importorskip("rapidocr_onnxruntime", reason="local OCR not installed")
    adapter = ClassicalVisionAdapter()

    for scene, expected in (("Scene-04", 7), ("Scene-13", 5)):
        read = adapter.extract(
            [
                frame(scene, "calibration/flashA", "flashA", "E08"),
                frame(scene, "calibration/flashB", "flashB", "E09"),
            ]
        )
        assert read["E08"]["time"] is not None, f"{scene} flashA"
        assert read["E09"]["time"] is not None, f"{scene} flashB"
        assert sec_of(read["E09"]["time"]) - sec_of(read["E08"]["time"]) == expected

    blurred = adapter.extract([frame("Scene-12", "calibration/flashB", "flashB", "E09")])
    assert blurred["E09"]["time"] is None


def sec_of(clock: str) -> int:
    hours, minutes, seconds = (int(part) for part in clock.split(":"))
    return hours * 3600 + minutes * 60 + seconds
