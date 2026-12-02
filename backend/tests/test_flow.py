from itertools import pairwise

import httpx

from app.models import GameStatus, GameSummary, GameTeam, TeamRef
from app.providers.espn.boxscore import map_game_detail
from app.providers.espn.flow import Basket, current_run, find_runs, lead_changes, rate_game, scoring_plays
from tests.conftest import load_fixture

TEAMS = {"home": "18", "away": "14"}


def baskets(*scores: tuple[str, int], every: int = 20) -> list[Basket]:
    """Baskets in order, `every` seconds apart, keeping the running score."""
    home = away = 0
    out = []
    for i, (side, points) in enumerate(scores):
        home += points if side == "home" else 0
        away += points if side == "away" else 0
        out.append(Basket(side, points, i * every, 1, "", home, away))  # type: ignore[arg-type]
    return out


def game(
    state: str, home: int, away: int, period: int = 4, clock: str | None = None, quarters: int = 4
) -> GameSummary:
    def side(team_id: str, home_away: str, score: int) -> GameTeam:
        team = TeamRef(id=team_id, abbreviation=team_id, name=team_id, display_name=team_id)
        return GameTeam(team=team, home_away=home_away, score=score, linescores=[0] * quarters)

    return GameSummary(
        id="1",
        status=GameStatus(state=state, period=period, clock=clock),
        home=side("18", "home", home),
        away=side("14", "away", away),
    )


def test_scoring_plays_follow_the_score_to_the_final():
    raw = load_fixture("summary_final")
    found = scoring_plays(raw)
    assert (found[-1].home, found[-1].away) == (105, 108)  # MIA 108 @ NY 105
    assert sum(b.points for b in found if b.side == "away") == 108
    assert all(later.elapsed >= earlier.elapsed for earlier, later in pairwise(found))


def test_a_run_is_a_big_unanswered_stretch():
    # 2 + 3 + 2 + 3 = 10 unanswered points for home, then the away team answers.
    found = find_runs(
        baskets(("away", 2), ("home", 2), ("home", 3), ("home", 2), ("home", 3), ("away", 2)), TEAMS
    )
    assert len(found) == 1
    run = found[0]
    assert (run.team_id, run.points, run.allowed) == ("18", 10, 0)
    assert (run.away_before, run.home_before, run.home_after) == (2, 0, 10)


def test_a_run_can_allow_a_basket_but_not_too_many():
    twelve_two = baskets(("home", 3), ("home", 2), ("away", 2), ("home", 3), ("home", 2), ("home", 2))
    assert [(r.points, r.allowed) for r in find_runs(twelve_two, TEAMS)] == [(12, 2)]
    traded = baskets(
        ("home", 3), ("away", 2), ("home", 3), ("away", 2), ("home", 3), ("away", 2), ("home", 2)
    )
    assert find_runs(traded, TEAMS) == []  # 11-6 is trading baskets, not a run


def test_runs_dont_overlap_and_stay_short():
    found = find_runs(baskets(*[("home", 2)] * 5, *[("away", 3)] * 4, *[("home", 2)] * 4), TEAMS)
    assert [(r.team_id, r.points) for r in found] == [("18", 10), ("14", 12), ("18", 8)]
    slow = baskets(*[("home", 2)] * 5, every=150)  # 10 points over 10 minutes
    assert find_runs(slow, TEAMS) == []


def test_a_live_run_still_going():
    going = current_run(baskets(("away", 3), ("home", 2), ("home", 3), ("home", 2), ("home", 2)), TEAMS)
    assert going is not None and going.ongoing and (going.points, going.allowed) == (9, 0)
    assert current_run(baskets(("home", 2), ("home", 3), ("home", 2), ("away", 3)), TEAMS) is None


def test_lead_changes():
    assert lead_changes(baskets(("home", 2), ("away", 3), ("home", 2), ("home", 2))) == 2


def test_a_close_final_rates_high_with_its_reasons():
    detail = map_game_detail(load_fixture("summary_final"))
    assert detail and detail.rating and detail.rating.final
    assert detail.rating.score is not None and 8.5 <= detail.rating.score <= 10
    assert detail.rating.label == "Instant classic"
    assert "Down to the wire" in detail.rating.tags
    assert detail.runs and len(detail.runs) <= 4


def test_a_flat_game_is_a_blowout_and_comebacks_count():
    plays = [{"id": str(i), "period": {"number": 1 + i // 10}} for i in range(40)]

    def chances(values: list[float]) -> dict:
        return {
            "plays": plays,
            "winprobability": [{"playId": str(i), "homeWinPercentage": c} for i, c in enumerate(values)],
        }

    flat = chances([0.95] * 40)
    blowout = rate_game(flat, game("post", 120, 95), [])
    assert blowout and blowout.score is not None and blowout.score < 1 and blowout.label == "Blowout"

    # The home team was down to 5% in the 4th quarter and won in overtime.
    swing = chances([0.5] * 20 + [0.05] * 10 + [0.9] * 10)
    comeback = rate_game(swing, game("post", 112, 110, period=5, quarters=5), [])
    assert comeback and comeback.tags[:2] == ["Overtime", "Comeback"]
    assert comeback.winner_lowest == 0.05 and comeback.score is not None and comeback.score > blowout.score


def test_a_live_game_says_close_late_and_has_no_score_yet():
    close = rate_game({}, game("in", 101, 99, period=4, clock="3:10"), [])
    assert close and close.close_late and close.score is None and not close.final
    early = rate_game({}, game("in", 30, 28, period=1, clock="2:00"), [])
    assert early and not early.close_late
    assert rate_game({}, game("pre", 0, 0, period=0), []) is None


def test_ratings_for_a_day(client):
    summary = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary"
    scoreboard = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard"
    client.mock.get(scoreboard, params={"dates": "20261127"}).mock(
        return_value=httpx.Response(200, json=load_fixture("scoreboard_final"))
    )
    client.mock.get(summary, params={"event": "401909326"}).mock(
        return_value=httpx.Response(200, json=load_fixture("summary_final"))
    )
    client.mock.get(summary).mock(return_value=httpx.Response(404))  # the other games: no rating
    body = client.get("/api/ratings", params={"date": "20261127"}).json()
    assert [g["gameId"] for g in body["games"]] == ["401909326"]
    assert body["games"][0]["label"] == "Instant classic"
    assert client.get("/api/ratings", params={"date": "20261399"}).status_code == 422
