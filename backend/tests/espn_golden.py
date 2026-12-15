"""Golden files: the server's JSON for recorded ESPN responses, for the app's own mappers to match.

The app reads ESPN directly for its everyday screens (frontend/src/espn). Each case here runs a
server mapper on a fixture and writes the result exactly as the API sends it; the frontend tests
run the TypeScript mapper on the same fixture and must get the same JSON.

Regenerate after changing a mapper: ``python -m tests.espn_golden`` (in backend/).
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from app.providers.espn import boxscore, mappers

FIXTURES = Path(__file__).parent / "fixtures"
GOLDEN_DIR = Path(__file__).resolve().parents[2] / "frontend" / "src" / "espn" / "golden"


@dataclass(frozen=True)
class Case:
    name: str
    fixture: str
    mapper: str
    args: tuple[str, ...] = ()


MAPPERS = {
    "scoreboard": mappers.map_scoreboard,
    "calendar": mappers.map_calendar,
    "game": boxscore.map_game_detail,
}

# The dates are the league days of each fixture's games.
CASES = [
    Case("scoreboard_final", "scoreboard_final", "scoreboard", ("20261127",)),
    Case("scoreboard_live", "scoreboard_live", "scoreboard", ("20261127",)),
    Case("scoreboard_pre", "scoreboard_pre", "scoreboard", ("20261128",)),
    Case("calendar", "scoreboard_live", "calendar"),
    Case("game_final", "summary_final", "game"),
    Case("game_live", "summary_live", "game"),
    Case("game_pre", "summary_pre", "game"),
]


def render(case: Case) -> dict[str, Any]:
    raw = json.loads((FIXTURES / f"{case.fixture}.json").read_text(encoding="utf-8"))
    model = MAPPERS[case.mapper](raw, *case.args)
    return {
        "fixture": case.fixture,
        "mapper": case.mapper,
        "args": list(case.args),
        "output": model.model_dump(mode="json", by_alias=True),
    }


def main() -> None:
    GOLDEN_DIR.mkdir(parents=True, exist_ok=True)
    for case in CASES:
        text = json.dumps(render(case), indent=2, ensure_ascii=False) + "\n"
        (GOLDEN_DIR / f"{case.name}.json").write_text(text, encoding="utf-8", newline="\n")
        print(f"wrote {case.name}.json")


if __name__ == "__main__":
    main()
