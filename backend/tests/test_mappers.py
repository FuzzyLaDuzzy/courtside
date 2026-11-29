import copy

from app.models import GameStatus
from app.providers.espn.mappers import (
    map_calendar,
    map_competitor,
    map_event,
    map_scoreboard,
    map_status,
    map_team,
    pick_logo,
    sized_image,
)
from tests.conftest import load_fixture

# ------------------------------------------------------------------ real fixtures


def test_final_scoreboard_maps_scores_winners_and_records():
    board = map_scoreboard(load_fixture("scoreboard_final"), "20261127")
    assert board.date == "20261127"
    assert len(board.games) == 4

    game = next(g for g in board.games if g.id == "401909326")
    assert game.status.state == "post"
    assert game.status.completed is True
    assert game.status.clock is None
    assert (game.away.team.abbreviation, game.away.score, game.away.winner) == ("MIA", 108, True)
    assert (game.home.team.abbreviation, game.home.score, game.home.winner) == ("NY", 105, False)
    assert game.home.linescores == [21, 23, 35, 26]
    assert sum(game.home.linescores) == game.home.score
    assert game.home.record == "12-7"
    assert game.home.team.color == "#1d428a"
    assert (
        game.home.team.logo
        == "https://a.espncdn.com/combiner/i?img=/i/teamlogos/nba/500/scoreboard/ny.png&w=128&h=128"
    )
    assert game.venue == "Madison Square Garden"


def test_final_scoreboard_includes_points_leader():
    board = map_scoreboard(load_fixture("scoreboard_final"), "20261127")
    game = next(g for g in board.games if g.id == "401909326")
    leader = game.home.leader
    assert leader is not None
    assert (leader.name, leader.value, leader.stat) == ("Jalen Brunson", "27", "PTS")
    assert leader.headshot == (
        "https://a.espncdn.com/combiner/i?img=/i/headshots/nba/players/full/3934672.png&w=160&h=116"
    )


def test_scoreboard_is_sorted_by_tipoff():
    board = map_scoreboard(load_fixture("scoreboard_final"), "20261127")
    dates = [g.date for g in board.games]
    assert dates == sorted(dates)


def test_pre_game_has_no_score_and_keeps_tipoff():
    board = map_scoreboard(load_fixture("scoreboard_pre"), "20261128")
    game = board.games[0]
    assert game.status.state == "pre"
    assert game.home.score is None and game.away.score is None
    assert game.home.winner is None
    assert game.home.linescores == []
    assert game.date is not None and game.date.isoformat() == "2026-11-28T22:00:00+00:00"
    assert game.broadcast  # local market networks when no national broadcast
    assert game.home.leader is not None and game.home.leader.stat == "PPG"


def test_live_and_halftime_games():
    board = map_scoreboard(load_fixture("scoreboard_live"), "20261127")
    live, half = board.games[0], board.games[1]
    assert (live.status.state, live.status.period, live.status.clock) == ("in", 3, "5:42")
    assert live.status.phase is None
    assert live.home.winner is None
    assert len(live.home.linescores) == 3
    assert half.status.state == "in"
    assert half.status.phase == "halftime"


def test_calendar_dates_are_compact_and_sorted():
    calendar = map_calendar(load_fixture("scoreboard_final"))
    assert calendar.dates[0] == "20261003"
    assert all(len(d) == 8 and d.isdigit() for d in calendar.dates)
    assert calendar.dates == sorted(set(calendar.dates))


# --------------------------------------------------------------- defensive parsing


def _event():
    return copy.deepcopy(load_fixture("scoreboard_final")["events"][0])


def test_scoreboard_survives_garbage():
    assert map_scoreboard({}, "20261127").games == []
    assert map_scoreboard({"events": "nope"}, "20261127").games == []
    assert map_scoreboard({"events": [None, 3, "x", {}]}, "20261127").games == []
    assert map_scoreboard(None, "20261127").games == []


def test_event_without_competitors_is_skipped():
    event = _event()
    event["competitions"][0]["competitors"] = []
    assert map_event(event) is None


def test_event_with_team_missing_id_is_skipped():
    event = _event()
    del event["competitions"][0]["competitors"][0]["team"]["id"]
    assert map_event(event) is None


def test_missing_optional_fields_become_none():
    event = _event()
    comp = event["competitions"][0]
    for competitor in comp["competitors"]:
        for key in ("records", "linescores", "leaders", "winner"):
            competitor.pop(key, None)
        competitor["team"].pop("logo", None)
        competitor["team"]["color"] = "not-a-color"
    comp.pop("venue")
    comp.pop("broadcasts", None)
    event.pop("date")
    comp.pop("date", None)

    game = map_event(event)
    assert game is not None
    assert game.home.record is None
    assert game.home.linescores == []
    assert game.home.leader is None
    assert game.home.winner is None
    assert game.home.team.color is None
    assert game.home.team.logo is None
    assert game.venue is None
    assert game.date is None


def test_competitors_without_home_away_fall_back_to_order():
    event = _event()
    for competitor in event["competitions"][0]["competitors"]:
        competitor.pop("homeAway")
    game = map_event(event)
    assert game is not None
    assert game.home.team.abbreviation == "NY"


def test_score_given_as_value_object():
    competitor = {
        "team": {"id": "1", "abbreviation": "ATL"},
        "score": {"value": 112.0, "displayValue": "112"},
    }
    team = map_competitor(competitor, "home", GameStatus(state="post"))
    assert team is not None and team.score == 112


def test_unknown_status_defaults_to_pre():
    assert map_status(None).state == "pre"
    assert map_status({"type": {"state": "weird"}}).state == "pre"
    postponed = map_status({"type": {"name": "STATUS_POSTPONED", "state": "post"}})
    assert postponed.state == "postponed"


def test_team_falls_back_to_logos_list():
    team = map_team(
        {
            "id": "18",
            "abbreviation": "NY",
            "logos": [
                {"href": "https://x/dark.png", "rel": ["full", "dark"]},
                {"href": "https://x/default.png", "rel": ["full", "default"]},
            ],
        }
    )
    assert team is not None
    assert team.logo == "https://x/default.png"
    assert team.logo_dark == "https://x/dark.png"
    assert team.display_name == "NY"


def test_pick_logo_ignores_entries_without_href():
    assert pick_logo([{"rel": ["full"]}, None]) is None
    assert pick_logo("nope") is None


def test_sized_image_only_rewrites_espn_cdn_urls():
    assert sized_image("https://a.espncdn.com/i/teamlogos/nba/500/ny.png", 64) == (
        "https://a.espncdn.com/combiner/i?img=/i/teamlogos/nba/500/ny.png&w=64&h=64"
    )
    assert sized_image("https://example.com/i/logo.png", 64) == "https://example.com/i/logo.png"
    assert sized_image("https://a.espncdn.com/combiner/i?img=/i/x.png&w=1", 64).endswith("w=1")
    assert sized_image(None, 64) is None
