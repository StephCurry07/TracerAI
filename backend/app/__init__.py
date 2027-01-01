"""TracerAI backend package.

Ownership (AGENTS.md):
  Dev A — ``app/main.py``, ``app/models.py``, ``app/solver.py``, ``routers/solve.py``
  Dev B — ``routers/extract.py``, ``routers/explain.py``, ``schemas/`` (extract and
          explanation payloads), ``services/vision.py``, ``services/witness.py``,
          ``services/cache.py``, ``services/claims.py``, ``services/templates.py``,
          ``services/validator.py``, ``services/narrator.py``,
          ``services/explain_service.py`` and the tests for those modules.

No model or network call may leave an adapter (``services/vision.py``,
``services/narrator.py``).
"""
