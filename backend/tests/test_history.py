from datetime import UTC, datetime
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.cache import TTLCache
from app.config import Settings
from app.main import create_app
from app.providers.espn.history import map_career, map_record
from app.service import StatsService
from tests.conftest import load_fixture

FIXTURES = str(Path(__file__).parent / "fixtures")


def test_career_by_season_newest_first():
    career = map_career(load_fixture("athlete_stats"))
    seasons = career.seasons
    assert [s.season for s in seasons] == sorted((s.season for s in seasons), reverse=True)
    latest = seasons[0]
    assert latest.label == "2026-27" and latest.team is not None and latest.team.abbreviation == "NY"
    assert latest.games == 19 and latest.points == pytest.approx(26.2)
    assert latest.fg_pct == pytest.approx(42.7) and latest.ft_pct == pytest.approx(81.3)
    rookie = seasons[-1]
    assert rookie.label == "2018-19" and rookie.team is not None and rookie.team.abbreviation == "DAL"
    assert career.career is not None and career.career.games == 580 and career.career.label == "Career"

    playoffs = map_career(load_fixture("athlete_stats_playoffs"))
    assert playoffs.seasons and all(s.games > 0 for s in playoffs.seasons)


def test_traded_season_has_team_rows_and_a_total():
    names = ["gamesPlayed", "avgPoints"]
    raw = {
        "teams": {
            "houston-rockets": {"id": "10", "abbreviation": "HOU", "displayName": "Houston Rockets"},
            "brooklyn-nets": {"id": "17", "abbreviation": "BKN", "displayName": "Brooklyn Nets"},
        },
        "categories": [
            {
                "name": "averages",
                "names": names,
                "totals": ["44", "24.6"],
                "statistics": [
                    {
                        "season": {"year": 2021, "displayName": "2020-21"},
                        "teamSlug": "houston-rockets",
                        "stats": ["8", "24.8"],
                    },
                    {
                        "season": {"year": 2021, "displayName": "2020-21"},
                        "teamSlug": "brooklyn-nets",
                        "stats": ["36", "24.6"],
                    },
                    {
                        "season": {"year": 2021, "displayName": "2020-21"},
                        "teamSlug": "2020-21 Totals",
                        "stats": ["44", "24.6"],
                    },
                ],
            }
        ],
    }
    rows = map_career(raw).seasons
    assert [(r.team.abbreviation if r.team else None, r.total, r.games) for r in rows] == [
        ("HOU", False, 8),
        ("BKN", False, 36),
        (None, True, 44),
    ]


def test_empty_career():
    career = map_career({})
    assert career.seasons == [] and career.career is None


def test_record():
    assert map_record(load_fixture("team_record_2026")) == "53-29"
    assert map_record({"items": []}) is None


@pytest.mark.parametrize(
    ("now", "season"),
    [
        (datetime(2026, 11, 29, 18, tzinfo=UTC), 2027),
        (datetime(2027, 4, 1, 18, tzinfo=UTC), 2027),
        (datetime(2027, 7, 2, 18, tzinfo=UTC), 2028),
    ],
)
def test_current_season(now, season):
    service = StatsService(
        provider=None, cache=TTLCache(), settings=Settings(_env_file=None), now=lambda: now
    )  # type: ignore[arg-type]
    assert service.current_season() == season


@pytest.fixture
def api():
    with TestClient(create_app(Settings(_env_file=None, fixtures_dir=FIXTURES))) as client:
        yield client


def test_player_seasons_endpoint(api):
    body = api.get("/api/players/3934672/seasons").json()
    assert body["regular"]["seasons"][0]["label"] == "2026-27"
    assert body["regular"]["seasons"][0]["fgPct"] == pytest.approx(42.7)
    assert body["regular"]["career"]["games"] == 580
    assert len(body["playoffs"]["seasons"]) > 0
    # No stats (a rookie yet to play, or an unknown id): an empty career, not an error.
    unknown = api.get("/api/players/1/seasons").json()
    assert unknown["regular"]["seasons"] == [] and unknown["regular"]["career"] is None


def test_team_season_endpoint(api):
    response = api.get("/api/teams/18/seasons/2026")
    assert response.status_code == 200
    body = response.json()
    assert body["label"] == "2025-26" and body["record"] == "53-29"
    assert body["team"]["abbreviation"] == "NY"
    names = [p["name"] for p in body["players"]]
    assert "Jalen Brunson" in names and "Karl-Anthony Towns" in names
    assert all(p["games"] > 0 for p in body["players"])
    # Most games x minutes first.
    weights = [p["games"] * p["minutes"] for p in body["players"]]
    assert weights == sorted(weights, reverse=True)


@pytest.mark.parametrize(
    ("path", "status"),
    [
        ("/api/teams/18/seasons/2016", 200),  # no recording: an empty roster, not an error
        ("/api/teams/18/seasons/2099", 404),  # hasn't happened
        ("/api/teams/18/seasons/1990", 422),
        ("/api/teams/99/seasons/2026", 404),
    ],
)
def test_team_season_edges(api, path, status):
    assert api.get(path).status_code == status


def test_current_season_stats_share_the_matchup_feed(api):
    # This season comes from the same cached league-wide feed as the matchup sim.
    current = api.app.state.service.current_season()
    body = api.get(f"/api/teams/18/seasons/{current}").json()
    assert body["label"] == f"{current - 1}-{current % 100:02d}"
    assert any(p["name"] == "Jalen Brunson" for p in body["players"])
    assert api.get("/api/sim/matchup", params={"away": "14", "home": "18"}).status_code == 200


def test_made_and_attempted_per_game_are_parsed():
    latest = map_career(load_fixture("athlete_stats")).seasons[0]
    assert (latest.fgm, latest.fga) == (pytest.approx(8.9), pytest.approx(20.8))
    assert latest.tpa is not None and latest.fta is not None


def test_traded_players_are_listed_with_every_team():
    from app.providers.espn.sim import map_player_season_stats

    raw = {
        "categories": [{"name": "general", "names": ["gamesPlayed", "avgMinutes"]}],
        "athletes": [
            {
                "athlete": {
                    "id": "1",
                    "displayName": "Moved Twice",
                    "teamId": "20",
                    "teams": [{"id": "17"}, {"id": "20"}],
                },
                "categories": [{"name": "general", "values": [65, 37.2]}],
            },
            {
                "athlete": {"id": "2", "displayName": "Stayed Put", "teamId": "20", "teams": [{"id": "20"}]},
                "categories": [{"name": "general", "values": [80, 30.0]}],
            },
        ],
    }
    by_team = map_player_season_stats(raw)
    finished = {p.id: p for p in by_team["20"]}
    assert finished["1"].traded and not finished["1"].left
    assert not finished["2"].traded
    earlier = by_team["17"]
    assert [p.id for p in earlier] == ["1"] and earlier[0].left


def test_team_split_uses_the_row_for_that_team():
    from app.models import CareerSplit, SeasonLine, SimPlayer, TeamRef
    from app.sim.matchup import rotation
    from app.sim.roster import team_split

    def team(team_id: str) -> TeamRef:
        return TeamRef(id=team_id, abbreviation=team_id, name=team_id, display_name=team_id)

    career = CareerSplit(
        seasons=[
            SeasonLine(
                season=2022, label="2021-22", team=team("17"), games=44, points=22.5, fgm=7.0, fga=17.0
            ),
            SeasonLine(
                season=2022, label="2021-22", team=team("20"), games=21, points=21.0, fgm=6.0, fga=15.0
            ),
            SeasonLine(season=2022, label="2021-22", total=True, games=65, points=22.0),
        ]
    )
    combined = SimPlayer(id="1", name="P", short_name="P", games=65, minutes=37, points=22.0, traded=True)
    with_nets = team_split(combined, career, 2022, "17")
    assert (with_nets.games, with_nets.points, with_nets.fga) == (44, 22.5, 17.0)
    assert team_split(combined, career, 2022, "99") is combined  # no row: unchanged
    assert team_split(combined, career, 2023, "17") is combined

    gone = combined.model_copy(update={"left": True})
    assert rotation([gone, combined], None) == [combined]  # the matchup sim uses today's roster
