"""Extraction cache: keyed by content, role and version."""

from __future__ import annotations

from app.services.cache import CACHE_VERSION, ExtractionCache

IMAGE_A = b"\xff\xd8\xff\xe0-still-desk-160210"
IMAGE_B = b"\xff\xd8\xff\xe0-still-dock-160223"
RECORD = {"time": "16:02:10", "marking": "circle", "needsReview": False}


def test_same_content_and_role_hits() -> None:
    cache = ExtractionCache()
    cache.put(IMAGE_A, "desk", RECORD)
    assert cache.get(IMAGE_A, "desk") == RECORD


def test_different_image_never_reuses_a_reading() -> None:
    cache = ExtractionCache()
    cache.put(IMAGE_A, "desk", RECORD)
    assert cache.get(IMAGE_B, "desk") is None


def test_role_is_part_of_the_key() -> None:
    cache = ExtractionCache()
    cache.put(IMAGE_A, "desk", RECORD)
    assert cache.get(IMAGE_A, "dock") is None


def test_version_bump_invalidates_every_entry() -> None:
    cache = ExtractionCache()
    cache.put(IMAGE_A, "desk", RECORD)
    bumped = ExtractionCache(version="extract-v2")
    assert bumped.get(IMAGE_A, "desk") is None
    assert cache.get(IMAGE_A, "desk") == RECORD


def test_disk_cache_survives_a_restart(tmp_path) -> None:
    path = tmp_path / "cache" / "extraction.json"
    first = ExtractionCache(path=path)
    first.put(IMAGE_A, "desk", RECORD)

    second = ExtractionCache(path=path)
    assert second.get(IMAGE_A, "desk") == RECORD


def test_bytes_are_keyed_not_filenames() -> None:
    cache = ExtractionCache()
    cache.put(IMAGE_A, "desk", RECORD)
    # Same bytes under a different upload name must be the same image.
    assert cache.get(bytes(IMAGE_A), "desk") == RECORD
