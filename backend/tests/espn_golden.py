"""Golden files: the server's JSON for recorded ESPN responses, for the app's own mappers to match.

The app reads ESPN directly for its everyday screens (frontend/src/espn). Each case here runs a
server mapper on one or more fixtures and writes the result exactly as the API sends it; the
frontend tests run the TypeScript mapper on the same fixtures and must get the same JSON.

Regenerate after changing a mapper: ``python -m tests.espn_golden`` (in backend/).
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from pydantic_core import to_jsonable_python

from app.providers.espn import athletes, boxscore, history, leaders, mappers, sim, teams

FIXTURES = Path(__file__).parent / "fixtures"
GOLDEN_DIR = Path(__file__).resolve().parents[2] / "frontend" / "src" / "espn" / "golden"


@dataclass(frozen=True)
class Case:
    name: str
    fixtures: tuple[str, ...]
    mapper: str
    args: tuple[str, ...] = ()


MAPPERS = {
    "scoreboard": mappers.map_scoreboard,
    "calendar": mappers.map_calendar,
    "game": boxscore.map_game_detail,
    "team_overview": teams.map_team_overview,
    "schedule": teams.map_schedule,
    "standings": teams.map_standings,
    "search": teams.map_player_search,
    "player_overview": athletes.map_overview,
    "gamelog": athletes.map_gamelog,
    "leaders": leaders.map_leaders,
    "teams": teams.map_team_list,
    "career": history.map_career,
    "record": history.map_record,
    "team_stats": sim.map_team_season_stats,
    "player_stats": sim.map_player_season_stats,
}

# The dates are the league days of each fixture's games.
CASES = [
    Case("scoreboard_final", ("scoreboard_final",), "scoreboard", ("20261127",)),
    Case("scoreboard_live", ("scoreboard_live",), "scoreboard", ("20261127",)),
    Case("scoreboard_pre", ("scoreboard_pre",), "scoreboard", ("20261128",)),
    Case("calendar", ("scoreboard_live",), "calendar"),
    Case("game_final", ("summary_final",), "game"),
    Case("game_live", ("summary_live",), "game"),
    Case("game_pre", ("summary_pre",), "game"),
    Case("team_overview", ("team", "team_roster"), "team_overview"),
    Case("team_schedule", ("team_schedule",), "schedule"),
    Case("standings", ("standings",), "standings"),
    Case("search", ("search_players",), "search"),
    Case("player_overview", ("athlete", "athlete_overview"), "player_overview"),
    Case("player_gamelog", ("athlete_gamelog",), "gamelog"),
    Case("leaders", ("leaders",), "leaders"),
    Case("teams", ("teams",), "teams"),
    Case("career", ("athlete_stats",), "career"),
    Case("career_playoffs", ("athlete_stats_playoffs",), "career"),
    Case("team_record", ("team_record_2026",), "record"),
    Case("team_stats", ("team_stats",), "team_stats"),
    Case("player_stats", ("player_stats",), "player_stats"),
    Case("player_stats_2026", ("player_stats_2026",), "player_stats"),
]


def render(case: Case) -> dict[str, Any]:
    raws = [json.loads((FIXTURES / f"{name}.json").read_text(encoding="utf-8")) for name in case.fixtures]
    result = MAPPERS[case.mapper](*raws, *case.args)
    return {
        "fixtures": list(case.fixtures),
        "mapper": case.mapper,
        "args": list(case.args),
        # Models as the API writes them; lists and tuples of them as JSON arrays.
        "output": to_jsonable_python(result, by_alias=True),
    }


def main() -> None:
    GOLDEN_DIR.mkdir(parents=True, exist_ok=True)
    for case in CASES:
        text = json.dumps(render(case), indent=2, ensure_ascii=False) + "\n"
        (GOLDEN_DIR / f"{case.name}.json").write_text(text, encoding="utf-8", newline="\n")
        print(f"wrote {case.name}.json")


if __name__ == "__main__":
    main()
