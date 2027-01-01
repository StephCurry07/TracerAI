from typing import Any

from app.schemas.explanation import ExplanationResponse


def render_template_explanation(snapshot: Any, result: Any) -> ExplanationResponse:
    raise NotImplementedError
