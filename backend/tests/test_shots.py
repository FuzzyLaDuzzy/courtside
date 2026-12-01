import json
import math
from pathlib import Path

import httpx

from app.providers.espn.boxscore import map_game_detail
from app.providers.espn.shots import map_shots
from tests.conftest import load_fixture

FIXTURES = Path(__file__).parent / "fixtures"
BASKET = (25.0, 5.25)


def _summary(name: str) -> dict:
    return json.loads((FIXTURES / f"{name}.json").read_text(encoding="utf-8"))


def _distance(shot) -> float:
    return math.hypot(shot.x - BASKET[0], shot.y - BASKET[1])


def test_every_field_goal_attempt_is_charted():
    detail = map_game_detail(_summary("summary_final"))
    assert detail is not None
    for box in detail.teams:
        mine = [s for s in detail.shots if s.team_id == box.team_id]
        assert (sum(s.made for s in mine), len(mine)) == (box.totals.fgm, box.totals.fga)


def test_shots_sit_on_the_court_where_the_lines_say():
    shots = map_shots(_summary("summary_final"))
    assert all(0 <= s.x <= 50 and s.y >= 0 for s in shots)
    # The three-point line is 22 ft from the basket in the corners and 23.75 ft elsewhere.
    assert min(_distance(s) for s in shots if s.points == 3) >= 21.5
    assert max(_distance(s) for s in shots if s.points == 2 and s.y > 14) <= 24.5
    # Layups and dunks are at the rim.
    assert any(_distance(s) < 3 for s in shots if s.made)


def test_shooters_are_named_even_when_the_box_score_lacks_them():
    raw = _summary("summary_final")
    shots = map_shots(raw)
    assert all(s.player for s in shots)
    box = raw["boxscore"]["players"]
    in_box = {a["athlete"]["id"] for team in box for group in team["statistics"] for a in group["athletes"]}
    missing = [s for s in shots if s.player_id not in in_box]
    assert any(s.description.startswith(s.player) for s in missing)
    blocked = next(s for s in missing if " blocks " in (s.description or ""))
    assert f"blocks {blocked.player} 's" in blocked.description  # the shooter, not the blocker
    assert next(s for s in shots if s.player_id in in_box).player == "K. Towns"  # the box score's short name


def test_free_throws_and_missing_spots_are_left_out():
    play = {
        "shootingPlay": True,
        "pointsAttempted": 2,
        "team": {"id": "18"},
        "period": {"number": 1},
        "clock": {"displayValue": "5:00"},
        "text": "Jalen Brunson makes 12-foot jumper",
        "scoringPlay": True,
        "id": "1",
    }
    raw = {
        "plays": [
            {**play, "coordinate": {"x": 25, "y": 8}},
            {**play, "pointsAttempted": 1, "coordinate": {"x": -214748340, "y": -214748365}},  # free throw
            {**play, "coordinate": {"x": -214748340, "y": -214748365}},  # no spot recorded
            {**play, "shootingPlay": False, "coordinate": {"x": 25, "y": 8}},  # not a shot
        ]
    }
    shots = map_shots(raw)
    assert len(shots) == 1
    assert shots[0].player == "Jalen Brunson"
    assert shots[0].y == 12.25  # feet from the baseline
    assert shots[0].made


def test_game_endpoint_includes_the_shots(client):
    summary = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary"
    client.mock.get(summary, params={"event": "401909326"}).mock(
        return_value=httpx.Response(200, json=load_fixture("summary_final"))
    )
    body = client.get("/api/games/401909326").json()
    assert len(body["shots"]) == 169
    assert {"id", "teamId", "player", "x", "y", "made", "points", "period", "clock"} <= set(body["shots"][0])
    assert len({shot["id"] for shot in body["shots"]}) == 169
