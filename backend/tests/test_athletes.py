import copy

from app.providers.espn.athletes import map_gamelog, map_overview, map_profile
from tests.conftest import load_fixture


def test_profile():
    profile = map_profile(load_fixture("athlete"))
    assert profile is not None
    assert (profile.name, profile.jersey, profile.position, profile.position_abbr) == (
        "Jalen Brunson",
        "11",
        "Guard",
        "G",
    )
    assert profile.team is not None and profile.team.abbreviation == "NY"
    assert profile.college == "Villanova"
    assert profile.headshot and "w=520" in profile.headshot
    assert profile.status == "Active"
    assert profile.injury is None


def test_profile_with_injury_and_missing_fields():
    raw = copy.deepcopy(load_fixture("athlete"))
    athlete = raw["athlete"]
    athlete["injuries"] = [{"status": "Out", "details": {"type": "Ankle"}}]
    for key in ("team", "college", "headshot", "position", "displayHeight"):
        athlete.pop(key, None)
    profile = map_profile(raw)
    assert profile is not None
    assert profile.injury == "Out (Ankle)"
    assert profile.team is None and profile.college is None and profile.headshot is None
    assert profile.position is None and profile.height is None


def test_overview_season_and_career_averages():
    overview = map_overview(load_fixture("athlete"), load_fixture("athlete_overview"))
    assert overview is not None
    assert overview.season == "2026-27"
    avg = overview.averages
    assert avg is not None
    assert (avg.games_played, avg.points, avg.rebounds, avg.assists) == (19, 26.2, 3.1, 6.0)
    assert (avg.steals, avg.blocks, avg.minutes) == (0.8, 0.3, 34.8)
    assert (avg.fg_pct, avg.tp_pct, avg.ft_pct) == (42.7, 38.5, 81.3)
    assert overview.career is not None and overview.career.games_played == 580


def test_overview_without_stats_still_has_profile():
    overview = map_overview(load_fixture("athlete"), {})
    assert overview is not None
    assert overview.averages is None and overview.career is None


def test_overview_requires_an_athlete():
    assert map_overview({}, load_fixture("athlete_overview")) is None


def test_gamelog_is_newest_first_and_skips_preseason():
    games = map_gamelog(load_fixture("athlete_gamelog"))
    assert len(games) == 19
    assert {g.season_type for g in games} == {"regular"}
    dates = [g.date for g in games]
    assert dates == sorted(dates, reverse=True)

    latest = games[0]
    assert latest.id == "401909326"
    assert latest.opponent is not None and latest.opponent.abbreviation == "MIA"
    assert latest.home is True
    assert (latest.result, latest.team_score, latest.opponent_score) == ("L", 105, 108)
    assert latest.note == "NBA Cup - Group Play"
    s = latest.stats
    assert (s.minutes, s.points, s.fgm, s.fga, s.reb, s.ast, s.stl) == (40, 27, 8, 19, 3, 8, 3)


def test_gamelog_falls_back_to_preseason_when_nothing_else():
    raw = copy.deepcopy(load_fixture("athlete_gamelog"))
    raw["seasonTypes"] = [s for s in raw["seasonTypes"] if "Preseason" in s["displayName"]]
    games = map_gamelog(raw)
    assert games and {g.season_type for g in games} == {"preseason"}


def test_gamelog_survives_garbage():
    assert map_gamelog({}) == []
    assert map_gamelog(None) == []
    assert map_gamelog({"seasonTypes": [{"categories": [{"events": [{"eventId": "1", "stats": []}]}]}]}) == []
