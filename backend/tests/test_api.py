import httpx
import pytest

from tests.conftest import load_fixture

SCOREBOARD = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard"


def test_scoreboard_returns_camel_case_and_caches(client):
    route = client.mock.get(SCOREBOARD, params={"dates": "20261127"}).mock(
        return_value=httpx.Response(200, json=load_fixture("scoreboard_final"))
    )

    first = client.get("/api/scoreboard", params={"date": "20261127"})
    assert first.status_code == 200
    assert first.headers["x-cache"] == "MISS"
    assert first.headers["cache-control"] == "public, max-age=3600"  # final: 24h, capped for browsers

    body = first.json()
    game = body["games"][0]
    assert body["date"] == "20261127"
    assert {"homeAway", "linescores"} <= game["home"].keys()
    assert {"displayName", "altColor", "logoDark"} <= game["home"]["team"].keys()

    second = client.get("/api/scoreboard", params={"date": "20261127"})
    assert second.headers["x-cache"] == "HIT"
    assert route.call_count == 1


def test_live_scoreboard_gets_short_cache(client):
    client.mock.get(SCOREBOARD, params={"dates": "20261127"}).mock(
        return_value=httpx.Response(200, json=load_fixture("scoreboard_live"))
    )
    response = client.get("/api/scoreboard", params={"date": "20261127"})
    assert response.headers["cache-control"] == "public, max-age=30"


@pytest.mark.parametrize("date", ["2026-11-27", "abc", "20261340"])
def test_rejects_bad_dates(client, date):
    assert client.get("/api/scoreboard", params={"date": date}).status_code == 422


def test_upstream_failure_becomes_502_after_retry(client):
    route = client.mock.get(SCOREBOARD).mock(return_value=httpx.Response(503))
    response = client.get("/api/scoreboard", params={"date": "20261127"})
    assert response.status_code == 502
    assert route.call_count == 2


def test_upstream_timeout_becomes_502(client):
    client.mock.get(SCOREBOARD).mock(side_effect=httpx.ConnectTimeout("slow"))
    assert client.get("/api/scoreboard", params={"date": "20261127"}).status_code == 502


def test_upstream_garbage_json_still_returns_empty_board(client):
    client.mock.get(SCOREBOARD).mock(return_value=httpx.Response(200, json={"unexpected": True}))
    response = client.get("/api/scoreboard", params={"date": "20261127"})
    assert response.status_code == 200
    assert response.json()["games"] == []


def test_calendar(client):
    client.mock.get(SCOREBOARD).mock(return_value=httpx.Response(200, json=load_fixture("scoreboard_final")))
    response = client.get("/api/calendar")
    assert response.status_code == 200
    assert "20261127" in response.json()["dates"]


def test_health(client):
    response = client.get("/api/health")
    assert response.json()["provider"] == "espn"


SUMMARY = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary"
ATHLETE = "https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/athletes/3934672"


def test_game_detail(client):
    client.mock.get(SUMMARY, params={"event": "401909326"}).mock(
        return_value=httpx.Response(200, json=load_fixture("summary_final"))
    )
    response = client.get("/api/games/401909326")
    assert response.status_code == 200
    assert response.headers["cache-control"] == "public, max-age=3600"
    body = response.json()
    assert body["game"]["away"]["score"] == 108
    assert body["teams"][0]["players"][0]["stats"]["plusMinus"] == 3
    assert body["teams"][0]["stats"]["pointsInPaint"] == 46


def test_live_game_detail_is_short_lived(client):
    client.mock.get(SUMMARY).mock(return_value=httpx.Response(200, json=load_fixture("summary_live")))
    response = client.get("/api/games/401910046")
    assert response.headers["cache-control"] == "public, max-age=30"


def test_unknown_game_is_404(client):
    client.mock.get(SUMMARY).mock(return_value=httpx.Response(404, json={"code": 404}))
    assert client.get("/api/games/999999999").status_code == 404


@pytest.mark.parametrize("path", ["/api/games/abc", "/api/players/12a", "/api/games/1234567890123"])
def test_ids_must_be_numeric(client, path):
    assert client.get(path).status_code == 422


def _mock_player(client, overview=None, gamelog=None):
    client.mock.get(ATHLETE).mock(return_value=httpx.Response(200, json=load_fixture("athlete")))
    client.mock.get(f"{ATHLETE}/overview").mock(
        return_value=overview or httpx.Response(200, json=load_fixture("athlete_overview"))
    )
    return client.mock.get(f"{ATHLETE}/gamelog").mock(
        return_value=gamelog or httpx.Response(200, json=load_fixture("athlete_gamelog"))
    )


def test_player_detail_merges_bio_averages_and_games(client):
    _mock_player(client)
    response = client.get("/api/players/3934672")
    assert response.status_code == 200
    body = response.json()
    assert body["profile"]["name"] == "Jalen Brunson"
    assert body["averages"]["points"] == 26.2
    assert body["averages"]["fgPct"] == 42.7
    assert len(body["games"]) == 19
    assert body["games"][0]["opponentScore"] == 108
    # cached for the shorter of the two parts (game log: 30 min)
    assert response.headers["cache-control"] == "public, max-age=1800"
    assert client.get("/api/players/3934672").headers["x-cache"] == "HIT"


def test_player_without_stats_or_gamelog_still_loads(client):
    _mock_player(client, overview=httpx.Response(404), gamelog=httpx.Response(404))
    body = client.get("/api/players/3934672").json()
    assert body["profile"]["name"] == "Jalen Brunson"
    assert body["averages"] is None
    assert body["games"] == []


def test_unknown_player_is_404(client):
    client.mock.get(url__startswith=ATHLETE).mock(return_value=httpx.Response(404))
    assert client.get("/api/players/3934672").status_code == 404


SITE = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba"
STANDINGS = "https://site.web.api.espn.com/apis/v2/sports/basketball/nba/standings"
SEARCH = "https://site.web.api.espn.com/apis/common/v3/search"


def test_teams_list(client):
    client.mock.get(f"{SITE}/teams").mock(return_value=httpx.Response(200, json=load_fixture("teams")))
    response = client.get("/api/teams")
    assert response.status_code == 200
    assert len(response.json()["teams"]) == 30
    assert response.headers["cache-control"] == "public, max-age=3600"


def _mock_team(client, schedule_status=200):
    client.mock.get(f"{SITE}/teams/18").mock(return_value=httpx.Response(200, json=load_fixture("team")))
    client.mock.get(f"{SITE}/teams/18/roster").mock(
        return_value=httpx.Response(200, json=load_fixture("team_roster"))
    )
    client.mock.get(f"{SITE}/teams/18/schedule", params={"seasontype": "3"}).mock(
        return_value=httpx.Response(schedule_status, json={"events": []})
    )
    client.mock.get(f"{SITE}/teams/18/schedule").mock(
        return_value=httpx.Response(200, json=load_fixture("team_schedule"))
    )


def test_team_detail_splits_last_and_next_five(client):
    _mock_team(client)
    body = client.get("/api/teams/18").json()
    assert body["team"]["abbreviation"] == "NY"
    assert body["record"]["overall"] == "12-7"
    assert len(body["roster"]) == 6
    last, upcoming = body["lastGames"], body["nextGames"]
    assert len(last) == 5 and len(upcoming) == 5
    assert all(g["status"]["state"] == "post" for g in last)
    assert all(g["status"]["state"] == "pre" for g in upcoming)
    assert last[0]["date"] > last[-1]["date"]  # newest first
    assert upcoming[0]["date"] < upcoming[-1]["date"]  # soonest first
    assert last[0]["away"]["team"]["abbreviation"] == "MIA"


def test_team_detail_survives_failing_playoff_schedule(client):
    _mock_team(client, schedule_status=500)
    response = client.get("/api/teams/18")
    assert response.status_code == 200
    assert len(response.json()["lastGames"]) == 5


def test_team_schedule_lists_every_game_in_order(client):
    _mock_team(client)
    response = client.get("/api/teams/18/schedule")
    assert response.status_code == 200
    assert response.headers["cache-control"].startswith("public, max-age=")
    body = response.json()
    assert body["team"]["abbreviation"] == "NY"
    dates = [g["date"] for g in body["games"]]
    assert len(dates) == 14
    assert dates == sorted(dates)


def test_team_calendar_feed(client):
    _mock_team(client)
    response = client.get("/api/teams/18/calendar.ics")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/calendar")
    assert response.headers["cache-control"].startswith("public, max-age=")
    assert response.text.count("BEGIN:VEVENT") == 14
    assert "URL:http://testserver/game/" in response.text


def test_unknown_team_schedule_is_404(client):
    client.mock.get(url__startswith=f"{SITE}/teams/999").mock(return_value=httpx.Response(404))
    assert client.get("/api/teams/999/schedule").status_code == 404


def test_unknown_team_is_404(client):
    client.mock.get(url__startswith=f"{SITE}/teams/999").mock(return_value=httpx.Response(404))
    assert client.get("/api/teams/999").status_code == 404


def test_standings_endpoint(client):
    client.mock.get(STANDINGS).mock(return_value=httpx.Response(200, json=load_fixture("standings")))
    response = client.get("/api/standings")
    assert response.status_code == 200
    body = response.json()
    assert [c["shortName"] for c in body["conferences"]] == ["East", "West"]
    assert body["conferences"][1]["entries"][1]["gamesBehind"] == 0.5
    assert response.headers["cache-control"] == "public, max-age=3600"


def test_empty_standings_is_an_upstream_error(client):
    client.mock.get(STANDINGS).mock(return_value=httpx.Response(200, json={}))
    assert client.get("/api/standings").status_code == 502


def test_search_normalizes_and_caches(client):
    route = client.mock.get(SEARCH).mock(
        return_value=httpx.Response(200, json=load_fixture("search_players"))
    )
    first = client.get("/api/search", params={"q": "  LE "})
    assert first.status_code == 200
    assert first.json()["query"] == "le"
    assert first.json()["players"][0]["name"] == "LeBron James"
    assert route.calls[0].request.url.params["query"] == "le"
    assert client.get("/api/search", params={"q": "le"}).headers["x-cache"] == "HIT"
    assert route.call_count == 1


@pytest.mark.parametrize("q", ["", "a", "  ", "x" * 51])
def test_search_rejects_short_or_long_queries(client, q):
    assert client.get("/api/search", params={"q": q}).status_code == 422


def test_cache_warm_up_fills_the_slow_data():
    from pathlib import Path

    from fastapi.testclient import TestClient

    from app.config import Settings
    from app.main import create_app

    fixtures = str(Path(__file__).parent / "fixtures")
    settings = Settings(_env_file=None, fixtures_dir=fixtures, warm_cache=True, warm_delay=0)
    app = create_app(settings)
    with TestClient(app) as client:
        import time

        deadline = time.monotonic() + 10
        while time.monotonic() < deadline and len(app.state.service.cache) < 4:
            time.sleep(0.05)
        assert client.get("/api/sim/season").headers["x-cache"] == "HIT"


def test_espn_stand_in_is_absent_outside_fixture_mode(client):
    assert client.get("/api/_fixtures/espn", params={"url": "https://x"}).status_code == 404
