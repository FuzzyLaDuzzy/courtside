from collections import Counter
from datetime import UTC, datetime
from itertools import pairwise
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.models import RosterPlayer, SeasonGame, SimPlayer, Standings
from app.providers.espn.sim import (
    clock_seconds,
    map_player_season_stats,
    map_season_games,
    map_team_season_stats,
    map_win_probability,
    period_start,
)
from app.providers.espn.teams import map_standings
from app.sim.matchup import ROTATION, league_average, rotation
from app.sim.season import PRIOR_GAMES, build_season_input, fit_ratings, uncertainty
from tests.conftest import load_fixture

FIXTURES = str(Path(__file__).parent / "fixtures")
NOW = datetime(2026, 11, 29, tzinfo=UTC)


def game(game_id: str, home: str, away: str, home_score: int | None = None, away_score: int | None = None):
    state = "post" if home_score is not None else "pre"
    return SeasonGame(
        id=game_id, home=home, away=away, state=state, home_score=home_score, away_score=away_score
    )


# ------------------------------------------------------------------ schedule


def test_season_games_from_scoreboards():
    games = map_season_games(load_fixture("scoreboard_season"))
    assert len(games) > 1200
    states = Counter(g.state for g in games)
    assert states["post"] > 250 and states["pre"] > 900
    final = next(g for g in games if g.state == "post")
    assert final.home_score is not None and final.away_score is not None
    assert all(g.home_score is None for g in games if g.state == "pre")


def test_cup_final_and_other_season_types_are_skipped():
    def event(event_id: str, note: str, season_type: int = 2):
        return {
            "id": event_id,
            "date": "2026-12-16T01:30Z",
            "season": {"type": season_type},
            "status": {"type": {"state": "pre", "name": "STATUS_SCHEDULED"}},
            "competitions": [
                {
                    "notes": [{"headline": note}] if note else [],
                    "competitors": [
                        {"homeAway": "home", "team": {"id": "1"}},
                        {"homeAway": "away", "team": {"id": "2"}},
                    ],
                }
            ],
        }

    raw = {
        "events": [
            event("1", "NBA Cup - Championship"),
            event("2", "NBA Cup - Semifinals"),
            event("3", ""),
            event("4", "", season_type=1),
        ]
    }
    assert [g.id for g in map_season_games(raw)] == ["2", "3"]


# ------------------------------------------------------------------- ratings


def test_ratings_reward_margin_and_adjust_for_opponents():
    teams = {"A", "B", "C"}
    games = [
        game("1", "A", "B", 110, 100),
        game("2", "B", "A", 100, 104),
        game("3", "B", "C", 108, 100),
        game("4", "C", "B", 102, 100),
        game("5", "A", "C", 120, 100),
        game("6", "C", "A", 101, 105),
    ]
    fitted = fit_ratings(games, teams)
    assert fitted.rating["A"] > fitted.rating["B"] > fitted.rating["C"]
    assert abs(sum(fitted.rating.values())) < 1e-6  # centred on the average team
    assert fitted.games == Counter({"A": 4, "B": 4, "C": 4})
    # Four games each: the raw margins are pulled most of the way to average.
    raw = fit_ratings(games, teams).rating["A"] * (4 + PRIOR_GAMES) / 4
    assert raw > fitted.rating["A"]


def test_ratings_without_results_are_even():
    fitted = fit_ratings([game("1", "A", "B")], {"A", "B"})
    assert fitted.rating == {"A": 0.0, "B": 0.0}
    assert uncertainty(0) > uncertainty(40) > uncertainty(82) > 1.0


def test_season_input_from_fixtures():
    season, conferences = map_standings(load_fixture("standings"))
    standings = Standings(season=season, conferences=conferences)
    games = map_season_games(load_fixture("scoreboard_season"))
    sim = build_season_input(standings, games, NOW)

    assert len(sim.teams) == 30
    assert Counter(t.conference for t in sim.teams) == Counter({"East": 15, "West": 15})
    assert sum(t.wins for t in sim.teams) == sum(t.losses for t in sim.teams)
    assert sum(t.games_left for t in sim.teams) == 2 * len(sim.remaining)
    # Every remaining game is between two real teams (NBA Cup "TBD" placeholders are dropped).
    ids = {t.team.id for t in sim.teams}
    assert all(g.home in ids and g.away in ids for g in sim.remaining)
    for team in sim.teams:
        # Every team plays 82: games not on the schedule yet are counted as unscheduled.
        assert team.wins + team.losses + team.games_left + team.unscheduled == 82
    assert any(team.unscheduled for team in sim.teams)  # the fixture is from before the NBA Cup knockouts
    assert 0 < sim.home_court < 5
    assert max(t.rating for t in sim.teams) > 3 > -3 > min(t.rating for t in sim.teams)


# ------------------------------------------------------------- season stats


def test_team_season_stats_split_own_and_opponent():
    stats = map_team_season_stats(load_fixture("team_stats"))
    assert len(stats) == 30
    own, opponent = stats["18"]
    assert own.games == opponent.games == 19
    assert own.points == pytest.approx(109.37, abs=0.01)
    assert opponent.points == pytest.approx(103.4, abs=0.1)
    assert own.fga > own.tpa > own.tpm > 0
    assert opponent.tov > 0 and own.oreb > 0 and own.dreb > 0

    league = league_average(stats)
    assert 100 < league.points < 125


def test_player_season_stats_and_rotation():
    players = map_player_season_stats(load_fixture("player_stats"))
    knicks = players["18"]
    assert knicks[0].minutes >= knicks[-1].minutes
    brunson = next(p for p in knicks if p.name == "Jalen Brunson")
    assert brunson.points > 20 and brunson.games > 10
    assert brunson.headshot and "combiner" in brunson.headshot

    roster = [RosterPlayer(id=brunson.id, name=brunson.name, injury="Day-To-Day")]
    bench = [SimPlayer(id=str(i), name=f"P{i}", short_name=f"P{i}", games=1, minutes=1.0) for i in range(20)]
    unused = SimPlayer(id="x", name="Unused", short_name="U", games=0, minutes=0)
    picked = rotation([*knicks, *bench, unused], roster)
    assert len(picked) == ROTATION
    assert picked[0].id == brunson.id and picked[0].injury == "Day-To-Day"
    assert unused not in picked


# ----------------------------------------------------------- win probability


@pytest.mark.parametrize(("period", "start"), [(1, 0), (2, 720), (4, 2160), (5, 2880), (6, 3180)])
def test_period_start(period, start):
    assert period_start(period) == start


def test_clock_seconds():
    assert clock_seconds("11:44") == 704
    assert clock_seconds("45.2") == pytest.approx(45.2)
    assert clock_seconds("") is None
    assert clock_seconds("oops") is None


def test_win_probability_from_play_by_play():
    final = map_win_probability(load_fixture("summary_final"))
    assert final is not None
    points = final.points
    assert points[0].elapsed == 0 and points[-1].elapsed == 2880
    assert all(a.elapsed <= b.elapsed for a, b in pairwise(points))
    assert points[-1].home == 0.0  # the Knicks lost
    assert (points[-1].away_score, points[-1].home_score) == (108, 105)
    assert len(points) <= 400

    live = map_win_probability(load_fixture("summary_live"))
    assert live is not None and live.points[-1].period == 1

    pre = map_win_probability(load_fixture("summary_pre"))
    assert pre is not None and pre.points == [] and pre.pregame_home == pytest.approx(0.546)


# ----------------------------------------------------------------------- API


@pytest.fixture
def api():
    with TestClient(create_app(Settings(_env_file=None, fixtures_dir=FIXTURES))) as client:
        yield client


def test_season_sim_endpoint(api):
    response = api.get("/api/sim/season")
    assert response.status_code == 200
    body = response.json()
    assert {"season", "updated", "homeCourt", "gameSd", "teams", "remaining"} <= set(body)
    team = body["teams"][0]
    assert {"team", "conference", "wins", "losses", "rating", "uncertainty", "gamesLeft"} <= set(team)
    assert response.headers["cache-control"] == "public, max-age=3600"
    assert api.get("/api/sim/season").headers["x-cache"] == "HIT"


def test_matchup_endpoint(api):
    body = api.get("/api/sim/matchup", params={"away": "14", "home": "18"}).json()
    assert body["away"]["team"]["abbreviation"] == "MIA"
    assert body["home"]["record"] == "12-7"
    assert body["home"]["players"][0]["name"] == "Jalen Brunson"
    assert body["league"]["points"] > 100 and body["homeCourt"] > 0


@pytest.mark.parametrize(
    ("params", "status"),
    [
        ({"away": "18", "home": "18"}, 422),
        ({"away": "18x", "home": "14"}, 422),
        ({"away": "18"}, 422),
        ({"away": "99", "home": "18"}, 404),
    ],
)
def test_matchup_errors(api, params, status):
    assert api.get("/api/sim/matchup", params=params).status_code == status


def test_game_detail_includes_win_probability(api):
    body = api.get("/api/games/401909326").json()
    assert len(body["winProbability"]["points"]) > 100


def test_priors_carry_over_part_of_last_season():
    from app.sim.season import CARRYOVER, priors_from

    priors = priors_from({"A": 10.0, "B": -10.0, "C": 0.0})
    assert priors == pytest.approx({"A": 10 * CARRYOVER, "B": -10 * CARRYOVER, "C": 0.0})
    assert sum(priors_from({"A": 5.0, "B": 3.0}).values()) == pytest.approx(0)  # centred
    # Before any games, ratings are the priors; games then pull them toward this season.
    assert fit_ratings([game("1", "A", "B")], {"A", "B"}, {"A": 4.0, "B": -4.0}).rating == {
        "A": 4.0,
        "B": -4.0,
    }
    games = [game(str(i), "B", "A", 120, 100) for i in range(30)]
    later = fit_ratings(games, {"A", "B"}, {"A": 4.0, "B": -4.0}).rating
    assert later["B"] > later["A"]  # 30 blowouts outweigh last season


def test_last_season_margins_feed_the_ratings(api):
    margins = api.app.state.service
    # The fixture's last season: Detroit had the best margin in the East.
    import asyncio

    result = asyncio.run(margins.last_season_margins())
    assert len(result.value) == 30
    best = max(result.value, key=result.value.get)
    assert result.value[best] > 5


def test_tiebreaker_inputs(api):
    body = api.get("/api/sim/season").json()
    teams = body["teams"]
    h2h = body["headToHead"]
    assert len(h2h) == 30 and all(len(row) == 30 for row in h2h)
    # Every win in the matrix is a win on a team's record, and nobody beats itself.
    assert [sum(row) for row in h2h] == [t["wins"] for t in teams]
    assert all(h2h[i][i] == 0 for i in range(30))
    assert {t["division"] for t in teams} == {
        "Atlantic",
        "Central",
        "Southeast",
        "Northwest",
        "Pacific",
        "Southwest",
    }
    assert sum(t["pointDiff"] for t in teams) == 0
