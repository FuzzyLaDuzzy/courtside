from datetime import UTC, datetime

from app.ics import team_calendar
from app.models import GameStatus, GameSummary, GameTeam, TeamRef

KNICKS = TeamRef(id="18", abbreviation="NY", name="Knicks", display_name="New York Knicks")
HEAT = TeamRef(id="14", abbreviation="MIA", name="Heat", display_name="Miami Heat")
SITE = "https://example.test"
NOW = datetime(2026, 12, 12, 15, 0, tzinfo=UTC)


def game(
    game_id: str,
    date: datetime | None,
    *,
    home: bool = True,
    state: str = "pre",
    score: tuple[int, int] | None = None,
    venue: str | None = None,
    broadcast: str | None = None,
) -> GameSummary:
    """A Knicks game against the Heat; `score` is (Knicks, Heat)."""
    ours, theirs = score or (None, None)
    knicks = GameTeam(team=KNICKS, home_away="home" if home else "away", score=ours)
    heat = GameTeam(team=HEAT, home_away="away" if home else "home", score=theirs)
    return GameSummary(
        id=game_id,
        date=date,
        status=GameStatus(state=state),
        home=knicks if home else heat,
        away=heat if home else knicks,
        venue=venue,
        broadcast=broadcast,
    )


def unfold(text: str) -> str:
    return text.replace("\r\n ", "")


def test_one_event_per_dated_game():
    games = [
        game("1", datetime(2026, 11, 27, 0, 30, tzinfo=UTC)),
        game("2", datetime(2026, 11, 29, 20, 0, tzinfo=UTC)),
        game("3", None),
    ]
    text = team_calendar(KNICKS, games, SITE, NOW)
    assert text.startswith("BEGIN:VCALENDAR\r\n")
    assert text.endswith("END:VCALENDAR\r\n")
    assert text.count("BEGIN:VEVENT") == 2
    assert "X-WR-CALNAME:New York Knicks\r\n" in text
    assert all(line.endswith("\r") for line in text.split("\n")[:-1])  # every line ends CRLF


def test_titles_say_home_away_and_result():
    home = game("401", datetime(2026, 11, 27, 0, 30, tzinfo=UTC))
    away = game("402", datetime(2026, 11, 29, 20, 0, tzinfo=UTC), home=False, state="post", score=(105, 108))
    win = game("403", datetime(2026, 12, 1, 0, 0, tzinfo=UTC), state="post", score=(112, 104))
    text = unfold(team_calendar(KNICKS, [home, away, win], SITE, NOW))
    assert "SUMMARY:Knicks vs Heat\r\n" in text
    assert "SUMMARY:Knicks @ Heat (L 105-108)\r\n" in text
    assert "SUMMARY:Knicks vs Heat (W 112-104)\r\n" in text
    assert "DTSTART:20261127T003000Z\r\nDTEND:20261127T030000Z\r\n" in text
    assert "UID:401@courtside\r\n" in text
    assert "URL:https://example.test/game/401\r\n" in text
    assert "DTSTAMP:20261212T150000Z\r\n" in text


def test_postponed_and_cancelled():
    postponed = game("1", datetime(2026, 11, 27, 0, 30, tzinfo=UTC), state="postponed")
    cancelled = game("2", datetime(2026, 11, 29, 20, 0, tzinfo=UTC), state="canceled")
    text = unfold(team_calendar(KNICKS, [postponed, cancelled], SITE, NOW))
    assert "SUMMARY:Knicks vs Heat (postponed)\r\n" in text
    assert text.count("STATUS:CANCELLED") == 1
    assert text.index("STATUS:CANCELLED") > text.index("UID:2@courtside")


def test_text_escaped_and_lines_folded():
    long_tv = "ESPN, ABC; NBA League Pass and a very long list of regional sports networks in the area"
    g = game("1", datetime(2026, 11, 27, 0, 30, tzinfo=UTC), venue="Arena, Hall; North", broadcast=long_tv)
    text = team_calendar(KNICKS, [g], SITE, NOW)
    assert all(len(line.encode()) <= 75 for line in text.split("\r\n"))
    flat = unfold(text)
    assert "LOCATION:Arena\\, Hall\\; North\r\n" in flat
    escaped_tv = long_tv.replace(",", "\\,").replace(";", "\\;")
    assert f"DESCRIPTION:TV: {escaped_tv}\\nhttps://example.test/game/1\r\n" in flat
