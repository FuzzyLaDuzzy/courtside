from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.models import SeasonGame, TeamRef
from app.providers.espn.sim import map_season_games
from app.sim.backtest import _Ratings, checkpoint_dates, normal_cdf, outcome, score_games
from app.sim.season import fit_ratings
from tests.conftest import load_fixture

FIXTURES = str(Path(__file__).parent / "fixtures")
START = datetime(2025, 10, 22, 23, tzinfo=UTC)


def game(n: int, home: str, away: str, home_score: int, away_score: int, day: int) -> SeasonGame:
    return SeasonGame(
        id=str(n),
        date=START + timedelta(days=day),
        home=home,
        away=away,
        state="post",
        home_score=home_score,
        away_score=away_score,
    )


def ref(team_id: str) -> TeamRef:
    return TeamRef(id=team_id, abbreviation=team_id, name=team_id, display_name=team_id)


def test_normal_cdf():
    assert normal_cdf(0) == pytest.approx(0.5)
    assert normal_cdf(1.96) == pytest.approx(0.975, abs=1e-3)


def test_warm_started_ratings_match_a_full_fit():
    games = map_season_games(load_fixture("scoreboard_season_2026"), season=2026)
    teams = sorted({g.home for g in games} | {g.away for g in games})
    index = {t: i for i, t in enumerate(teams)}
    model = _Ratings(len(teams), [0.0] * len(teams))
    played = sorted((g for g in games if g.state == "post"), key=lambda g: g.date)
    for i, g in enumerate(played):
        model.add(index[g.home], index[g.away], g.home_score - g.away_score)
        if i % 40 == 39:
            model.refit(12)  # a little at a time, as the replay does
    model.refit(12)
    full = fit_ratings(played, set(teams))
    for team in teams:
        assert model.rating(index[team]) == pytest.approx(full.rating[team], abs=0.1)


def test_predictions_use_only_earlier_games():
    # "A" crushes "B" every day. Day 0 can only use the priors (none here): a home-court lean.
    games = [game(i, "A" if i % 2 else "B", "B" if i % 2 else "A", 130, 90, day=i) for i in range(1, 21)]
    games = [
        g.model_copy(
            update={"home_score": 130 if g.home == "A" else 90, "away_score": 90 if g.home == "A" else 130}
        )
        for g in games
    ]
    result = score_games(games, ["A", "B"], {}, {"A": ref("A"), "B": ref("B")})
    assert result.games == 20
    assert result.accuracy >= 0.9  # wrong only before the model has seen anything
    assert 0 < result.brier < 0.25
    assert result.home_accuracy == pytest.approx(0.5)
    assert result.calibration and sum(b.games for b in result.calibration) == 20
    assert result.upsets and result.upsets[0].favorite.id == "B"  # the first game: home-court favourite lost


def test_outcome_finds_the_champion_and_finalists():
    regular = [game(1, "A", "B", 100, 90, 0), game(2, "B", "A", 100, 90, 1)]
    finals = [game(10 + i, "A", "C", 100, 90, 200 + i) for i in range(16)] + [
        game(40 + i, "C", "D", 100, 90, 150 + i) for i in range(12)
    ]
    result = outcome(regular, finals)
    assert result.champion == "A"
    assert result.finalists == ["A", "C"]
    assert set(result.playoffs) == {"A", "C", "D"}
    assert result.wins == {"A": 1, "B": 1}


def test_checkpoints():
    assert checkpoint_dates(2026) == [
        ("20251201", "Dec 1"),
        ("20260101", "Jan 1"),
        ("20260201", "Feb 1"),
        ("20260301", "Mar 1"),
    ]


def test_postseason_and_season_filters():
    raw = load_fixture("scoreboard_season_2026")
    assert len(map_season_games(raw, (3,), 2026)) == 85
    assert map_season_games(raw, season=2027) == []


def test_backtest_endpoint():
    with TestClient(create_app(Settings(_env_file=None, fixtures_dir=FIXTURES))) as client:
        response = client.get("/api/sim/backtest")
        assert response.status_code == 200
        body = response.json()
    games = body["games"]
    assert body["season"] == "2025-26"
    assert games["games"] == 1230
    assert games["brier"] < games["homeBrier"] < 0.26
    assert 0.6 < games["accuracy"] < 0.8
    assert len(games["byMonth"]) >= 6
    assert [c["label"] for c in body["checkpoints"]] == ["Dec 1", "Jan 1", "Feb 1", "Mar 1"]
    left = [len(c["input"]["remaining"]) for c in body["checkpoints"]]
    assert left == sorted(left, reverse=True) and left[0] > 800
    assert body["outcome"]["champion"] == "18"
    assert len(body["outcome"]["playoffs"]) == 16
