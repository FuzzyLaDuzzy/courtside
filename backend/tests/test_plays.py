from app.providers.espn.boxscore import map_game_detail
from app.providers.espn.plays import map_plays
from tests.conftest import load_fixture


def test_every_play_with_text_in_game_order():
    summary = load_fixture("summary_final")
    plays = map_plays(summary)
    assert len(plays) == 226
    assert sum(p.scoring for p in plays) == 118
    assert plays[-1].text == "Jalen Brunson misses 25-foot three point pullup jump shot"

    last_basket = [p for p in plays if p.scoring][-1]
    assert (last_basket.period, last_basket.clock, last_basket.team_id) == (4, "7.2", "14")
    assert last_basket.text == "Pelle Larsson makes dunk (Davion Mitchell assists)"
    assert (last_basket.away_score, last_basket.home_score) == (108, 105)

    detail = map_game_detail(summary)
    assert detail is not None
    assert len(detail.plays) == 226


def _play(play_id: str, text: str | None, away: int | None, home: int | None, team: str | None = "18"):
    play: dict = {"id": play_id, "period": {"number": 4}, "clock": {"displayValue": "0.0"}}
    if text is not None:
        play["text"] = text
    if away is not None:
        play["awayScore"], play["homeScore"] = away, home
    if team:
        play["team"] = {"id": team}
    return play


def test_messy_plays_are_cleaned_up():
    plays = map_plays(
        {
            "plays": [
                _play("1", "Tyler Nickel bad pass\nturnover  (Davion Mitchell steals)", 41, 25),
                _play("2", None, 41, 25),  # nothing to show
                _play("3", "Davion Mitchell makes layup", None, None, team="14"),  # scores missing
                _play("4", "End of the 4th Quarter", 43, 25, team=None),
            ]
        }
    )
    assert [p.id for p in plays] == ["1", "3", "4"]
    assert plays[0].text == "Tyler Nickel bad pass turnover (Davion Mitchell steals)"
    assert (plays[1].away_score, plays[1].home_score) == (41, 25)  # the previous play's score
    assert plays[2].team_id is None
