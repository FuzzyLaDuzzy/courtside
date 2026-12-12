"""Play-by-play: every play of a game in words, with the score after it."""

from __future__ import annotations

from typing import Any

from app.models import Play
from app.parse import as_dict, dicts, dig, to_bool, to_int, to_str


def map_plays(raw: Any) -> list[Play]:
    """Plays in game order. Plays without text have nothing to show and are left out."""
    plays: list[Play] = []
    away = home = 0
    for play in dicts(as_dict(raw).get("plays")):
        away = to_int(play.get("awayScore"), away)
        home = to_int(play.get("homeScore"), home)
        text = " ".join((to_str(play.get("text")) or "").split())  # ESPN writes "bad pass\nturnover"
        play_id = to_str(play.get("id"))
        if not text or not play_id:
            continue
        plays.append(
            Play(
                id=play_id,
                period=to_int(dig(play, "period", "number")) or 0,
                clock=to_str(dig(play, "clock", "displayValue")) or "",
                team_id=to_str(dig(play, "team", "id")),
                text=text,
                scoring=bool(to_bool(play.get("scoringPlay"))),
                away_score=away,
                home_score=home,
            )
        )
    return plays
