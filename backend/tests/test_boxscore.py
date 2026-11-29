import copy

from app.providers.espn.boxscore import map_game_detail
from app.providers.espn.stats import stat_line
from tests.conftest import load_fixture


def final():
    return map_game_detail(load_fixture("summary_final"))


def test_final_game_header():
    detail = final()
    assert detail is not None
    game = detail.game
    assert (game.away.team.abbreviation, game.away.score) == ("MIA", 108)
    assert (game.home.team.abbreviation, game.home.score) == ("NY", 105)
    assert game.status.state == "post"
    assert game.status.period == 4  # derived from the line score; the header omits it
    assert game.away.linescores == [31, 29, 26, 22]
    assert game.venue == "Madison Square Garden"
    assert detail.attendance == 19812


def test_teams_are_ordered_away_then_home():
    detail = final()
    assert [t.team_id for t in detail.teams] == [detail.game.away.team.id, detail.game.home.team.id]


def test_player_rows_map_by_key():
    detail = final()
    giannis = next(p for p in detail.teams[0].players if p.short_name == "G. Antetokounmpo")
    assert giannis.starter is True
    assert giannis.did_not_play is False
    assert giannis.reason is None  # ESPN sends a reason for everyone; ignored for players who played
    assert giannis.position == "F"
    assert giannis.headshot and "w=160" in giannis.headshot
    s = giannis.stats
    assert s is not None
    assert (s.minutes, s.points, s.fgm, s.fga, s.tpm, s.tpa, s.ftm, s.fta) == (32, 22, 10, 19, 0, 4, 2, 6)
    assert (s.oreb, s.dreb, s.reb, s.ast, s.stl, s.blk, s.tov, s.pf, s.plus_minus) == (
        4,
        19,
        23,
        3,
        0,
        0,
        2,
        4,
        3,
    )


def test_did_not_play_rows_keep_reason_and_have_no_stats():
    dnp = next(p for p in final().teams[0].players if p.did_not_play)
    assert dnp.stats is None
    assert dnp.reason == "COACH'S DECISION"


def test_team_totals_and_game_stats():
    away = final().teams[0]
    assert away.totals is not None and away.totals.points == 108
    stats = away.stats
    assert stats is not None
    assert (stats.fgm, stats.fga, stats.tpm, stats.tpa) == (39, 90, 11, 45)
    assert stats.reb == 43 and stats.ast == 26
    assert stats.tov == 10  # total turnovers (players + team)
    assert stats.points_in_paint == 46
    assert away.season is None


def test_final_leaders():
    top = final().leaders[1].leaders[0]
    assert (top.stat, top.short_name, top.value) == ("PTS", "J. Brunson", "27")


def test_overtime_final_period_comes_from_line_score():
    raw = load_fixture("summary_final")
    for competitor in raw["header"]["competitions"][0]["competitors"]:
        competitor["linescores"].append({"displayValue": "10"})
    detail = map_game_detail(raw)
    assert detail is not None and detail.game.status.period == 5


def test_live_game_with_unset_minutes():
    detail = map_game_detail(load_fixture("summary_live"))
    assert detail is not None
    assert detail.game.status.state == "in"
    assert detail.game.status.clock == "11:03"
    player = next(p for p in detail.teams[0].players if not p.did_not_play)
    assert player.stats is not None
    assert player.stats.minutes is None  # ESPN sends "--" early in a game
    assert player.stats.points == 0


def test_pre_game_has_season_stats_and_per_game_leaders():
    detail = map_game_detail(load_fixture("summary_pre"))
    assert detail is not None
    assert detail.game.status.state == "pre"
    away = detail.teams[0]
    assert away.players == []
    assert away.stats is None
    assert away.season is not None
    assert (away.season.points, away.season.fg_pct, away.season.streak, away.season.last_ten) == (
        107.4,
        45.0,
        "L2",
        "5-5",
    )
    assert {leader.stat for leader in detail.leaders[0].leaders} == {"PPG", "RPG", "APG"}


def test_garbage_summary_is_rejected_or_degrades():
    assert map_game_detail({}) is None
    assert map_game_detail(None) is None
    raw = copy.deepcopy(load_fixture("summary_final"))
    raw["boxscore"] = {"players": [None, {"team": {}}, {"team": {"id": "14"}, "statistics": "x"}]}
    raw["leaders"] = "nope"
    raw.pop("gameInfo")
    detail = map_game_detail(raw)
    assert detail is not None
    assert detail.attendance is None
    assert detail.leaders == []
    assert detail.teams[0].players == []


def test_stat_line_tolerates_short_and_odd_rows():
    line = stat_line(["minutes", "points", "fieldGoalsMade-fieldGoalsAttempted"], ["--", "12"])
    assert line is not None
    assert (line.minutes, line.points, line.fgm) == (None, 12, None)
    assert stat_line(["unknownKey"], ["5"]) is None
    assert stat_line([], []) is None
