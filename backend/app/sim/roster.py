"""A team's players in a season, with traded players' numbers for that team only."""

from __future__ import annotations

from app.models import CareerSplit, SimPlayer


def team_split(player: SimPlayer, career: CareerSplit, season: int, team_id: str) -> SimPlayer:
    """The player's averages with one team in one season (the league-wide feed only has the
    combined line for a traded player). Unchanged if the career data has no such row."""
    line = next(
        (
            row
            for row in career.seasons
            if row.season == season and not row.total and row.team is not None and row.team.id == team_id
        ),
        None,
    )
    if line is None or not line.games:
        return player
    update = {
        "games": line.games,
        "minutes": line.minutes,
        "points": line.points,
        "reb": line.rebounds,
        "ast": line.assists,
        "stl": line.steals,
        "blk": line.blocks,
        "tov": line.turnovers,
        "fgm": line.fgm,
        "fga": line.fga,
        "tpm": line.tpm,
        "tpa": line.tpa,
        "ftm": line.ftm,
        "fta": line.fta,
    }
    return player.model_copy(update={key: value for key, value in update.items() if value is not None})
