"""Shared test fixtures for the Dev B suite.

The seven contract fixtures stay the single source of truth: they are read from
``/fixtures`` untouched, never copied or edited.
"""

from __future__ import annotations

import json
from pathlib import Path
import sys

import pytest

BACKEND = Path(__file__).resolve().parents[1]
ROOT = BACKEND.parent
if str(BACKEND) not in sys.path:
    sys.path.insert(0, str(BACKEND))

FIXTURE_NAMES = (
    "ambiguous",
    "witness",
    "five",
    "blurred",
    "exact",
    "inconsistent",
    "venue2",
)

EXPECTED_STATUS = {
    "ambiguous": "INCONCLUSIVE",
    "witness": "INCONCLUSIVE",
    "five": "INCONCLUSIVE",
    "blurred": "VERIFIED",
    "exact": "VERIFIED",
    "inconsistent": "INCONSISTENT",
    "venue2": "MISROUTED",
}


def load_fixture(name: str) -> dict:
    path = ROOT / "fixtures" / f"{name}.json"
    return json.loads(path.read_text(encoding="utf-8"))


@pytest.fixture(params=FIXTURE_NAMES, ids=FIXTURE_NAMES)
def fixture_case(request: pytest.FixtureRequest) -> tuple[str, dict]:
    name = request.param
    return name, load_fixture(name)


@pytest.fixture
def ambiguous_case() -> dict:
    return load_fixture("ambiguous")
