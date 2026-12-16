from app.providers.espn.athletes import injury_label, map_injuries
from app.providers.espn.boxscore import map_game_detail
from app.providers.espn.series import map_season_series
from tests.conftest import load_fixture


def test_injury_report_from_the_summary():
    detail = map_game_detail(load_fixture("summary_final"))
    assert detail is not None
    assert [t.team_id for t in detail.injuries] == ["14", "18"]  # away (MIA) first
    knicks = detail.injuries[1].players
    assert ("M. McBride", "Out (Groin)") in [(p.name, p.injury) for p in knicks]


def test_injury_entries_without_player_or_status_are_dropped():
    report = map_injuries(
        {
            "injuries": [
                {
                    "team": {"id": "18"},
                    "injuries": [
                        {"status": "Out", "athlete": {"displayName": "No Id"}},
                        {"athlete": {"id": "1", "shortName": "N. Status"}},
                        {"status": "Day-To-Day", "athlete": {"id": "2", "shortName": "A. Player"}},
                    ],
                }
            ]
        }
    )
    assert [(p.id, p.injury) for p in report[0].players] == [("2", "Day-To-Day")]
    assert injury_label({"status": "Out"}) == "Out"
    assert injury_label({"status": "Out", "details": {"type": "Groin"}}) == "Out (Groin)"


def test_season_series_from_the_summary():
    detail = map_game_detail(load_fixture("summary_final"))
    assert detail is not None
    series = detail.series[0]
    assert series.summary == "MIA leads series 1-0"
    assert len(series.games) == 3
    first, upcoming = series.games[0], series.games[1]
    assert (first.id, first.state, first.status) == ("401909326", "post", "Final")
    assert (first.away_id, first.away_score, first.home_id, first.home_score) == ("14", 108, "18", 105)
    assert first.winner_id == "14"
    assert upcoming.state == "pre"
    assert (upcoming.away_score, upcoming.home_score, upcoming.winner_id) == (None, None, None)


def test_series_games_without_a_date_are_dropped():
    # The app formats every meeting's date: a game ESPN sends without one can't be shown.
    teams = [{"homeAway": "away", "team": {"id": "14"}}, {"homeAway": "home", "team": {"id": "18"}}]
    series = map_season_series(
        {
            "seasonseries": [
                {
                    "summary": "Series tied 0-0",
                    "events": [
                        {"id": "1", "competitors": teams},
                        {"id": "2", "date": "2027-01-05T00:30Z", "competitors": teams},
                    ],
                }
            ]
        }
    )
    assert [g.id for g in series[0].games] == ["2"]
