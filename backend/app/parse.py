"""Defensive helpers for reading loosely-typed upstream JSON.

Every helper returns a default instead of raising when a field is missing
or has an unexpected type, so a shape change upstream degrades a field
rather than crashing a whole response.
"""

from __future__ import annotations

import re
from datetime import UTC, datetime
from typing import Any

_HEX = re.compile(r"^#?([0-9a-fA-F]{6})$")


def dig(obj: Any, *path: str | int, default: Any = None) -> Any:
    """Walk nested dicts/lists. ``dig(x, "a", 0, "b")`` ~ ``x["a"][0]["b"]``."""
    cur = obj
    for key in path:
        if isinstance(key, int):
            if isinstance(cur, list) and -len(cur) <= key < len(cur):
                cur = cur[key]
            else:
                return default
        elif isinstance(cur, dict):
            cur = cur.get(key)
        else:
            return default
        if cur is None:
            return default
    return cur


def as_list(value: Any) -> list[Any]:
    return value if isinstance(value, list) else []


def as_dict(value: Any) -> dict[str, Any]:
    return value if isinstance(value, dict) else {}


def dicts(value: Any) -> list[dict[str, Any]]:
    """Only the dict items of a list (drops nulls/strings mixed in)."""
    return [v for v in as_list(value) if isinstance(v, dict)]


def to_str(value: Any, default: str | None = None) -> str | None:
    if value is None or isinstance(value, (dict, list)):
        return default
    text = str(value).strip()
    return text if text else default


def to_float(value: Any, default: float | None = None) -> float | None:
    """Accepts numbers, numeric strings ("43.5", "43.5%") and ESPN value objects."""
    if isinstance(value, dict):
        value = value.get("value", value.get("displayValue"))
    if isinstance(value, bool):
        return default
    if isinstance(value, (int, float)):
        return float(value)
    if isinstance(value, str):
        cleaned = value.strip().rstrip("%").replace(",", "")
        if cleaned.startswith("+"):
            cleaned = cleaned[1:]
        try:
            return float(cleaned)
        except ValueError:
            return default
    return default


def to_int(value: Any, default: int | None = None) -> int | None:
    number = to_float(value)
    if number is None:
        return default
    return round(number)


def to_bool(value: Any, default: bool | None = None) -> bool | None:
    if isinstance(value, bool):
        return value
    if isinstance(value, str) and value.lower() in {"true", "false"}:
        return value.lower() == "true"
    return default


def to_datetime(value: Any) -> datetime | None:
    """Parse ESPN timestamps such as ``2026-11-28T22:00Z`` into aware UTC datetimes."""
    text = to_str(value)
    if not text:
        return None
    try:
        parsed = datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=UTC)
    return parsed.astimezone(UTC)


def to_color(value: Any) -> str | None:
    """Normalise ``"1d428a"`` / ``"#1D428A"`` to ``"#1d428a"``; anything else -> None."""
    text = to_str(value)
    if not text:
        return None
    match = _HEX.match(text)
    return f"#{match.group(1).lower()}" if match else None


def split_made_attempted(value: Any) -> tuple[int | None, int | None]:
    """``"39-90"`` -> ``(39, 90)``."""
    text = to_str(value)
    if not text or "-" not in text:
        return None, None
    made, _, attempted = text.partition("-")
    return to_int(made), to_int(attempted)
