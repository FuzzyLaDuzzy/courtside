import json
import re
from contextlib import nullcontext
from pathlib import Path

import httpx
import pytest
import respx
from fastapi.testclient import TestClient

from app.ai import prompts
from app.ai.client import AIError, FakeChat, OpenAICompatibleChat, RateLimited, build_chat
from app.ai.limits import AskLimiter
from app.config import Settings
from app.main import create_app
from app.models import LeagueLeaders, PlayerDetail, Standings, TeamDetail
from app.providers.espn.athletes import map_gamelog, map_overview
from app.providers.espn.boxscore import map_game_detail
from app.providers.espn.leaders import map_leaders
from app.providers.espn.teams import map_schedule, map_standings, map_team_overview
from tests.conftest import load_fixture

FIXTURES = str(Path(__file__).parent / "fixtures")
AI_URL = "http://ai.test/v1/chat/completions"


def settings(**overrides) -> Settings:
    return Settings(_env_file=None, **overrides)


# ------------------------------------------------------------------- set-up


@pytest.mark.parametrize(
    ("overrides", "expected"),
    [
        ({}, None),
        ({"ai_provider": "gemini"}, None),  # no key: off
        ({"ai_provider": "custom", "ai_base_url": "http://x"}, None),  # no model: off
    ],
)
def test_ai_stays_off_without_complete_config(overrides, expected):
    assert build_chat(settings(**overrides), httpx.AsyncClient()) is expected


def test_presets_fill_in_address_and_model():
    chat = build_chat(settings(ai_provider="gemini", ai_api_key="k"), httpx.AsyncClient())
    assert isinstance(chat, OpenAICompatibleChat)
    assert chat.model == "gemini-3.5-flash-lite"
    groq = build_chat(
        settings(ai_provider="groq", ai_api_key="k", ai_model="openai/gpt-oss-20b"), httpx.AsyncClient()
    )
    assert groq is not None and groq.model == "openai/gpt-oss-20b"
    ollama = build_chat(settings(ai_provider="ollama", ai_model="llama3.2"), httpx.AsyncClient())
    assert ollama is not None  # local models need no key
    assert isinstance(build_chat(settings(ai_provider="fake"), httpx.AsyncClient()), FakeChat)


# ------------------------------------------------------------------- client


@pytest.fixture
async def chat():
    async with httpx.AsyncClient() as http:
        yield OpenAICompatibleChat(http, "custom", "http://ai.test/v1/", "test-model", "secret", timeout=5)


async def test_client_sends_an_openai_style_request(chat):
    with respx.mock:
        route = respx.post(AI_URL).mock(
            return_value=httpx.Response(200, json={"choices": [{"message": {"content": "  Hello.  "}}]})
        )
        assert await chat.complete("system text", "user text") == "Hello."
    request = route.calls[0].request
    assert request.headers["authorization"] == "Bearer secret"
    body = json.loads(request.content)
    assert body["model"] == "test-model"
    assert [m["role"] for m in body["messages"]] == ["system", "user"]


async def test_client_accepts_content_parts(chat):
    with respx.mock:
        respx.post(AI_URL).mock(
            return_value=httpx.Response(
                200, json={"choices": [{"message": {"content": [{"text": "A "}, {"text": "B"}]}}]}
            )
        )
        assert await chat.complete("s", "u") == "A B"


@pytest.mark.parametrize(
    ("response", "message"),
    [
        (httpx.Response(401), "rejected the API key"),
        (httpx.Response(429), "quota"),
        (httpx.Response(500, text="boom"), "returned 500"),
        (httpx.Response(200, text="<html>"), "unreadable"),
        (httpx.Response(200, json={"choices": [{"message": {"content": "  "}}]}), "empty"),
    ],
)
async def test_client_failures(chat, response, message):
    with respx.mock:
        respx.post(AI_URL).mock(return_value=response)
        with pytest.raises(AIError, match=message):
            await chat.complete("s", "u")


# ------------------------------------------------------------------- limits


def test_per_minute_limit_slides():
    now = [0.0]
    limiter = AskLimiter(per_minute=2, per_day=100, clock=lambda: now[0])
    limiter.check("a")
    limiter.check("a")
    with pytest.raises(RateLimited) as info:
        limiter.check("a")
    assert 1 <= info.value.retry_after <= 60
    limiter.check("b")  # other visitors unaffected
    now[0] = 61
    limiter.check("a")


def test_daily_cap_resets_next_day():
    day = ["2026-11-29"]
    limiter = AskLimiter(per_minute=100, per_day=2, today=lambda: day[0])
    limiter.check("a")
    limiter.check("b")
    with pytest.raises(RateLimited):
        limiter.check("c")
    day[0] = "2026-11-30"
    limiter.check("c")


def test_one_visitor_gets_a_fifth_of_the_day():
    limiter = AskLimiter(per_minute=100, per_day=10)
    limiter.check("a")
    limiter.check("a")
    with pytest.raises(RateLimited):
        limiter.check("a")
    limiter.check("b")  # the rest of the day is still there for everyone else


@pytest.mark.parametrize(
    ("one", "other", "same"),
    [
        ("2001:db8:1:2::1", "2001:DB8:1:2:ffff::9", True),
        ("2001:db8:1:2::1", "2001:db8:1:3::1", False),
        ("198.51.100.7", "198.51.100.8", False),
        ("::ffff:198.51.100.7", "::ffff:198.51.100.8", False),  # IPv4, written as IPv6
        ("::ffff:198.51.100.7", "198.51.100.7", True),
        ("unknown", "testclient", False),  # not addresses
    ],
)
def test_an_ipv6_connection_is_one_visitor(one, other, same):
    limiter = AskLimiter(per_minute=1, per_day=100)
    limiter.check(one)
    with pytest.raises(RateLimited) if same else nullcontext():
        limiter.check(other)


# --------------------------------------------------------------- fact sheets


def test_final_game_facts():
    facts = prompts.game_facts(map_game_detail(load_fixture("summary_final")))
    assert "Miami Heat (MIA, 11-7) at New York Knicks (NY, 12-7)" in facts
    assert "Status: Final." in facts
    assert "Score: MIA 108, NY 105." in facts
    assert "By quarter: MIA [31, 29, 26, 22]" in facts
    assert "MIA team stats: FG 43.3%" in facts
    assert "Bam Adebayo (MIA): 25 pts" in facts


def test_live_and_preview_facts():
    live = prompts.game_facts(map_game_detail(load_fixture("summary_live")))
    assert "In progress, Q1 11:03" in live
    preview = prompts.game_facts(map_game_detail(load_fixture("summary_pre")))
    assert re.search(r"Scheduled, tip-off \w{3} \w{3} \d{1,2}, \d{1,2}:\d{2} [AP]M ET", preview)
    assert "season averages: 107.4 pts" in preview
    assert "season leaders:" in preview and "PPG" in preview


def test_league_facts():
    season, conferences = map_standings(load_fixture("standings"))
    standings = prompts.standings_facts(Standings(season=season, conferences=conferences))
    assert "Eastern Conference: 1. Philadelphia 76ers 16-4" in standings
    leaders = prompts.leaders_facts(map_leaders(load_fixture("leaders")))
    assert "Points per game: 1. Luka Doncic (LAL) 36.3" in leaders
    assert isinstance(map_leaders(load_fixture("leaders")), LeagueLeaders)


def test_player_and_team_facts():
    overview = map_overview(load_fixture("athlete"), load_fixture("athlete_overview"))
    assert overview is not None
    player = PlayerDetail(**dict(overview), games=map_gamelog(load_fixture("athlete_gamelog")))
    facts = prompts.player_facts(player)
    assert "Player: Jalen Brunson" in facts
    assert "This season averages (19 games): 26.2 pts" in facts
    assert "vs MIA L 105-108: 27 pts" in facts

    team = map_team_overview(load_fixture("team"), load_fixture("team_roster"))
    assert team is not None
    games = map_schedule(load_fixture("team_schedule"))
    detail = TeamDetail(**dict(team), last_games=[g for g in games if g.status.state == "post"][-5:][::-1])
    facts = prompts.team_facts(detail)
    assert "Team: New York Knicks. Record 12-7" in facts
    assert "vs MIA L 105-108" in facts
    assert "Roster:" in facts


# ------------------------------------------------------------------- API


@pytest.fixture
def ai_client():
    app = create_app(settings(fixtures_dir=FIXTURES, ai_provider="fake", ai_ask_per_minute=3))
    with TestClient(app) as client:
        yield client


def test_status(ai_client):
    assert ai_client.get("/api/ai").json() == {"enabled": True, "provider": "fake", "model": "courtside-demo"}


def test_stories(ai_client):
    recap = ai_client.get("/api/games/401909326/story")
    assert recap.status_code == 200
    body = recap.json()
    assert body["kind"] == "recap"
    assert body["text"].startswith("Demo story")
    assert "Miami Heat" in body["text"]
    assert recap.headers["cache-control"] == "public, max-age=3600"
    assert ai_client.get("/api/games/401909326/story").headers["x-cache"] == "HIT"

    live = ai_client.get("/api/games/401910046/story").json()
    assert live["kind"] == "live"
    assert ai_client.get("/api/games/1/story").status_code == 404


def test_ask_uses_page_context_first(ai_client):
    response = ai_client.post("/api/ask", json={"question": "Who won?", "gameId": "401909326"})
    assert response.status_code == 200
    body = response.json()
    assert body["question"] == "Who won?"
    assert "Who won?" in body["answer"]
    assert body["sources"][0] == "this game"
    assert {"standings", "league leaders"} <= set(body["sources"])
    assert response.headers["cache-control"] == "no-store"


@pytest.mark.parametrize(
    "payload",
    [{"question": "hi"}, {"question": "x" * 301}, {"question": "Who leads?", "playerId": "12a"}, {}],
)
def test_ask_validation(ai_client, payload):
    assert ai_client.post("/api/ask", json=payload).status_code == 422


def test_ask_rate_limit(ai_client):
    for i in range(3):
        assert ai_client.post("/api/ask", json={"question": f"Question number {i}"}).status_code == 200
    blocked = ai_client.post("/api/ask", json={"question": "One more?"})
    assert blocked.status_code == 429
    assert int(blocked.headers["retry-after"]) >= 1


def test_repeated_question_is_free(ai_client):
    for _ in range(5):  # answered once, then from the cache: only the first counts
        assert ai_client.post("/api/ask", json={"question": "Who leads the East?"}).status_code == 200


def test_story_writing_is_limited():
    app = create_app(settings(fixtures_dir=FIXTURES, ai_provider="fake", ai_story_per_minute=1))
    with TestClient(app) as client:
        assert client.get("/api/games/401909326/story").status_code == 200
        assert client.get("/api/games/401910046/story").status_code == 429
        assert client.get("/api/games/401909326/story").status_code == 200  # already written: free


@pytest.mark.parametrize(("header", "separate"), [(None, False), ("CF-Connecting-IP", True)])
def test_visitor_ip_header_is_trusted_only_when_configured(header, separate):
    app = create_app(
        settings(fixtures_dir=FIXTURES, ai_provider="fake", ai_ask_per_minute=1, client_ip_header=header)
    )
    with TestClient(app) as client:

        def ask(question: str, ip: str) -> int:
            return client.post(
                "/api/ask", json={"question": question}, headers={"CF-Connecting-IP": ip}
            ).status_code

        assert ask("First question?", "1.1.1.1") == 200
        assert ask("Second question?", "2.2.2.2") == (200 if separate else 429)


def test_ai_off():
    with TestClient(create_app(settings(fixtures_dir=FIXTURES))) as client:
        assert client.get("/api/ai").json()["enabled"] is False
        assert client.get("/api/games/401909326/story").status_code == 503
        assert client.post("/api/ask", json={"question": "Who leads the East?"}).status_code == 503


def test_provider_failure_is_502():
    app = create_app(
        settings(fixtures_dir=FIXTURES, ai_provider="custom", ai_base_url="http://ai.test/v1", ai_model="m")
    )
    with respx.mock(assert_all_called=False) as mock, TestClient(app) as client:
        mock.post(AI_URL).mock(return_value=httpx.Response(503))
        response = client.get("/api/games/401909326/story")
        assert response.status_code == 502
        assert "503" in response.json()["detail"]
