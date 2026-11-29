"""Team strength and the rest-of-season schedule, for the playoff-odds simulation.

A team's rating is its average point margin, adjusted for the opponents it played and
for home court (a "simple rating system"), then pulled toward average while there are
few games to go on. It reads as "points per game better than an average team".
"""

from __future__ import annotations

import math
from collections import Counter
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime

from app.models import SeasonGame, SeasonSimInput, SimGame, SimTeam, Standings

GAME_SD = 12.0  # single-game margins scatter this much around the expected margin
PRIOR_GAMES = 10.0  # every team starts as if it had played this many average games
DRIFT = 1.0  # how far a team's true level may move over the rest of the season (points)
DEFAULT_HOME_COURT = 2.5
HOME_COURT_PRIOR = 100  # games' worth of weight on the default home-court edge
REMAINING_STATES = {"pre", "in", "postponed"}


@dataclass(frozen=True)
class Ratings:
    rating: dict[str, float]
    games: Counter[str]
    home_court: float


def fit_ratings(games: Iterable[SeasonGame], team_ids: set[str], iterations: int = 100) -> Ratings:
    played = [
        g
        for g in games
        if g.state == "post"
        and g.home_score is not None
        and g.away_score is not None
        and g.home in team_ids
        and g.away in team_ids
    ]
    count: Counter[str] = Counter()
    for g in played:
        count[g.home] += 1
        count[g.away] += 1
    rating = dict.fromkeys(team_ids, 0.0)
    home_court = DEFAULT_HOME_COURT
    if not played:
        return Ratings(rating, count, home_court)

    for _ in range(iterations):
        residual = sum((g.home_score - g.away_score) - (rating[g.home] - rating[g.away]) for g in played)  # type: ignore[operator]
        home_court = (residual + DEFAULT_HOME_COURT * HOME_COURT_PRIOR) / (len(played) + HOME_COURT_PRIOR)
        totals = dict.fromkeys(team_ids, 0.0)
        for g in played:
            margin = g.home_score - g.away_score - home_court  # type: ignore[operator]
            totals[g.home] += margin + rating[g.away]
            totals[g.away] += -margin + rating[g.home]
        updated = {t: totals[t] / count[t] if count[t] else 0.0 for t in team_ids}
        rated = [t for t in team_ids if count[t]]
        center = sum(updated[t] for t in rated) / len(rated)
        rating = {t: (updated[t] - center) if count[t] else 0.0 for t in team_ids}

    shrunk = {t: rating[t] * count[t] / (count[t] + PRIOR_GAMES) for t in team_ids}
    return Ratings(shrunk, count, home_court)


def uncertainty(games_played: int) -> float:
    """Standard deviation of a team's true rating, given how many games we've seen."""
    return math.sqrt(GAME_SD**2 / (games_played + PRIOR_GAMES) + DRIFT**2)


def build_season_input(standings: Standings, games: Iterable[SeasonGame], now: datetime) -> SeasonSimInput:
    entries = {
        entry.team.id: (conference, entry)
        for conference in standings.conferences
        for entry in conference.entries
    }
    team_ids = set(entries)
    unique = {g.id: g for g in games if g.home in team_ids and g.away in team_ids}
    season_games = sorted(unique.values(), key=lambda g: (g.date is None, g.date, g.id))

    wins: Counter[str] = Counter()
    losses: Counter[str] = Counter()
    left: Counter[str] = Counter()
    remaining: list[SimGame] = []
    for g in season_games:
        if g.state == "post" and g.home_score is not None and g.away_score is not None:
            winner, loser = (g.home, g.away) if g.home_score > g.away_score else (g.away, g.home)
            wins[winner] += 1
            losses[loser] += 1
        elif g.state in REMAINING_STATES:
            remaining.append(SimGame(id=g.id, date=g.date, home=g.home, away=g.away))
            left[g.home] += 1
            left[g.away] += 1

    ratings = fit_ratings(season_games, team_ids)
    teams = [
        SimTeam(
            team=entry.team,
            conference=conference.short_name or conference.name,
            wins=wins[team_id],
            losses=losses[team_id],
            rating=round(ratings.rating[team_id], 2),
            uncertainty=round(uncertainty(ratings.games[team_id]), 2),
            games_left=left[team_id],
        )
        for team_id, (conference, entry) in entries.items()
    ]
    return SeasonSimInput(
        season=standings.season,
        updated=now,
        home_court=round(ratings.home_court, 2),
        game_sd=GAME_SD,
        teams=teams,
        remaining=remaining,
    )
