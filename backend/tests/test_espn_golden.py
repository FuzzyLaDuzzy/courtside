"""The app reads ESPN itself for some screens: its TypeScript copy of the mappers must give
exactly what the server gives. The golden files pin the server's side of that promise."""

import json

from tests import espn_golden


def test_golden_files_are_current():
    for case in espn_golden.CASES:
        path = espn_golden.GOLDEN_DIR / f"{case.name}.json"
        assert path.is_file(), f"{path.name} is missing: run `python -m tests.espn_golden` in backend/"
        assert json.loads(path.read_text(encoding="utf-8")) == espn_golden.render(case), (
            f"{path.name} is out of date: run `python -m tests.espn_golden` in backend/"
        )


def test_no_stray_golden_files():
    names = {path.stem for path in espn_golden.GOLDEN_DIR.glob("*.json")}
    assert names == {case.name for case in espn_golden.CASES}
