import copy

import pytest

from app.models import StandingsEntry, TeamRef
from app.providers.espn.teams import (
    map_player_search,
    map_schedule,
    map_standings,
    map_team_list,
    map_team_overview,
)
from app.standings_calc import games_behind, rank, win_pct
from tests.conftest import load_fixture

# --------------------------------------------------------------------- team list


def test_team_list_has_all_30_teams_sorted():
    teams = map_team_list(load_fixture("teams"))
    assert len(teams) == 30
    assert teams[0].display_name == "Atlanta Hawks"
    names = [t.display_name for t in teams]
    assert names == sorted(names)
    assert all(t.logo and "combiner" in t.logo for t in teams)


def test_team_list_skips_all_star_and_inactive_teams():
    raw = copy.deepcopy(load_fixture("teams"))
    league = raw["sports"][0]["leagues"][0]
    league["teams"].append(
        {"team": {"id": "31", "abbreviation": "EAST", "displayName": "Team East", "isAllStar": True}}
    )
    league["teams"].append(
        {"team": {"id": "32", "abbreviation": "OLD", "displayName": "Old Team", "isActive": False}}
    )
    assert len(map_team_list(raw)) == 30
    assert map_team_list({}) == []


# ------------------------------------------------------------------ team overview


def test_team_overview():
    overview = map_team_overview(load_fixture("team"), load_fixture("team_roster"))
    assert overview is not None
    assert overview.team.display_name == "New York Knicks"
    assert (overview.record.overall, overview.record.home, overview.record.road) == ("12-7", "7-4", "5-3")
    assert (overview.record.wins, overview.record.losses) == (12, 7)
    assert overview.standing == "2nd in Atlantic Division"
    assert overview.venue == "Madison Square Garden"
    assert overview.coach == "Mike Brown"
    assert len(overview.roster) == 6
    last_names = [p.name.split(" ")[-1] for p in overview.roster]
    assert last_names == sorted(last_names)
    player = overview.roster[0]
    assert player.headshot and "w=160" in player.headshot
    assert player.position and player.height and player.age


def test_team_overview_without_roster_or_extras():
    raw = copy.deepcopy(load_fixture("team"))
    for key in ("record", "standingSummary", "franchise"):
        raw["team"].pop(key, None)
    overview = map_team_overview(raw, {})
    assert overview is not None
    assert overview.roster == [] and overview.coach is None
    assert overview.record.overall is None and overview.venue is None
    assert map_team_overview({}, {}) is None


def test_team_standing_comes_from_the_roster_first():
    # ESPN's team address writes some standing lines wrongly ("5th in Eastern Conference Division");
    # the roster's, like the schedule's, names the division.
    team = copy.deepcopy(load_fixture("team"))
    team["team"]["standingSummary"] = "5th in Eastern Conference Division"
    roster = copy.deepcopy(load_fixture("team_roster"))
    roster["team"] = {**roster.get("team", {}), "standingSummary": "2nd in Southeast Division"}
    assert map_team_overview(team, roster).standing == "2nd in Southeast Division"
    assert map_team_overview(team, {}).standing == "5th in Eastern Conference Division"


def test_roster_accepts_position_grouped_format():
    flat = load_fixture("team_roster")
    grouped = {
        "athletes": [{"position": "guards", "items": flat["athletes"][:2]}, {"items": flat["athletes"][2:]}]
    }
    overview = map_team_overview(load_fixture("team"), grouped)
    assert overview is not None and len(overview.roster) == 6


def test_roster_injury_is_mapped():
    roster = copy.deepcopy(load_fixture("team_roster"))
    roster["athletes"][0]["injuries"] = [{"status": "Day-To-Day"}]
    overview = map_team_overview(load_fixture("team"), roster)
    assert overview is not None
    assert any(p.injury == "Day-To-Day" for p in overview.roster)


# ----------------------------------------------------------------------- schedule


def test_schedule_maps_score_objects_and_sorts_by_date():
    games = map_schedule(load_fixture("team_schedule"), {})
    assert len(games) == 14
    dates = [g.date for g in games]
    assert dates == sorted(dates)
    final = [g for g in games if g.status.state == "post"][-1]
    assert (final.away.team.abbreviation, final.away.score, final.home.score) == ("MIA", 108, 105)
    assert final.away.winner is True
    upcoming = next(g for g in games if g.status.state == "pre")
    assert upcoming.home.score is None


def test_schedule_merges_and_dedupes_responses():
    raw = load_fixture("team_schedule")
    assert len(map_schedule(raw, raw, {}, None)) == 14


# ---------------------------------------------------------------------- standings


def test_standings_conferences_sorted_and_seeded():
    season, conferences = map_standings(load_fixture("standings"))
    assert season == "2026-27"
    assert [c.short_name for c in conferences] == ["East", "West"]
    east = conferences[0]
    assert len(east.entries) == 15
    assert [e.seed for e in east.entries] == list(range(1, 16))
    leader = east.entries[0]
    assert (leader.team.abbreviation, leader.wins, leader.losses, leader.games_behind) == ("PHI", 16, 4, 0.0)
    assert leader.streak == "W2" and leader.last_ten == "8-2"


def test_computed_pct_and_gb_agree_with_upstream():
    raw = load_fixture("standings")
    upstream = {}
    for child in raw["children"]:
        for entry in child["standings"]["entries"]:
            stats = {s["name"]: s.get("value") for s in entry["stats"] if "name" in s}
            upstream[entry["team"]["abbreviation"]] = (stats["winPercent"], stats["gamesBehind"])
    _, conferences = map_standings(raw)
    for conference in conferences:
        for entry in conference.entries:
            pct, gb = upstream[entry.team.abbreviation]
            assert entry.win_pct == pytest.approx(pct, abs=0.0006), entry.team.abbreviation
            assert entry.games_behind == pytest.approx(gb), entry.team.abbreviation


def test_standings_survive_garbage():
    assert map_standings({}) == (None, [])
    _, conferences = map_standings(
        {"children": [{"name": "Eastern Conference", "standings": {"entries": [None, {}]}}]}
    )
    assert conferences[0].entries == []


# ------------------------------------------------------------------- calculations


def _team(abbr: str) -> TeamRef:
    return TeamRef(id=abbr, abbreviation=abbr, name=abbr, display_name=abbr)


def test_win_pct():
    assert win_pct(16, 4) == 0.8
    assert win_pct(2, 1) == 0.667
    assert win_pct(0, 0) is None


@pytest.mark.parametrize(
    ("record", "leader", "expected"),
    [((16, 4), (16, 4), 0.0), ((15, 4), (16, 4), 0.5), ((12, 6), (16, 4), 3.0), ((2, 18), (16, 4), 14.0)],
)
def test_games_behind(record, leader, expected):
    assert games_behind(*record, *leader) == expected


def test_rank_falls_back_to_record_without_seeds():
    entries = [
        StandingsEntry(team=_team("B"), wins=10, losses=10),
        StandingsEntry(team=_team("A"), wins=15, losses=5),
        StandingsEntry(team=_team("C"), wins=15, losses=6),
    ]
    ranked = rank(entries)
    assert [e.team.abbreviation for e in ranked] == ["A", "C", "B"]
    assert [e.games_behind for e in ranked] == [0.0, 0.5, 5.0]


def test_rank_ignores_duplicate_seeds():
    entries = [
        StandingsEntry(team=_team("X"), wins=1, losses=9, seed=1),
        StandingsEntry(team=_team("Y"), wins=9, losses=1, seed=1),
    ]
    assert [e.team.abbreviation for e in rank(entries)] == ["Y", "X"]
    assert rank([]) == []


# ------------------------------------------------------------------------- search


def test_player_search():
    hits = map_player_search(load_fixture("search_players"))
    assert [h.name for h in hits][:2] == ["LeBron James", "Yaxel Lendeborg"]
    lebron = hits[0]
    assert lebron.team is not None and lebron.team.abbreviation == "PHI"
    assert lebron.position == "F"
    assert lebron.headshot and "w=160" in lebron.headshot
    assert lebron.active is True


def test_player_search_skips_non_players_and_garbage():
    raw = {"items": [{"id": "1", "type": "team", "displayName": "Knicks"}, {"type": "player"}, None, "x"]}
    assert map_player_search(raw) == []
    assert map_player_search(None) == []


def test_placeholder_positions_are_dropped():
    raw = {
        "items": [
            {"id": "9", "type": "player", "displayName": "Free Agent", "position": {"abbreviation": "NA"}}
        ]
    }
    hit = map_player_search(raw)[0]
    assert hit.position is None and hit.team is None
