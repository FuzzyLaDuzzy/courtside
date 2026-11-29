from datetime import UTC, datetime, timedelta

import pytest

from app.models import GameStatus
from app.providers.espn.mappers import map_scoreboard
from app.timeutil import is_valid_day, league_today
from app.ttl import game_ttl, scoreboard_ttl
from tests.conftest import load_fixture

NOW = datetime(2026, 11, 28, 20, 0, tzinfo=UTC)


@pytest.mark.parametrize(
    ("state", "expected"),
    [("in", 30), ("post", 86_400), ("canceled", 86_400), ("postponed", 600)],
)
def test_ttl_by_state(settings, state, expected):
    assert game_ttl(GameStatus(state=state), NOW, NOW, settings) == expected


def test_upcoming_game_far_away_uses_upcoming_ttl(settings):
    assert game_ttl(GameStatus(state="pre"), NOW + timedelta(hours=3), NOW, settings) == 600


def test_upcoming_game_expires_when_tipoff_window_opens(settings):
    # 20 minutes out -> refresh in 5 minutes, when the 15 minute window starts
    assert game_ttl(GameStatus(state="pre"), NOW + timedelta(minutes=20), NOW, settings) == 300


def test_game_about_to_tip_or_late_polls_live(settings):
    assert game_ttl(GameStatus(state="pre"), NOW + timedelta(minutes=10), NOW, settings) == 30
    assert game_ttl(GameStatus(state="pre"), NOW - timedelta(minutes=10), NOW, settings) == 30


def test_scoreboard_ttl_takes_most_urgent_game(settings):
    live = map_scoreboard(load_fixture("scoreboard_live"), "20261127").games
    final = map_scoreboard(load_fixture("scoreboard_final"), "20261127").games
    assert scoreboard_ttl(final, NOW, settings) == 86_400
    assert scoreboard_ttl([*final, *live], NOW, settings) == 30
    assert scoreboard_ttl([], NOW, settings) == 600


@pytest.mark.parametrize(
    ("utc", "expected"),
    [
        (datetime(2026, 11, 29, 4, 0, tzinfo=UTC), "20261128"),  # 11pm ET
        (datetime(2026, 11, 29, 10, 30, tzinfo=UTC), "20261128"),  # 5:30am ET, before rollover
        (datetime(2026, 11, 29, 11, 30, tzinfo=UTC), "20261129"),  # 6:30am ET
        (datetime(2026, 7, 4, 9, 59, tzinfo=UTC), "20260703"),  # 5:59am EDT
    ],
)
def test_league_today_rolls_over_at_6am_eastern(utc, expected):
    assert league_today(utc) == expected


def test_is_valid_day():
    assert is_valid_day("20261128")
    assert not is_valid_day("20261340")
