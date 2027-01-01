import json
from typing import Any

import httpx

from app.config import LLMSettings


class LLMUnavailable(RuntimeError):
    pass


def _extract_json_object(content: str) -> dict[str, Any]:
    text = content.strip()
    if text.startswith("```"):
        lines = text.splitlines()
        if lines and lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip().startswith("```"):
            lines = lines[:-1]
        text = "\n".join(lines).strip()
    try:
        parsed = json.loads(text)
    except json.JSONDecodeError:
        start = text.find("{")
        end = text.rfind("}")
        if start == -1 or end == -1 or end <= start:
            raise LLMUnavailable("Model returned non-JSON content") from None
        try:
            parsed = json.loads(text[start : end + 1])
        except json.JSONDecodeError as exc:
            raise LLMUnavailable("Model returned invalid JSON") from exc
    if not isinstance(parsed, dict):
        raise LLMUnavailable("Model returned a non-object JSON payload")
    return parsed


async def request_json(
    settings: LLMSettings,
    messages: list[dict[str, Any]],
    *,
    transport: httpx.AsyncBaseTransport | None = None,
) -> dict[str, Any]:
    url = f"{settings.base_url.rstrip('/')}/chat/completions"
    payload = {
        "model": settings.model,
        "messages": messages,
        "temperature": 0,
    }
    headers = {
        "Authorization": f"Bearer {settings.api_key}",
        "Content-Type": "application/json",
    }
    try:
        async with httpx.AsyncClient(timeout=settings.timeout_seconds, transport=transport) as client:
            response = await client.post(url, headers=headers, json=payload)
            response.raise_for_status()
            data = response.json()
    except Exception as exc:
        raise LLMUnavailable("Model request failed") from exc

    try:
        content = data["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError) as exc:
        raise LLMUnavailable("Model response did not include message content") from exc
    if isinstance(content, list):
        content = "".join(
            part.get("text", "")
            for part in content
            if isinstance(part, dict) and isinstance(part.get("text"), str)
        )
    if not isinstance(content, str):
        raise LLMUnavailable("Model message content was not text")
    return _extract_json_object(content)
