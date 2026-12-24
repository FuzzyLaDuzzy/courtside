"""Game alerts: which one a game is in, sending each once, and the two addresses."""

from __future__ import annotations

import asyncio
import json
import logging
import threading
from types import SimpleNamespace
from typing import Any

import httpx
import pytest
import respx
from fastapi.testclient import TestClient
from google.auth.exceptions import RefreshError

from app.alerts.firebase import AlertsError, Firebase
from app.alerts.rules import current_alert
from app.alerts.watcher import Watcher
from app.cache import CacheResult
from app.config import Settings
from app.main import create_app
from app.models import GameStatus, GameSummary, GameTeam, Scoreboard, TeamRef
from tests.conftest import load_fixture

FCM = "https://fcm.googleapis.com/v1/projects/hoops"
KEY = {"project_id": "hoops", "private_key": "TOP-SECRET"}


def game(state="in", period=1, clock: str | None = "12:00", away=0, home=0, phase=None) -> GameSummary:
    def side(home_away: str, id: str, abbreviation: str, score: int | None) -> GameTeam:
        team = TeamRef(id=id, abbreviation=abbreviation, name=abbreviation, display_name=abbreviation)
        return GameTeam(team=team, home_away=home_away, score=score)  # type: ignore[arg-type]

    status = GameStatus(state=state, phase=phase, period=period, clock=clock)  # type: ignore[arg-type]
    return GameSummary(
        id="401", status=status, away=side("away", "13", "LAL", away), home=side("home", "2", "BOS", home)
    )


# ------------------------------------------------------------- which alert

Q4, OT = "left in the 4th", "left in overtime"


@pytest.mark.parametrize(
    ("reading", "kind", "score", "text"),
    [
        (game(), "start", "@", "Tip-off"),
        (game(away=11, home=9, clock="5:42"), "start", "@", "Tip-off"),
        (game(period=2, clock="0.0", away=54, home=60, phase="halftime"), "halftime", "54–60", "Halftime"),
        (game(period=4, clock="2:41", away=104, home=102), "close", "104–102", f"2:41 {Q4}"),
        (game(period=4, clock="5:00", away=100, home=95), "close", "100–95", f"5:00 {Q4}"),
        (game(period=4, clock="45.2", away=104, home=104), "close", "104–104", f"0:45 {Q4}"),
        (game(period=5, clock="1:07", away=110, home=112), "close", "110–112", f"1:07 {OT}"),
        (game(period=6, clock="4:00", away=120, home=120), "close", "120–120", "4:00 left in 2OT"),
        (game(period=4, clock="0.0", phase="end_period"), "close", "0–0", "Heading to overtime"),
        (game("post", 4, None, 112, 108), "final", "112–108", "Final"),
        (game("post", 5, None, 118, 116), "final", "118–116", "Final, OT"),
        (game("post", 6, None, 128, 131), "final", "128–131", "Final, 2OT"),
    ],
)
def test_the_alert_a_game_is_in(reading: GameSummary, kind: str, score: str, text: str):
    alert = current_alert(reading)
    assert alert is not None
    assert (alert.kind, alert.title, alert.text) == (kind, f"LAL {score} BOS", text)


@pytest.mark.parametrize(
    "reading",
    [
        game("pre", 0, None),
        game("postponed", 0, None),
        game("canceled", 0, None),
        game(period=2, clock="6:10", away=40, home=41),
        game(period=3, clock="0:20", away=80, home=80),
        game(period=4, clock="5:01", away=100, home=100),
        game(period=4, clock="2:41", away=108, home=102),
        game(period=4, clock="0.0", away=104, home=102),  # decided, not marked final yet
        game(period=4, clock=None, away=104, home=102),
        game(period=4, clock="soon", away=104, home=102),
    ],
)
def test_most_of_a_game_is_no_news(reading: GameSummary):
    assert current_alert(reading) is None


def test_old_news_expires_sooner_than_the_result():
    readings: dict[str, Any] = {
        "start": game(),
        "halftime": game(period=2, phase="halftime"),
        "close": game(period=4, clock="1:00"),
        "final": game("post", 4, None),
    }
    assert {kind: current_alert(g).ttl for kind, g in readings.items()} == {  # type: ignore[union-attr]
        "start": 600,
        "halftime": 900,
        "close": 300,
        "final": 43_200,
    }


# ----------------------------------------------------------------- sending


class Signed:
    """Google's sign-in, without Google."""

    def __init__(self, error: Exception | None = None) -> None:
        self.valid, self.token, self.error, self.refreshed = False, "", error, 0

    def refresh(self, _request: Any) -> None:
        if self.error:
            raise self.error
        self.valid, self.token, self.refreshed = True, "ya29.token", self.refreshed + 1


@pytest.fixture
async def firebase():
    async with httpx.AsyncClient() as http:
        yield Firebase(http, KEY, Signed())


async def test_an_alert_goes_to_whoever_follows_either_team_or_the_game(firebase):
    reading = game(period=4, clock="2:41", away=104, home=102)
    with respx.mock:
        route = respx.post(f"{FCM}/messages:send").respond(json={"name": "x"})
        await firebase.send(reading, current_alert(reading))
        await firebase.send(reading, current_alert(reading))
    request = route.calls[0].request
    assert request.headers["Authorization"] == "Bearer ya29.token"
    assert firebase._credentials.refreshed == 1  # one sign-in serves both
    message = json.loads(request.content)["message"]
    assert message["condition"] == "'team-13' in topics || 'team-2' in topics || 'game-401' in topics"
    assert message["notification"] == {"title": "LAL 104–102 BOS", "body": "2:41 left in the 4th"}
    assert message["data"] == {"game": "401"}
    assert message["android"]["ttl"] == "300s"
    assert message["android"]["notification"]["tag"] == "game-401"
    assert message["webpush"]["headers"]["TTL"] == "300"
    assert message["webpush"]["notification"]["tag"] == "game-401"


async def test_joining_and_leaving_a_topic(firebase):
    with respx.mock:
        topics = f"{FCM}/registrations/abc%3ADEF/topicSubscriptions"
        join = respx.post(topics, params={"topicName": "team-13"})
        join.respond(json={})
        await firebase.set_topic("abc:DEF", "team-13", True)
        join.respond(409, json={"error": {"status": "ALREADY_EXISTS"}})
        await firebase.set_topic("abc:DEF", "team-13", True)  # already in: fine
        leave = respx.delete(f"{topics}/team-13").respond(json={})
        await firebase.set_topic("abc:DEF", "team-13", False)
    assert join.call_count == 2
    assert leave.calls.last.request.url.params["allowMissing"] == "true"


async def test_a_device_id_cannot_change_the_address(firebase):
    with respx.mock:
        route = respx.route(host="fcm.googleapis.com").respond(json={})
        await firebase.set_topic("../../other?x=1#", "team-13", True)
    path = route.calls.last.request.url.raw_path
    assert path.startswith(b"/v1/projects/hoops/registrations/..%2F..%2Fother%3Fx%3D1%23/")


async def test_failures_say_what_happened_without_secrets(firebase, caplog):
    caplog.set_level(logging.INFO)
    with respx.mock:
        respx.post(f"{FCM}/messages:send").respond(403, json={"error": {"status": "PERMISSION_DENIED"}})
        with pytest.raises(AlertsError, match="403 PERMISSION_DENIED"):
            await firebase.send(game(), current_alert(game()))
        respx.route(host="fcm.googleapis.com").mock(side_effect=httpx.ConnectError("no route"))
        with pytest.raises(AlertsError, match="ConnectError"):
            await firebase.set_topic("device-id-1234", "team-13", True)
        respx.route(host="fcm.googleapis.com").mock(side_effect=None, return_value=httpx.Response(200))
        await firebase.set_topic("device-id-1234", "team-13", True)
    async with httpx.AsyncClient() as http:
        with pytest.raises(AlertsError, match="sign-in"):
            await Firebase(http, KEY, Signed(RefreshError("TOP-SECRET"))).set_topic("d", "team-13", True)
    assert "messages:send" in caplog.text  # httpx logs every address it asks...
    assert "device-id-1234" not in caplog.text  # ...but who asked for alerts isn't written down
    assert "TOP-SECRET" not in caplog.text


# ---------------------------------------------------------------- watching


class Games:
    """A scoreboard the test moves by hand."""

    settings = Settings(_env_file=None)

    def __init__(self) -> None:
        self.now: list[GameSummary] = []
        self.ttl = 30

    async def scoreboard(self, date: str) -> CacheResult[Scoreboard]:
        return CacheResult(Scoreboard(date=date, games=self.now), "miss", self.ttl)


class Outbox:
    def __init__(self) -> None:
        self.sent: list[tuple[str, str]] = []
        self.down = False

    async def send(self, reading: GameSummary, alert: Any) -> None:
        if self.down:
            raise AlertsError("down")
        self.sent.append((reading.id, alert.kind))


async def watch(*readings: GameSummary) -> list[str]:
    games, outbox = Games(), Outbox()
    watcher = Watcher(games, outbox)  # type: ignore[arg-type]
    for reading in readings:
        games.now = [reading]
        await watcher.check()
    return [kind for _, kind in outbox.sent]


async def test_each_alert_goes_out_once():
    close = game(period=4, clock="2:41", away=104, home=102)
    apart = game(period=4, clock="1:30", away=110, home=102)
    half = game(period=2, phase="halftime")
    final = game("post", 4, None, 112, 108)
    readings = [game("pre", 0), game(), game(clock="9:00"), half, half, close, apart, close, final]
    corrected = [game(period=4, clock="0.0", away=112, home=108), final]
    assert await watch(*readings, *corrected) == ["start", "halftime", "close", "final"]


async def test_a_restart_repeats_nothing_and_an_outage_brings_no_old_news():
    final = game("post", 4, None, 112, 108)
    assert await watch(game(period=2, phase="halftime"), game(period=2, phase="halftime"), final) == ["final"]
    assert await watch(final, final) == []
    assert await watch(game("pre", 0), game(period=3, clock="6:00")) == []


async def test_an_alert_that_failed_is_tried_again():
    games, outbox = Games(), Outbox()
    watcher = Watcher(games, outbox)  # type: ignore[arg-type]
    games.now = [game("pre", 0)]
    await watcher.check()
    games.now, outbox.down = [game()], True
    await watcher.check()
    outbox.down = False
    await watcher.check()
    await watcher.check()
    assert outbox.sent == [("401", "start")]


async def test_it_looks_again_when_the_scoreboard_expires_and_never_much_later():
    games = Games()
    watcher = Watcher(games, Outbox())  # type: ignore[arg-type]
    waits = []
    for games.ttl in (12, 300, 86_400, 0):  # 24 h: every game is over; 0: ESPN is down, an old answer
        waits.append(await watcher.check())
    assert waits == [12, 300, 600, 30]


async def test_the_watch_goes_on_after_an_error(monkeypatch):
    looks: list[float] = []

    async def sleep(seconds: float) -> None:
        looks.append(seconds)
        if len(looks) == 3:
            raise InterruptedError

    monkeypatch.setattr("app.alerts.watcher.asyncio", SimpleNamespace(sleep=sleep))
    games = Games()
    monkeypatch.setattr(games, "scoreboard", None)  # calling it fails
    with pytest.raises(InterruptedError):
        await Watcher(games, Outbox()).run()  # type: ignore[arg-type]
    assert looks == [30, 30, 30]


# ------------------------------------------------------------ the addresses

WEB = {
    "apiKey": "public",
    "projectId": "hoops",
    "messagingSenderId": "1",
    "appId": "1:1:web:1",
    "vapidKey": "BPublic",
}
DEVICE = "fid-0123456789"


@pytest.fixture
def server(monkeypatch):
    """The app with alerts on, as set up through its environment variables."""
    monkeypatch.setenv("COURTSIDE_FIREBASE_KEY", json.dumps(KEY))
    monkeypatch.setenv("COURTSIDE_FIREBASE_WEB", json.dumps(WEB))
    monkeypatch.setattr(
        "app.alerts.firebase.service_account.Credentials.from_service_account_info",
        lambda key, scopes: Signed(),
    )
    with (
        respx.mock(assert_all_called=False) as mock,
        TestClient(create_app(Settings(_env_file=None))) as client,
    ):
        client.firebase = mock.route(host="fcm.googleapis.com").respond(json={})  # type: ignore[attr-defined]
        yield client


def test_alerts_are_off_without_a_key(client):
    assert client.get("/api/alerts").json() == {"enabled": False, "web": None}
    answer = client.post("/api/alerts", json={"device": DEVICE, "topic": "team-13", "on": True})
    assert (answer.status_code, answer.json()) == (503, {"detail": "Alerts are not set up on this server"})


def test_the_app_learns_what_a_browser_needs_and_nothing_else(server):
    answer = server.get("/api/alerts")
    assert answer.json() == {"enabled": True, "web": WEB}
    assert "TOP-SECRET" not in answer.text


def test_a_bell_joins_and_leaves(server):
    for on, method in ((True, "POST"), (False, "DELETE")):
        answer = server.post("/api/alerts", json={"device": DEVICE, "topic": "game-401", "on": on})
        assert (answer.status_code, answer.content) == (204, b"")
        assert server.firebase.calls.last.request.method == method


@pytest.mark.parametrize(
    "change",
    [{"device": d} for d in ("a/../../b-123456", "a b c d e f g", "too-short", "é" * 12, "x" * 4097)]
    + [{"topic": t} for t in ("team-", "team-x", "news", "game-1234567890123", "team-13' in topics")]
    + [{"on": None}],
)
def test_anything_else_is_refused_before_firebase_is_asked(server, change):
    body = {"device": DEVICE, "topic": "team-13", "on": True} | change
    assert server.post("/api/alerts", json=body).status_code == 422
    assert not server.firebase.called


def test_firebase_failing_is_a_502(server):
    server.firebase.respond(500)
    answer = server.post("/api/alerts", json={"device": DEVICE, "topic": "team-13", "on": True})
    assert (answer.status_code, answer.json()) == (502, {"detail": "Alerts are unavailable right now"})


def test_one_visitor_cannot_flood_firebase(server):
    body = {"device": DEVICE, "topic": "team-13", "on": True}
    answers = [server.post("/api/alerts", json=body) for _ in range(61)]
    assert [a.status_code for a in answers] == [204] * 60 + [429]
    wait = answers[-1].headers["Retry-After"]
    assert int(wait) > 0
    assert answers[-1].json() == {"detail": f"Too many changes; try again in {wait}s"}


def test_a_recorded_game_played_through_the_server(monkeypatch):
    """ESPN's own JSON in, Firebase's messages out: the watcher starts with the server and stops with it."""
    board = load_fixture("scoreboard_pre")
    board["events"] = board["events"][:1]  # ORL @ WSH
    [match] = board["events"][0]["competitions"]
    moments = [
        ("IN_PROGRESS", "in", 1, "12:00", 0, 0),
        ("HALFTIME", "in", 2, "0.0", 54, 60),
        ("IN_PROGRESS", "in", 4, "2:41", 104, 102),
        ("END_PERIOD", "in", 4, "0.0", 110, 110),
        ("IN_PROGRESS", "in", 5, "1:07", 112, 116),
        ("FINAL", "post", 5, "0.0", 114, 118),
    ]
    app, over = create_app(Settings(_env_file=None, firebase_key=KEY)), threading.Event()

    async def next_moment(_seconds: float) -> None:
        if not moments:
            over.set()
            await asyncio.sleep(3600)  # until the server stops
        name, state, period, clock, away, home = moments.pop(0)
        kind = {"name": f"STATUS_{name}", "state": state, "completed": state == "post"}
        status = {"type": kind, "period": period, "displayClock": clock}
        board["events"][0]["status"] = match["status"] = status
        for side in match["competitors"]:
            side["score"] = str(home if side["homeAway"] == "home" else away)
        app.state.service.cache.clear()  # half a minute later

    monkeypatch.setattr("app.alerts.watcher.asyncio", SimpleNamespace(sleep=next_moment))
    monkeypatch.setattr(
        "app.alerts.firebase.service_account.Credentials.from_service_account_info",
        lambda key, scopes: Signed(),
    )
    with respx.mock(assert_all_called=False) as mock:
        mock.route(path__regex="/scoreboard$").mock(side_effect=lambda _: httpx.Response(200, json=board))
        send = mock.post(f"{FCM}/messages:send").respond(json={"name": "x"})
        with TestClient(app):
            assert over.wait(10)
    messages = [json.loads(call.request.content)["message"] for call in send.calls]
    assert [tuple(m["notification"].values()) for m in messages] == [
        ("ORL @ WSH", "Tip-off"),
        ("ORL 54–60 WSH", "Halftime"),
        ("ORL 104–102 WSH", "2:41 left in the 4th"),
        ("ORL 114–118 WSH", "Final, OT"),
    ]
    assert {m["condition"] for m in messages} == {
        "'team-19' in topics || 'team-27' in topics || 'game-401910046' in topics"
    }
