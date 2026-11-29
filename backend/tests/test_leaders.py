import copy

import httpx

from app.providers.espn.leaders import map_leaders
from tests.conftest import load_fixture


def test_leaders_in_display_order_with_labels():
    leaders = map_leaders(load_fixture("leaders"))
    assert [c.key for c in leaders.categories] == [
        "points",
        "rebounds",
        "assists",
        "steals",
        "blocks",
        "threes",
        "fgPct",
    ]  # PER is not a category we show
    points = leaders.categories[0]
    assert (points.label, points.title) == ("PTS", "Points per game")
    assert [e.rank for e in points.leaders] == [1, 2, 3, 4, 5]


def test_leader_entry_fields():
    top = map_leaders(load_fixture("leaders")).categories[0].leaders[0]
    assert top.name == "Luka Doncic"
    assert top.team is not None and top.team.abbreviation == "LAL"
    assert top.value is not None and top.value > 30
    assert top.display_value == "36.3"
    assert top.headshot and "w=160" in top.headshot
    values = [e.value for e in map_leaders(load_fixture("leaders")).categories[0].leaders]
    assert values == sorted(values, reverse=True)


def test_leaders_survive_garbage():
    assert map_leaders({}).categories == []
    raw = copy.deepcopy(load_fixture("leaders"))
    raw["leaders"]["categories"][0]["leaders"] = [None, {"athlete": {}}, "x"]
    leaders = map_leaders(raw)
    assert leaders.categories[0].key == "rebounds"  # the emptied category is dropped


def test_leaders_endpoint(client):
    client.mock.get("https://site.api.espn.com/apis/site/v3/sports/basketball/nba/leaders").mock(
        return_value=httpx.Response(200, json=load_fixture("leaders"))
    )
    response = client.get("/api/leaders")
    assert response.status_code == 200
    body = response.json()
    assert body["categories"][0]["leaders"][0]["displayValue"] == "36.3"
    assert response.headers["cache-control"] == "public, max-age=3600"


def test_fraction_percentages_become_0_to_100():
    raw = {
        "leaders": {
            "categories": [
                {
                    "name": "3PointPct",
                    "leaders": [
                        {"displayValue": "0.6", "value": 0.625, "athlete": {"id": "1", "displayName": "A"}},
                        {"displayValue": "48.8", "value": 48.78, "athlete": {"id": "2", "displayName": "B"}},
                    ],
                }
            ]
        }
    }
    entries = map_leaders(raw).categories[0].leaders
    assert [(e.value, e.display_value) for e in entries] == [(62.5, "62.5"), (48.78, "48.8")]
