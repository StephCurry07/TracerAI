"""Platform entry point: ``python -m app``.

A hosting platform does not run the command from the documentation. It runs
whatever its dashboard holds, and it expects the process to bind **0.0.0.0** on
the port it hands over in ``PORT``. Binding 127.0.0.1 there — which is what
``uvicorn app.main:app`` does when it is given no flags — looks like a crash: the
deploy reports that nothing ever listened, even though the app started fine.

So the address is decided here, in code, instead of in three command lines that a
dashboard can lose:

* ``PORT`` — set by Render, Fly and friends;
* ``TRACER_API_PORT`` — this project's own name, the one the Vite proxy reads;
* ``8080`` — the container convention, and the default the fly configs expect.

Local development does not need this module: ``uvicorn app.main:app --reload``
binds 127.0.0.1:8000, which is correct for a laptop and is what AGENTS.md
documents.
"""

from __future__ import annotations

import os

#: Port when nothing is configured. A container platform normally sets PORT, so
#: this only decides what a bare `python -m app` does.
DEFAULT_PORT = 8080

#: Every interface. A platform forwards traffic from outside the container, so
#: 127.0.0.1 would be invisible to it.
HOST = "0.0.0.0"


def port() -> int:
    """The port to bind, from the first of ``PORT``, ``TRACER_API_PORT``, 8080."""
    for name in ("PORT", "TRACER_API_PORT"):
        raw = (os.getenv(name) or "").strip()
        if not raw:
            continue
        try:
            return int(raw)
        except ValueError:
            raise SystemExit(
                f"{name}={raw!r} is not a port number. Set it to an integer."
            ) from None
    return DEFAULT_PORT


def main() -> None:
    import uvicorn

    from app.main import app

    bound = port()
    print(f"serving on http://{HOST}:{bound}")
    uvicorn.run(app, host=HOST, port=bound)


if __name__ == "__main__":
    main()
