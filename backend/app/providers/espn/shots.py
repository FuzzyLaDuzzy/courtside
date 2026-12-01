"""Shot chart: every field-goal attempt in a game, with where it was taken from."""

from __future__ import annotations

import re
from typing import Any

from app.models import Shot
from app.parse import as_dict, dicts, dig, to_bool, to_float, to_int, to_str

# ESPN puts each shot on a half court in feet: x across (0-50, the basket at 25) and y from the
# basket's end with the rim at about y = 1 (checked against the distances in the play text).
# The rim is 5.25 ft from the baseline, so the baseline is at y = -4.25.
BASELINE_Y = -4.25
COURT_WIDTH = 50.0
HALF_COURT = 47.0

# The shooter, when the box score lacks them: "Karl-Anthony Towns misses 26-foot three point jumper",
# or for a blocked shot "Bam Adebayo blocks Tyler Kolek 's 8-foot driving floating jump shot".
_SHOOTER = re.compile(r"^(?:.+? blocks (?P<blocked>.+?) ?'s |(?P<shooter>.+?) (?:makes|misses) )")


def _player_names(data: dict[str, Any]) -> dict[str, str]:
    names: dict[str, str] = {}
    for group in dicts(dig(data, "boxscore", "players")):
        for block in dicts(group.get("statistics")):
            for entry in dicts(block.get("athletes")):
                athlete = as_dict(entry.get("athlete"))
                athlete_id = to_str(athlete.get("id"))
                name = to_str(athlete.get("shortName")) or to_str(athlete.get("displayName"))
                if athlete_id and name:
                    names[athlete_id] = name
    return names


def map_shots(raw: Any) -> list[Shot]:
    """Field-goal attempts in play order. Free throws have no spot on the court and are left out."""
    data = as_dict(raw)
    names = _player_names(data)
    shots: list[Shot] = []
    for play in dicts(data.get("plays")):
        if not to_bool(play.get("shootingPlay")):
            continue
        points = to_int(play.get("pointsAttempted")) or to_int(play.get("scoreValue"))
        x = to_float(dig(play, "coordinate", "x"))
        y = to_float(dig(play, "coordinate", "y"))
        team_id = to_str(dig(play, "team", "id"))
        play_id = to_str(play.get("id"))
        if points not in (2, 3) or x is None or y is None or not team_id or not play_id:
            continue
        depth = y - BASELINE_Y
        # Free throws and missing spots come as huge sentinel numbers; heaves can be past half court.
        if not (-2 <= x <= COURT_WIDTH + 2 and -1 <= depth <= 2 * HALF_COURT):
            continue
        participants = dicts(play.get("participants"))
        shooter = to_str(dig(participants[0], "athlete", "id")) if participants else None
        description = to_str(play.get("text"))
        named = _SHOOTER.match(description or "")
        shots.append(
            Shot(
                id=play_id,
                team_id=team_id,
                player_id=shooter,
                player=names.get(shooter or "") or (named and (named["blocked"] or named["shooter"])) or None,
                x=min(max(x, 0.0), COURT_WIDTH),
                y=max(depth, 0.0),
                made=bool(to_bool(play.get("scoringPlay"))),
                points=points,
                period=to_int(dig(play, "period", "number")) or 0,
                clock=to_str(dig(play, "clock", "displayValue")) or "",
                description=description,
            )
        )
    return shots
