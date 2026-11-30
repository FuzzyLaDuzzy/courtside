"""ESPN mapping for the simulations: the season's games, season stats, and win probability."""

from __future__ import annotations

import re
from typing import Any

from app.models import SeasonGame, SimPlayer, TeamRates, WinProbability, WinProbPoint
from app.parse import as_dict, dicts, dig, to_datetime, to_float, to_int, to_str
from app.providers.espn.mappers import HEADSHOT_SMALL, athlete_headshot, map_status, sized_image

# The NBA Cup final is the one regular-season game that doesn't count in the standings.
_CUP_FINAL = re.compile(r"\bcup\b.*\b(championship|final)\b", re.IGNORECASE)


# ------------------------------------------------------------------- schedule


def map_season_games(
    raw: Any, season_types: tuple[int, ...] = (2,), season: int | None = None
) -> list[SeasonGame]:
    """Games of the given kinds (2 regular season, 3 playoffs) from a scoreboard response,
    optionally only those of one season (the year it ends)."""
    games: list[SeasonGame] = []
    for event in dicts(dig(raw, "events")):
        if to_int(dig(event, "season", "type")) not in season_types:
            continue
        if season is not None and to_int(dig(event, "season", "year")) != season:
            continue
        competition = as_dict(dig(event, "competitions", 0))
        note = " ".join(to_str(n.get("headline")) or "" for n in dicts(competition.get("notes")))
        if _CUP_FINAL.search(note):
            continue
        sides = {to_str(c.get("homeAway")): c for c in dicts(competition.get("competitors"))}
        home, away = as_dict(sides.get("home")), as_dict(sides.get("away"))
        home_id, away_id = to_str(dig(home, "team", "id")), to_str(dig(away, "team", "id"))
        game_id = to_str(event.get("id"))
        if not game_id or not home_id or not away_id:
            continue
        state = map_status(event.get("status")).state
        played = state in ("in", "post")
        games.append(
            SeasonGame(
                id=game_id,
                date=to_datetime(event.get("date")),
                home=home_id,
                away=away_id,
                state=state,
                home_score=to_int(home.get("score")) if played else None,
                away_score=to_int(away.get("score")) if played else None,
            )
        )
    return games


# ---------------------------------------------------------------- season stats

_TEAM_FIELDS = {
    "gamesPlayed": "games",
    "avgPoints": "points",
    "avgFieldGoalsMade": "fgm",
    "avgFieldGoalsAttempted": "fga",
    "avgThreePointFieldGoalsMade": "tpm",
    "avgThreePointFieldGoalsAttempted": "tpa",
    "avgFreeThrowsMade": "ftm",
    "avgFreeThrowsAttempted": "fta",
    "avgOffensiveRebounds": "oreb",
    "avgDefensiveRebounds": "dreb",
    "avgAssists": "ast",
    "avgTurnovers": "tov",
    "avgSteals": "stl",
    "avgBlocks": "blk",
}


def _labelled(
    categories: list[dict[str, Any]], glossary: list[dict[str, Any]]
) -> list[tuple[str, dict[str, Any]]]:
    """Pair each category's values with its stat names. ESPN only names the first of a repeated category."""
    names_by_category: dict[str, list[Any]] = {}
    for entry in glossary:
        names = entry.get("names")
        if isinstance(names, list) and names:
            names_by_category.setdefault(to_str(entry.get("name")) or "", names)
    labelled = []
    for category in categories:
        name = to_str(category.get("name")) or ""
        values = category.get("values")
        labels = names_by_category.get(name, [])
        if isinstance(values, list):
            labelled.append(
                (to_str(category.get("displayName")) or name, dict(zip(labels, values, strict=False)))
            )
    return labelled


def map_team_season_stats(raw: Any) -> dict[str, tuple[TeamRates, TeamRates]]:
    """Per-game stats for every team: (the team's own, what its opponents average)."""
    glossary = dicts(dig(raw, "categories"))
    result: dict[str, tuple[TeamRates, TeamRates]] = {}
    for entry in dicts(dig(raw, "teams")):
        team_id = to_str(dig(entry, "team", "id"))
        if not team_id:
            continue
        own: dict[str, float] = {}
        opponent: dict[str, float] = {}
        for label, values in _labelled(dicts(entry.get("categories")), glossary):
            target = opponent if label.lower().startswith("opponent") else own
            for stat, field in _TEAM_FIELDS.items():
                value = to_float(values.get(stat))
                if value is not None and field not in target:
                    target[field] = value
        games = int(own.get("games", 0))
        own["games"] = opponent["games"] = games
        result[team_id] = (TeamRates(**own), TeamRates(**opponent))
    return result


_PLAYER_FIELDS = {
    "gamesPlayed": "games",
    "avgMinutes": "minutes",
    "avgPoints": "points",
    "avgFieldGoalsMade": "fgm",
    "avgFieldGoalsAttempted": "fga",
    "avgThreePointFieldGoalsMade": "tpm",
    "avgThreePointFieldGoalsAttempted": "tpa",
    "avgFreeThrowsMade": "ftm",
    "avgFreeThrowsAttempted": "fta",
    "avgRebounds": "reb",
    "avgAssists": "ast",
    "avgSteals": "stl",
    "avgBlocks": "blk",
    "avgTurnovers": "tov",
}


def map_player_season_stats(raw: Any) -> dict[str, list[SimPlayer]]:
    """Every player's per-game averages, grouped by team id."""
    glossary = dicts(dig(raw, "categories"))
    by_team: dict[str, list[SimPlayer]] = {}
    for entry in dicts(dig(raw, "athletes")):
        athlete = as_dict(entry.get("athlete"))
        player_id, team_id = to_str(athlete.get("id")), to_str(athlete.get("teamId"))
        name = to_str(athlete.get("displayName"))
        if not player_id or not team_id or not name:
            continue
        fields: dict[str, float] = {}
        for _label, values in _labelled(dicts(entry.get("categories")), glossary):
            for stat, field in _PLAYER_FIELDS.items():
                value = to_float(values.get(stat))
                if value is not None and field not in fields:
                    fields[field] = value
        games = int(fields.pop("games", 0))
        # Every team the player suited up for that season; the stats are the combined line.
        teams = [t for t in (to_str(dig(team, "id")) for team in dicts(athlete.get("teams"))) if t]
        played_for = list(dict.fromkeys([*teams, team_id]))
        player = SimPlayer(
            id=player_id,
            name=name,
            short_name=to_str(athlete.get("shortName")) or name,
            position=to_str(dig(athlete, "position", "abbreviation")),
            headshot=sized_image(athlete_headshot(athlete), *HEADSHOT_SMALL),
            games=games,
            traded=len(played_for) > 1,
            **fields,
        )
        for team in played_for:
            entry = player if team == team_id else player.model_copy(update={"left": True})
            by_team.setdefault(team, []).append(entry)
    for players in by_team.values():
        players.sort(key=lambda p: p.minutes, reverse=True)
    return by_team


# ------------------------------------------------------------ win probability

REGULATION_PERIOD = 12 * 60
OVERTIME_PERIOD = 5 * 60
MAX_POINTS = 400


def period_start(period: int) -> int:
    """Seconds of game time before ``period`` (1-based) starts."""
    regulation = min(period - 1, 4)
    overtime = max(period - 5, 0)
    return regulation * REGULATION_PERIOD + overtime * OVERTIME_PERIOD


def clock_seconds(text: str | None) -> float | None:
    """ESPN game clocks: "11:44", "5:02" or, in the last minute, "45.2"."""
    if not text:
        return None
    try:
        if ":" in text:
            minutes, seconds = text.split(":", 1)
            return int(minutes) * 60 + float(seconds)
        return float(text)
    except ValueError:
        return None


def map_win_probability(raw: Any) -> WinProbability | None:
    data = as_dict(raw)
    pregame = to_float(dig(data, "predictor", "homeTeam", "gameProjection"))
    plays = {to_str(p.get("id")): p for p in dicts(data.get("plays"))}
    # The play-by-play is in game order; the win-probability list isn't always.
    order = {play_id: index for index, play_id in enumerate(plays)}
    entries = sorted(
        dicts(data.get("winprobability")),
        key=lambda entry: order.get(to_str(entry.get("playId")), len(order)),
    )

    points: list[WinProbPoint] = []
    for entry in entries:
        play = plays.get(to_str(entry.get("playId")))
        chance = to_float(entry.get("homeWinPercentage"))
        if play is None or chance is None:
            continue
        period = to_int(dig(play, "period", "number"), 0) or 0
        clock = to_str(dig(play, "clock", "displayValue"))
        remaining = clock_seconds(clock)
        if period < 1 or remaining is None:
            continue
        length = REGULATION_PERIOD if period <= 4 else OVERTIME_PERIOD
        points.append(
            WinProbPoint(
                elapsed=round(period_start(period) + max(0.0, length - remaining)),
                home=max(0.0, min(1.0, chance)),
                period=period,
                clock=clock,
                home_score=to_int(play.get("homeScore"), 0) or 0,
                away_score=to_int(play.get("awayScore"), 0) or 0,
            )
        )
    points = _thin(points)
    if not points and pregame is None:
        return None
    return WinProbability(pregame_home=None if pregame is None else pregame / 100, points=points)


def _thin(points: list[WinProbPoint]) -> list[WinProbPoint]:
    """Drop points that change nothing visible, keeping every score change and the ends."""
    if len(points) <= 2:
        return points
    kept = [points[0]]
    for point in points[1:-1]:
        last = kept[-1]
        if (
            abs(point.home - last.home) >= 0.005
            or point.home_score != last.home_score
            or point.away_score != last.away_score
            or point.period != last.period
        ):
            kept.append(point)
    kept.append(points[-1])
    if len(kept) > MAX_POINTS:  # very long overtime games: keep an even sample
        step = len(kept) / MAX_POINTS
        kept = [kept[int(i * step)] for i in range(MAX_POINTS - 1)] + [kept[-1]]
    return kept
