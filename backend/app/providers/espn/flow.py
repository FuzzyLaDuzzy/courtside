"""Game flow from the play-by-play: scoring runs, and how exciting a game was."""

from __future__ import annotations

from dataclasses import dataclass
from itertools import pairwise
from typing import Any, Literal

from app.models import GameRating, GameSummary, Run
from app.parse import as_dict, dicts, dig, to_float, to_int, to_str
from app.providers.espn.sim import OVERTIME_PERIOD, REGULATION_PERIOD, clock_seconds, period_start

# A run: one team outscores the other by at least 8 while the other scores at most a third as
# much (10-0, 12-2, 14-4, 16-5), within 6 minutes of game time.
RUN_MARGIN = 8
RUN_ALLOWED_SHARE = 1 / 3
RUN_LONGEST = 6 * 60
MAX_RUNS = 4

# Rating: how far the win probability swung, play by play, with the 4th quarter and overtime
# counting double. Over 98 games of 2026-27 that ran from 1.4 to 24.6 (median 10.5); times 0.36,
# plus the bonuses below, about 7% of games rate 8.5+ and 15% more 7+.
SWING_WEIGHT = 0.36
LATE_PERIOD = 4
OVERTIME_BONUS = 0.8
COMEBACK_AT = 0.15  # the winner's chances dropped this low: +0.5, up to +2.5 from 0%
CLOSE_FINISH_BONUS = 0.4  # decided by 3 or less
LABELS = ((8.5, "Instant classic"), (7.0, "Thriller"), (5.0, "Good game"), (3.0, "Comfortable"))

Side = Literal["home", "away"]


@dataclass(frozen=True)
class Basket:
    """A change in the score: who scored, how many, when, and the score after it."""

    side: Side
    points: int
    elapsed: int
    period: int
    clock: str
    home: int
    away: int


def scoring_plays(raw: Any) -> list[Basket]:
    """Every change in the score, in game order (a field goal and its and-one are separate)."""
    baskets: list[Basket] = []
    home = away = 0
    for play in dicts(as_dict(raw).get("plays")):
        new_home, new_away = to_int(play.get("homeScore")), to_int(play.get("awayScore"))
        if new_home is None or new_away is None:
            continue
        period = to_int(dig(play, "period", "number"), 0) or 0
        clock = to_str(dig(play, "clock", "displayValue")) or ""
        remaining = clock_seconds(clock)
        if period >= 1 and remaining is not None:
            length = REGULATION_PERIOD if period <= 4 else OVERTIME_PERIOD
            elapsed = round(period_start(period) + max(0.0, length - remaining))
            for side, before, after in (("home", home, new_home), ("away", away, new_away)):
                if after > before:
                    baskets.append(Basket(side, after - before, elapsed, period, clock, new_home, new_away))
        home, away = new_home, new_away  # corrections can lower a score: follow them
    return baskets


@dataclass(frozen=True)
class _Stretch:
    side: Side
    first: int  # index of its first basket
    last: int
    points: int
    allowed: int


def _stretches(baskets: list[Basket]) -> list[_Stretch]:
    """Every stretch of baskets that counts as a run: it starts and ends with the running team scoring."""
    found: list[_Stretch] = []
    for first, start in enumerate(baskets):
        points = allowed = 0
        for last in range(first, len(baskets)):
            basket = baskets[last]
            if basket.elapsed - start.elapsed > RUN_LONGEST:
                break
            if basket.side == start.side:
                points += basket.points
                if points - allowed >= RUN_MARGIN and allowed <= points * RUN_ALLOWED_SHARE:
                    found.append(_Stretch(start.side, first, last, points, allowed))
            else:
                allowed += basket.points
    return found


def _run(stretch: _Stretch, baskets: list[Basket], team_ids: dict[Side, str], ongoing: bool = False) -> Run:
    start, end = baskets[stretch.first], baskets[stretch.last]
    before_home = start.home - (start.points if start.side == "home" else 0)
    before_away = start.away - (start.points if start.side == "away" else 0)
    return Run(
        team_id=team_ids[stretch.side],
        points=stretch.points,
        allowed=stretch.allowed,
        start_elapsed=start.elapsed,
        end_elapsed=end.elapsed,
        start_period=start.period,
        start_clock=start.clock,
        end_period=end.period,
        end_clock=end.clock,
        home_before=before_home,
        away_before=before_away,
        home_after=end.home,
        away_after=end.away,
        ongoing=ongoing,
    )


def find_runs(baskets: list[Basket], team_ids: dict[Side, str]) -> list[Run]:
    """The biggest runs of a game that don't overlap, in game order."""
    ranked = sorted(
        _stretches(baskets),
        key=lambda s: (-(s.points - s.allowed), -s.points, s.last - s.first),
    )
    chosen: list[_Stretch] = []
    for stretch in ranked:
        if all(stretch.last < other.first or stretch.first > other.last for other in chosen):
            chosen.append(stretch)
            if len(chosen) == MAX_RUNS:
                break
    return [_run(s, baskets, team_ids) for s in sorted(chosen, key=lambda s: s.first)]


def current_run(baskets: list[Basket], team_ids: dict[Side, str]) -> Run | None:
    """A run still going: the biggest one that ends with the latest basket."""
    if not baskets:
        return None
    latest = len(baskets) - 1
    going = [s for s in _stretches(baskets) if s.last == latest]
    if not going:
        return None
    best = max(going, key=lambda s: (s.points - s.allowed, s.points))
    return _run(best, baskets, team_ids, ongoing=True)


def _home_chances(data: dict[str, Any]) -> list[tuple[int, float]]:
    """(period, the home team's chance of winning) after each play, in game order."""
    plays = {to_str(p.get("id")): p for p in dicts(data.get("plays"))}
    order = {play_id: i for i, play_id in enumerate(plays)}
    entries = sorted(
        dicts(data.get("winprobability")),
        key=lambda e: order.get(to_str(e.get("playId")), len(order)),
    )
    chances: list[tuple[int, float]] = []
    for entry in entries:
        chance = to_float(entry.get("homeWinPercentage"))
        if chance is not None:
            period = to_int(dig(plays.get(to_str(entry.get("playId"))) or {}, "period", "number"), 0) or 0
            chances.append((period, chance))
    return chances


def lead_changes(baskets: list[Basket]) -> int:
    changes = 0
    leader = 0
    for basket in baskets:
        now = (basket.home > basket.away) - (basket.home < basket.away)
        if now and leader and now != leader:
            changes += 1
        if now:
            leader = now
    return changes


def rate_game(raw: Any, game: GameSummary, baskets: list[Basket]) -> GameRating | None:
    """How exciting a game was (0-10, once it's over), with what made it so; for a live game,
    whether it's close late and any run still going."""
    state = game.status.state
    if state not in ("in", "post"):
        return None
    team_ids: dict[Side, str] = {"home": game.home.team.id, "away": game.away.team.id}
    home_score, away_score = game.home.score or 0, game.away.score or 0
    margin = abs(home_score - away_score)
    periods = max(game.status.period, len(game.home.linescores))
    rating = GameRating(game_id=game.id, final=state == "post", lead_changes=lead_changes(baskets))

    if state == "in":
        period = game.status.period  # the quarter being played (line scores can come pre-filled)
        remaining = clock_seconds(game.status.clock)
        late = period > 4 or (period == 4 and remaining is not None and remaining <= 300)
        rating.close_late = late and margin <= 5
        rating.current_run = current_run(baskets, team_ids)
        return rating

    chances = _home_chances(as_dict(raw))
    if len(chances) < 2 or home_score == away_score:
        return rating
    swing = sum(
        abs(after - before) * (2 if period >= LATE_PERIOD else 1)
        for (_, before), (period, after) in pairwise(chances)
    )
    home_won = home_score > away_score
    winner_lowest = min(c if home_won else 1 - c for _, c in chances)
    tags: list[str] = []
    score = swing * SWING_WEIGHT
    if periods > 4:
        score += OVERTIME_BONUS
        tags.append("Overtime" if periods == 5 else f"{periods - 4} overtimes")
    if winner_lowest <= COMEBACK_AT:
        score += 0.5 + 2.0 * (COMEBACK_AT - winner_lowest) / COMEBACK_AT
        tags.append("Comeback")
    if margin <= 3:
        score += CLOSE_FINISH_BONUS
        tags.append("Down to the wire")
    if rating.lead_changes >= 10:
        tags.append(f"{rating.lead_changes} lead changes")
    rating.score = round(min(10.0, score), 1)
    rating.winner_lowest = round(winner_lowest, 3)
    rating.tags = tags
    rating.label = _label(rating.score, margin)
    return rating


def _label(score: float, margin: int) -> str:
    if score >= 5.0 or margin > 5:
        found = next((label for floor, label in LABELS if score >= floor), None)
        if found:
            return found
        return "Blowout" if margin >= 15 else "Never in doubt"
    return "Close at the end"  # little drama along the way, but it finished close


def map_flow(raw: Any, game: GameSummary) -> tuple[GameRating | None, list[Run]]:
    baskets = scoring_plays(raw)
    team_ids: dict[Side, str] = {"home": game.home.team.id, "away": game.away.team.id}
    runs = find_runs(baskets, team_ids) if game.status.state in ("in", "post") else []
    if runs and game.status.state == "in":
        latest = current_run(baskets, team_ids)
        if latest and runs[-1].end_elapsed == latest.end_elapsed and runs[-1].team_id == latest.team_id:
            runs[-1].ongoing = True
    return rate_game(raw, game, baskets), runs
