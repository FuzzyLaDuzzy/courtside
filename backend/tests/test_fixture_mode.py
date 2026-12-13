from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.timeutil import league_today

FIXTURES = Path(__file__).parent / "fixtures"


@pytest.fixture
def client():
    with TestClient(create_app(Settings(_env_file=None, fixtures_dir=str(FIXTURES)))) as test_client:
        yield test_client


def test_health_reports_fixture_mode(client):
    assert client.get("/api/health").json()["fixtures"] is True


def test_today_has_a_live_game_and_other_days_are_final(client):
    today = client.get("/api/scoreboard", params={"date": league_today()}).json()
    assert {g["status"]["state"] for g in today["games"]} == {"in"}
    other = client.get("/api/scoreboard", params={"date": "20261127"}).json()
    assert {g["status"]["state"] for g in other["games"]} == {"post"}
    assert len(client.get("/api/calendar").json()["dates"]) > 100


@pytest.mark.parametrize(
    ("path", "check"),
    [
        ("/api/games/401909326", lambda b: b["game"]["status"]["state"] == "post"),
        ("/api/games/401910046", lambda b: b["game"]["status"]["state"] == "in"),
        ("/api/players/3934672", lambda b: b["profile"]["name"] == "Jalen Brunson" and len(b["games"]) == 19),
        ("/api/teams/18", lambda b: b["team"]["abbreviation"] == "NY" and len(b["nextGames"]) == 5),
        ("/api/teams/18/schedule", lambda b: len(b["games"]) == 14),
        ("/api/teams", lambda b: len(b["teams"]) == 30),
        ("/api/standings", lambda b: len(b["conferences"]) == 2),
        ("/api/leaders", lambda b: b["categories"][0]["key"] == "points"),
    ],
)
def test_every_screen_has_data(client, path, check):
    response = client.get(path)
    assert response.status_code == 200
    assert check(response.json())


def test_search_filters_by_prefix(client):
    names = [p["name"] for p in client.get("/api/search", params={"q": "leb"}).json()["players"]]
    assert names == ["LeBron James"]
    assert client.get("/api/search", params={"q": "zz"}).json()["players"] == []


@pytest.mark.parametrize("path", ["/api/games/1", "/api/players/1", "/api/teams/2"])
def test_unknown_ids_are_404(client, path):
    assert client.get(path).status_code == 404


# The browser tests send the app's own ESPN requests here, so they never reach the real ESPN.
ESPN_SITE = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba"


def test_espn_stand_in_serves_recorded_json(client):
    url = f"{ESPN_SITE}/scoreboard?dates=20261127"
    body = client.get("/api/_fixtures/espn", params={"url": url}).json()
    assert len(body["events"]) == 4  # raw ESPN shape (scoreboard_final), not the app's


def test_espn_stand_in_404s_for_unknown_urls(client):
    url = f"{ESPN_SITE}/teams/99999"
    assert client.get("/api/_fixtures/espn", params={"url": url}).status_code == 404
