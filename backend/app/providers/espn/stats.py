"""ESPN stat-key vocabulary -> :class:`StatLine` fields."""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

from app.models import StatLine
from app.parse import split_made_attempted, to_int

# ESPN key -> StatLine field, or a (made, attempted) pair for "X-Y" values.
STAT_KEYS: dict[str, str | tuple[str, str]] = {
    "minutes": "minutes",
    "points": "points",
    "fieldGoalsMade-fieldGoalsAttempted": ("fgm", "fga"),
    "threePointFieldGoalsMade-threePointFieldGoalsAttempted": ("tpm", "tpa"),
    "freeThrowsMade-freeThrowsAttempted": ("ftm", "fta"),
    "offensiveRebounds": "oreb",
    "defensiveRebounds": "dreb",
    "rebounds": "reb",
    "totalRebounds": "reb",
    "assists": "ast",
    "steals": "stl",
    "blocks": "blk",
    "turnovers": "tov",
    "fouls": "pf",
    "plusMinus": "plus_minus",
}


def stat_fields(keys: Sequence[Any], values: Sequence[Any]) -> dict[str, int | None]:
    """Pair ESPN keys with values by name, so column order never matters."""
    fields: dict[str, int | None] = {}
    for key, value in zip(keys, values, strict=False):
        target = STAT_KEYS.get(str(key))
        if target is None:
            continue
        if isinstance(target, tuple):
            made, attempted = split_made_attempted(value)
            fields[target[0]], fields[target[1]] = made, attempted
        else:
            fields[target] = to_int(value)
    return fields


def stat_line(keys: Sequence[Any], values: Sequence[Any]) -> StatLine | None:
    fields = stat_fields(keys, values)
    if not fields or all(v is None for v in fields.values()):
        return None
    return StatLine(**fields)
