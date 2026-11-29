from datetime import UTC, datetime

import pytest

from app.parse import dicts, dig, split_made_attempted, to_color, to_datetime, to_float, to_int, to_str


def test_dig_walks_dicts_and_lists():
    data = {"a": [{"b": 1}, {"b": 2}]}
    assert dig(data, "a", 1, "b") == 2
    assert dig(data, "a", -1, "b") == 2


@pytest.mark.parametrize(
    "path",
    [("missing",), ("a", 5, "b"), ("a", "b"), ("a", 0, "b", "c")],
)
def test_dig_returns_default_for_bad_paths(path):
    assert dig({"a": [{"b": 1}]}, *path, default="x") == "x"


def test_dig_treats_null_as_missing():
    assert dig({"a": None}, "a", default=0) == 0


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("105", 105),
        (105.0, 105),
        ("+3", 3),
        ("-7", -7),
        ("43.6%", 44),
        ({"value": 100.0, "displayValue": "100"}, 100),
        ({"displayValue": "88"}, 88),
        ("", None),
        ("--", None),
        (None, None),
        (True, None),
        ([], None),
    ],
)
def test_to_int(value, expected):
    assert to_int(value) == expected


def test_to_float_handles_commas():
    assert to_float("19,812") == 19812.0


def test_to_str_rejects_containers_and_blank():
    assert to_str({"a": 1}) is None
    assert to_str("   ") is None
    assert to_str(18) == "18"


@pytest.mark.parametrize(
    ("value", "expected"),
    [("1d428a", "#1d428a"), ("#F58426", "#f58426"), ("red", None), ("", None), (None, None), ("12345", None)],
)
def test_to_color(value, expected):
    assert to_color(value) == expected


def test_to_datetime_parses_espn_minutes_only_format():
    assert to_datetime("2026-11-28T22:00Z") == datetime(2026, 11, 28, 22, 0, tzinfo=UTC)
    assert to_datetime("2026-11-28T00:00:00.000+00:00") == datetime(2026, 11, 28, tzinfo=UTC)
    assert to_datetime("not a date") is None
    assert to_datetime(None) is None


def test_split_made_attempted():
    assert split_made_attempted("39-90") == (39, 90)
    assert split_made_attempted("") == (None, None)
    assert split_made_attempted(None) == (None, None)


def test_dicts_drops_non_dict_items():
    assert dicts([{"a": 1}, None, "x", {"b": 2}]) == [{"a": 1}, {"b": 2}]
    assert dicts("nope") == []
