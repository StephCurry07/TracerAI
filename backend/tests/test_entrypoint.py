"""The platform entry point decides its own address.

``uvicorn app.main:app`` with no flags binds 127.0.0.1:8000, which a container
platform cannot reach: the deploy fails with "no open ports detected" while the
app itself started perfectly. These tests hold the address so a future edit to a
Dockerfile or a dashboard line cannot quietly undo it.
"""

from __future__ import annotations

import pytest

from app.__main__ import DEFAULT_PORT, HOST, port

ENV_VARS = ("PORT", "TRACER_API_PORT")


@pytest.fixture()
def clean(monkeypatch: pytest.MonkeyPatch):
    for name in ENV_VARS:
        monkeypatch.delenv(name, raising=False)
    return monkeypatch


def test_it_binds_every_interface_not_loopback() -> None:
    """127.0.0.1 is the failure this module exists to prevent."""
    assert HOST == "0.0.0.0"


def test_the_platform_port_wins(clean) -> None:
    clean.setenv("PORT", "10000")
    clean.setenv("TRACER_API_PORT", "8001")
    assert port() == 10000


def test_the_project_name_is_honoured_when_the_platform_sets_nothing(clean) -> None:
    """The same name the Vite proxy reads, so a laptop stays consistent."""
    clean.setenv("TRACER_API_PORT", "8001")
    assert port() == 8001


def test_with_nothing_set_it_uses_the_container_default(clean) -> None:
    assert port() == DEFAULT_PORT == 8080


def test_blank_is_treated_as_unset(clean) -> None:
    clean.setenv("PORT", "   ")
    assert port() == DEFAULT_PORT


def test_a_bad_value_fails_loudly_instead_of_guessing(clean) -> None:
    clean.setenv("PORT", "eighty")
    with pytest.raises(SystemExit) as caught:
        port()
    assert "PORT" in str(caught.value)


def test_a_missing_native_library_degrades_ocr_instead_of_failing(monkeypatch) -> None:
    """onnxruntime wants libgomp, which a slim container image may not have.

    Importing the package succeeds there; constructing the engine raises. That
    must cost the text fields, not the whole upload — the markings are still
    readable and the timestamps become review tasks.
    """
    import sys
    import types

    from app.services import vision_classical

    def explode() -> object:
        raise ImportError("libgomp.so.1: cannot open shared object file")

    fake = types.ModuleType("rapidocr_onnxruntime")
    fake.RapidOCR = explode  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "rapidocr_onnxruntime", fake)

    assert vision_classical._build_ocr() is None


# ------------------------------------------------- the launcher disagrees

def _run(monkeypatch, argv: list[str], **env: str) -> None:
    from app.main import warn_about_binding

    for name in ENV_VARS:
        monkeypatch.delenv(name, raising=False)
    for name, value in env.items():
        monkeypatch.setenv(name, value)
    monkeypatch.setattr("sys.argv", ["uvicorn", "app.main:app", *argv])
    warn_about_binding()


def test_a_wrong_port_is_named_in_the_log(monkeypatch, capsys) -> None:
    """The exact launcher that produced 'no open ports detected'."""
    _run(monkeypatch, ["--port", "8001"], PORT="10000")
    out = capsys.readouterr().out
    assert "PORT=10000" in out
    assert "--port 8001" in out
    assert "python -m app" in out


def test_loopback_binding_is_named_in_the_log(monkeypatch, capsys) -> None:
    _run(monkeypatch, ["--host", "127.0.0.1", "--port", "10000"], PORT="10000")
    out = capsys.readouterr().out
    assert "--host 127.0.0.1" in out


def test_reload_is_named_in_the_log(monkeypatch, capsys) -> None:
    """The reloader supervises the socket in a child process."""
    _run(monkeypatch, ["--reload"], PORT="10000")
    assert "--reload" in capsys.readouterr().out


def test_the_recommended_command_is_quiet(monkeypatch, capsys) -> None:
    """`python -m app` passes no bind flags and must not be accused."""
    _run(monkeypatch, [], PORT="10000")
    assert capsys.readouterr().out == ""


def test_a_laptop_without_PORT_is_quiet(monkeypatch, capsys) -> None:
    _run(monkeypatch, ["--port", "8000"])
    assert capsys.readouterr().out == ""
