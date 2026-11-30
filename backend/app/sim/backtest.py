"""Replay a finished season through the model, using only what was known on each day.

Two checks:

* Every game, predicted the day before it was played: ratings are refitted after each game
  day (starting from the previous day's ratings, so it stays fast), and each prediction uses
  the same formula as the live app. Scored with accuracy, the Brier score (mean squared error
  of the probabilities; a coin flip scores 0.25) and calibration (do 70% favourites win
  about 70% of the time?), against two simple rules: "the home team wins" and "the team with
  the better record wins".
* The season-simulation inputs as they stood on a few dates (Dec 1, Jan 1, ...). The browser
  runs the same Monte Carlo on them and compares the odds with what actually happened.
"""

from __future__ import annotations

import math
from collections import Counter
from collections.abc import Iterable
from datetime import UTC, datetime
from itertools import groupby

from app.models import (
    Backtest,
    CalibrationBin,
    Checkpoint,
    GameBacktest,
    MonthScore,
    SeasonGame,
    SeasonOutcome,
    Standings,
    TeamRef,
    Upset,
)
from app.sim.season import (
    DEFAULT_HOME_COURT,
    GAME_SD,
    HOME_COURT_PRIOR,
    PRIOR_GAMES,
    build_season_input,
    priors_from,
    uncertainty,
)
from app.timeutil import league_today

# (month, day) of each checkpoint; months before July belong to the year the season ends.
CHECKPOINTS = ((12, 1), (1, 1), (2, 1), (3, 1))
CALIBRATION_BINS = 10  # favourites' chances from 50% to 100%, in 5-point bins
HOME_PRIOR_GAMES = 50  # the home-team baseline starts from a 55% home win rate
UPSETS = 5


def normal_cdf(z: float) -> float:
    return 0.5 * (1 + math.erf(z / math.sqrt(2)))


def _day(game: SeasonGame) -> str:
    return league_today(game.date) if game.date else ""


def _final(game: SeasonGame) -> bool:
    return game.state == "post" and game.home_score is not None and game.away_score is not None


class _Ratings:
    """Simple-rating-system fit over a growing list of games, warm-started day to day."""

    def __init__(self, n: int, priors: list[float]) -> None:
        self.n = n
        self.priors = priors
        self.raw = [0.0] * n
        self.count = [0] * n
        self.games: list[tuple[int, int, int]] = []  # home, away, home margin
        self.home_court = DEFAULT_HOME_COURT

    def add(self, home: int, away: int, margin: int) -> None:
        self.games.append((home, away, margin))
        self.count[home] += 1
        self.count[away] += 1

    def refit(self, iterations: int) -> None:
        if not self.games:
            return
        rating, count, n = self.raw, self.count, self.n
        for _ in range(iterations):
            residual = sum(m - (rating[h] - rating[a]) for h, a, m in self.games)
            hca = (residual + DEFAULT_HOME_COURT * HOME_COURT_PRIOR) / (len(self.games) + HOME_COURT_PRIOR)
            totals = [0.0] * n
            for h, a, m in self.games:
                adjusted = m - hca
                totals[h] += adjusted + rating[a]
                totals[a] += -adjusted + rating[h]
            updated = [totals[i] / count[i] if count[i] else 0.0 for i in range(n)]
            rated = [i for i in range(n) if count[i]]
            center = sum(updated[i] for i in rated) / len(rated)
            rating = [updated[i] - center if count[i] else 0.0 for i in range(n)]
            self.home_court = hca
        self.raw = rating

    def rating(self, i: int) -> float:
        c = self.count[i]
        return (self.raw[i] * c + self.priors[i] * PRIOR_GAMES) / (c + PRIOR_GAMES)

    def home_chance(self, home: int, away: int) -> float:
        spread = math.sqrt(
            GAME_SD**2 + uncertainty(self.count[home]) ** 2 + uncertainty(self.count[away]) ** 2
        )
        return normal_cdf((self.rating(home) - self.rating(away) + self.home_court) / spread)


def score_games(
    games: Iterable[SeasonGame], team_ids: list[str], priors: dict[str, float], refs: dict[str, TeamRef]
) -> GameBacktest:
    index = {t: i for i, t in enumerate(team_ids)}
    played = sorted(
        (g for g in games if _final(g) and g.home in index and g.away in index),
        key=lambda g: (g.date is None, g.date, g.id),
    )
    model = _Ratings(len(team_ids), [priors.get(t, 0.0) for t in team_ids])
    record_w = [0] * len(team_ids)
    record_l = [0] * len(team_ids)
    home_wins = 0

    rows: list[
        tuple[SeasonGame, str, float, bool, float, bool]
    ] = []  # game, day, p, home won, p(home rule), record pick right
    first = True
    for day, day_games in groupby(played, key=_day):
        model.refit(100 if first else 12)
        first = False
        today = list(day_games)
        games_so_far = len(model.games)
        p_home_rule = (home_wins + 0.55 * HOME_PRIOR_GAMES) / (games_so_far + HOME_PRIOR_GAMES)
        for g in today:
            h, a = index[g.home], index[g.away]
            home_won = g.home_score > g.away_score  # type: ignore[operator]
            pct = lambda t: record_w[t] / (record_w[t] + record_l[t]) if record_w[t] + record_l[t] else 0.5  # noqa: E731
            record_pick_home = pct(h) >= pct(a)
            rows.append(
                (g, day, model.home_chance(h, a), home_won, p_home_rule, record_pick_home == home_won)
            )
        for g in today:
            h, a = index[g.home], index[g.away]
            model.add(h, a, g.home_score - g.away_score)  # type: ignore[operator]
            winner, loser = (h, a) if g.home_score > g.away_score else (a, h)  # type: ignore[operator]
            record_w[winner] += 1
            record_l[loser] += 1
            home_wins += g.home_score > g.away_score  # type: ignore[operator]

    n = len(rows)
    if not n:
        return GameBacktest(
            games=0, accuracy=0, brier=0, log_loss=0, home_accuracy=0, home_brier=0, record_accuracy=0
        )

    def favourite_right(p: float, home_won: bool) -> bool:
        return (p >= 0.5) == home_won

    brier = sum((p - y) ** 2 for _, _, p, y, _, _ in rows) / n
    log_loss = -sum(math.log(max(1e-12, p if y else 1 - p)) for _, _, p, y, _, _ in rows) / n
    accuracy = sum(favourite_right(p, y) for _, _, p, y, _, _ in rows) / n

    bins: list[list[tuple[float, bool]]] = [[] for _ in range(CALIBRATION_BINS)]
    for _, _, p, y, _, _ in rows:
        chance = max(p, 1 - p)
        bins[min(CALIBRATION_BINS - 1, int((chance - 0.5) / 0.5 * CALIBRATION_BINS))].append(
            (chance, favourite_right(p, y))
        )
    calibration = [
        CalibrationBin(
            low=round(0.5 + i * 0.5 / CALIBRATION_BINS, 3),
            high=round(0.5 + (i + 1) * 0.5 / CALIBRATION_BINS, 3),
            predicted=sum(c for c, _ in b) / len(b),
            actual=sum(r for _, r in b) / len(b),
            games=len(b),
        )
        for i, b in enumerate(bins)
        if b
    ]

    by_month = []
    for month, chunk in groupby(rows, key=lambda r: f"{r[1][:4]}-{r[1][4:6]}"):
        items = list(chunk)
        by_month.append(
            MonthScore(
                month=month,
                games=len(items),
                accuracy=sum(favourite_right(p, y) for _, _, p, y, _, _ in items) / len(items),
                brier=sum((p - y) ** 2 for _, _, p, y, _, _ in items) / len(items),
            )
        )

    wrong = sorted((r for r in rows if not favourite_right(r[2], r[3])), key=lambda r: -max(r[2], 1 - r[2]))
    upsets = []
    for g, _, p, _, _, _ in wrong[:UPSETS]:
        home_fav = p >= 0.5
        fav, dog = (g.home, g.away) if home_fav else (g.away, g.home)
        fav_score, dog_score = (g.home_score, g.away_score) if home_fav else (g.away_score, g.home_score)
        if fav in refs and dog in refs:
            upsets.append(
                Upset(
                    game_id=g.id,
                    date=g.date,
                    favorite=refs[fav],
                    underdog=refs[dog],
                    chance=max(p, 1 - p),
                    favorite_score=fav_score or 0,
                    underdog_score=dog_score or 0,
                )
            )

    return GameBacktest(
        games=n,
        accuracy=accuracy,
        brier=brier,
        log_loss=log_loss,
        home_accuracy=sum(y for _, _, _, y, _, _ in rows) / n,
        home_brier=sum((q - y) ** 2 for _, _, _, y, q, _ in rows) / n,
        record_accuracy=sum(r for _, _, _, _, _, r in rows) / n,
        calibration=calibration,
        by_month=by_month,
        upsets=upsets,
    )


def outcome(regular: Iterable[SeasonGame], postseason: Iterable[SeasonGame]) -> SeasonOutcome:
    wins: Counter[str] = Counter()
    losses: Counter[str] = Counter()
    for g in regular:
        if _final(g):
            winner, loser = (g.home, g.away) if g.home_score > g.away_score else (g.away, g.home)  # type: ignore[operator]
            wins[winner] += 1
            losses[loser] += 1
    playoff_wins: Counter[str] = Counter()
    teams: set[str] = set()
    for g in postseason:
        teams.update((g.home, g.away))
        if _final(g):
            playoff_wins[g.home if g.home_score > g.away_score else g.away] += 1  # type: ignore[operator]
    # 16 wins takes the title; a Finals team has won at least 12, a conference finalist at most 11.
    champion = next((t for t, w in playoff_wins.items() if w >= 16), None)
    finalists = sorted(t for t, w in playoff_wins.items() if w >= 12)
    return SeasonOutcome(
        wins=dict(wins), losses=dict(losses), playoffs=sorted(teams), finalists=finalists, champion=champion
    )


def checkpoint_dates(season: int) -> list[tuple[str, str]]:
    """(YYYYMMDD, label) for each checkpoint of the season that ends in ``season``."""
    names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    result = []
    for month, day in CHECKPOINTS:
        year = season if month < 7 else season - 1
        result.append((f"{year}{month:02d}{day:02d}", f"{names[month - 1]} {day}"))
    return result


def build_backtest(
    season: int,
    regular: list[SeasonGame],
    postseason: list[SeasonGame],
    standings: Standings,
    last_season: dict[str, float],
    divisions: dict[str, str],
    now: datetime,
) -> Backtest:
    refs = {e.team.id: e.team for c in standings.conferences for e in c.entries}
    team_ids = sorted(refs)
    games = score_games(regular, team_ids, priors_from(last_season), refs)

    checkpoints = []
    for day, label in checkpoint_dates(season):
        as_of = [
            g
            if _final(g) and _day(g) < day
            else g.model_copy(update={"state": "pre", "home_score": None, "away_score": None})
            for g in regular
        ]
        moment = datetime(int(day[:4]), int(day[4:6]), int(day[6:]), 12, tzinfo=UTC)
        checkpoints.append(
            Checkpoint(
                date=f"{day[:4]}-{day[4:6]}-{day[6:]}",
                label=label,
                input=build_season_input(standings, as_of, moment, last_season, divisions),
            )
        )
    return Backtest(
        season=f"{season - 1}-{season % 100:02d}",
        generated=now,
        games=games,
        checkpoints=checkpoints,
        outcome=outcome(regular, postseason),
    )
