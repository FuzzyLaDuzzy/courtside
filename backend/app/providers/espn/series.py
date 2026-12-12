"""Season series: every meeting of the two teams this season (or this playoff round)."""

from __future__ import annotations

from typing import Any

from app.models import SeasonSeries, SeriesGame
from app.parse import as_dict, dicts, dig, to_bool, to_int, to_str


def _game(event: dict[str, Any]) -> SeriesGame | None:
    teams = {to_str(c.get("homeAway")): c for c in dicts(event.get("competitors"))}
    away, home = as_dict(teams.get("away")), as_dict(teams.get("home"))
    game_id, date = to_str(event.get("id")), to_str(event.get("date"))
    away_id, home_id = to_str(dig(away, "team", "id")), to_str(dig(home, "team", "id"))
    if not (game_id and date and away_id and home_id):
        return None
    status = as_dict(event.get("statusType"))
    state = to_str(status.get("state")) or to_str(event.get("status")) or "pre"
    played = state != "pre"  # ESPN scores games not yet played 0-0
    winner = next((c for c in (away, home) if to_bool(c.get("winner"))), None)
    return SeriesGame(
        id=game_id,
        date=date,
        state=state,
        status=to_str(status.get("shortDetail")) or to_str(status.get("description")) or "",
        away_id=away_id,
        home_id=home_id,
        away_score=to_int(away.get("score")) if played else None,
        home_score=to_int(home.get("score")) if played else None,
        winner_id=to_str(dig(winner, "team", "id")) if winner else None,
    )


def map_season_series(raw: Any) -> list[SeasonSeries]:
    """In ESPN's order: in the playoffs that can be the round and the regular season."""
    found: list[SeasonSeries] = []
    for entry in dicts(as_dict(raw).get("seasonseries")):
        games = [g for g in (_game(e) for e in dicts(entry.get("events"))) if g]
        if games:
            found.append(
                SeasonSeries(
                    title=to_str(entry.get("title")) or to_str(entry.get("description")) or "Season series",
                    summary=to_str(entry.get("summary")),
                    games=games,
                )
            )
    return found
