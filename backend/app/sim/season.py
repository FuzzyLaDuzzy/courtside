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
# Share of last season's per-game margin a team starts this season with (rosters
# change, and good and bad teams both drift toward average year to year).
CARRYOVER = 0.6
HOME_COURT_PRIOR = 100  # games' worth of weight on the default home-court edge
REMAINING_STATES = {"pre", "in", "postponed"}
GAMES_PER_SEASON = 82


@dataclass(frozen=True)
class Ratings:
    rating: dict[str, float]
    games: Counter[str]
    home_court: float


def fit_ratings(
    games: Iterable[SeasonGame],
    team_ids: set[str],
    priors: dict[str, float] | None = None,
    iterations: int = 100,
) -> Ratings:
    """``priors``: where each team starts before any games (points per game, centred on 0)."""
    played = [
        g
        for g in games
        if g.state == "post"
        and g.home_score is not None
        and g.away_score is not None
        and g.home in team_ids
        and g.away in team_ids
    ]
    prior = dict.fromkeys(team_ids, 0.0) | {t: v for t, v in (priors or {}).items() if t in team_ids}
    count: Counter[str] = Counter()
    for g in played:
        count[g.home] += 1
        count[g.away] += 1
    rating = dict.fromkeys(team_ids, 0.0)
    home_court = DEFAULT_HOME_COURT
    if not played:
        return Ratings(prior, count, home_court)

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

    shrunk = {t: (rating[t] * count[t] + prior[t] * PRIOR_GAMES) / (count[t] + PRIOR_GAMES) for t in team_ids}
    return Ratings(shrunk, count, home_court)


def uncertainty(games_played: int) -> float:
    """Standard deviation of a team's true rating, given how many games we've seen."""
    return math.sqrt(GAME_SD**2 / (games_played + PRIOR_GAMES) + DRIFT**2)


def point_margins(standings: Standings) -> dict[str, float]:
    """Each team's average point margin in a season's standings (team id -> points per game)."""
    margins: dict[str, float] = {}
    for conference in standings.conferences:
        for entry in conference.entries:
            margin = entry.differential
            if margin is None and entry.points_for is not None and entry.points_against is not None:
                margin = entry.points_for - entry.points_against
            if margin is not None:
                margins[entry.team.id] = margin
    return margins


def priors_from(last_season: dict[str, float]) -> dict[str, float]:
    """Last season's per-game margins, carried over and centred on an average team."""
    if not last_season:
        return {}
    mean = sum(last_season.values()) / len(last_season)
    return {team: CARRYOVER * (margin - mean) for team, margin in last_season.items()}


def build_season_input(
    standings: Standings,
    games: Iterable[SeasonGame],
    now: datetime,
    last_season: dict[str, float] | None = None,
    divisions: dict[str, str] | None = None,
) -> SeasonSimInput:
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
    point_diff: Counter[str] = Counter()
    beat: Counter[tuple[str, str]] = Counter()
    remaining: list[SimGame] = []
    for g in season_games:
        if g.state == "post" and g.home_score is not None and g.away_score is not None:
            winner, loser = (g.home, g.away) if g.home_score > g.away_score else (g.away, g.home)
            wins[winner] += 1
            losses[loser] += 1
            beat[winner, loser] += 1
            point_diff[g.home] += g.home_score - g.away_score
            point_diff[g.away] += g.away_score - g.home_score
        elif g.state in REMAINING_STATES:
            remaining.append(SimGame(id=g.id, date=g.date, home=g.home, away=g.away))
            left[g.home] += 1
            left[g.away] += 1

    ratings = fit_ratings(season_games, team_ids, priors_from(last_season or {}))
    teams = [
        SimTeam(
            team=entry.team,
            conference=conference.short_name or conference.name,
            wins=wins[team_id],
            losses=losses[team_id],
            rating=round(ratings.rating[team_id], 2),
            uncertainty=round(uncertainty(ratings.games[team_id]), 2),
            games_left=left[team_id],
            division=(divisions or {}).get(team_id),
            point_diff=point_diff[team_id],
            unscheduled=max(0, GAMES_PER_SEASON - wins[team_id] - losses[team_id] - left[team_id]),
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
        head_to_head=[[beat[a.team.id, b.team.id] for b in teams] for a in teams],
    )
