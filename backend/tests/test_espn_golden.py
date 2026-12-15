"""The app reads ESPN itself for some screens: its TypeScript copy of the mappers must give
exactly what the server gives. The golden files pin the server's side of that promise."""

import json
import math
from typing import Any

from tests import espn_golden

# The model check uses C's erf and log, whose last digit depends on the platform (Windows and
# Linux differ in two of its numbers). closeDeep in the app's tests allows the same.
ROUNDED = {"backtest"}


def close(actual: Any, expected: Any) -> bool:
    if isinstance(actual, float) and isinstance(expected, float):
        return math.isclose(actual, expected, rel_tol=1e-12, abs_tol=1e-12)
    if isinstance(actual, dict) and isinstance(expected, dict):
        return actual.keys() == expected.keys() and all(close(actual[k], expected[k]) for k in actual)
    if isinstance(actual, list) and isinstance(expected, list):
        return len(actual) == len(expected) and all(map(close, actual, expected))
    return actual == expected


def test_golden_files_are_current():
    for case in espn_golden.CASES:
        path = espn_golden.GOLDEN_DIR / f"{case.name}.json"
        assert path.is_file(), f"{path.name} is missing: run `python -m tests.espn_golden` in backend/"
        golden, current = json.loads(path.read_text(encoding="utf-8")), espn_golden.render(case)
        same = close(current, golden) if case.name in ROUNDED else current == golden
        assert same, f"{path.name} is out of date: run `python -m tests.espn_golden` in backend/"


def test_close_allows_only_the_last_digits():
    golden = {"games": [{"brier": 0.16367202632822375, "games": 1230}]}
    assert close({"games": [{"brier": 0.16367202632822378, "games": 1230}]}, golden)  # on Linux
    assert not close({"games": [{"brier": 0.163672026, "games": 1230}]}, golden)
    assert not close({"games": [{"brier": 0.16367202632822375, "games": 1231}]}, golden)
    assert not close({"games": [{"brier": 0.16367202632822375}]}, golden)
    assert not close({"games": []}, golden)


def test_no_stray_golden_files():
    names = {path.stem for path in espn_golden.GOLDEN_DIR.glob("*.json")}
    assert names == {case.name for case in espn_golden.CASES}
