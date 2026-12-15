"""Golden files: the server's JSON for recorded ESPN responses, for the app's own mappers to match.

The app reads ESPN directly for its everyday screens (frontend/src/espn). Each case here runs a
server mapper on one or more fixtures and writes the result exactly as the API sends it; the
frontend tests run the TypeScript mapper on the same fixtures and must get the same JSON.

Regenerate after changing a mapper: ``python -m tests.espn_golden`` (in backend/).
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any

from pydantic_core import to_jsonable_python

from app.models import Standings
from app.providers.espn import athletes, boxscore, history, leaders, mappers, sim, teams
from app.sim.backtest import build_backtest
from app.sim.season import build_season_input, point_margins

FIXTURES = Path(__file__).parent / "fixtures"
GOLDEN_DIR = Path(__file__).resolve().parents[2] / "frontend" / "src" / "espn" / "golden"


@dataclass(frozen=True)
class Case:
    name: str
    fixtures: tuple[str, ...]
    mapper: str
    args: tuple[str, ...] = ()


def _standings(raw: Any) -> Standings:
    season, conferences = teams.map_standings(raw)
    return Standings(season=season, conferences=conferences)


def _past_season_games(raw: Any, season: str) -> dict[str, Any]:
    return {
        "regular": sim.map_season_games(raw, season=int(season)),
        "postseason": sim.map_season_games(raw, (3,), int(season)),
    }


def _season_input(scoreboard: Any, standings: Any, last: Any, divisions: Any, now: str) -> Any:
    """The whole odds input, as the server assembles it (one recorded season, a fixed clock)."""
    return build_season_input(
        _standings(standings),
        sim.map_season_games(scoreboard),
        datetime.fromisoformat(now),
        point_margins(_standings(last)),
        teams.map_divisions(divisions),
    )


def _backtest(scoreboard: Any, standings: Any, before: Any, divisions: Any, season: str, now: str) -> Any:
    """Last season replayed, as the server assembles it (one recorded season, a fixed clock)."""
    games = _past_season_games(scoreboard, season)
    return build_backtest(
        int(season),
        games["regular"],
        games["postseason"],
        _standings(standings),
        point_margins(_standings(before)),
        teams.map_divisions(divisions),
        datetime.fromisoformat(now),
    )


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
    "season_games": sim.map_season_games,
    "past_season_games": _past_season_games,
    "divisions": teams.map_divisions,
    "season_input": _season_input,
    "backtest": _backtest,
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
    Case("season_games", ("scoreboard_season",), "season_games"),
    Case("past_season_games", ("scoreboard_season_2026",), "past_season_games", ("2026",)),
    Case("divisions", ("standings_divisions",), "divisions"),
    Case(
        "season_input",
        ("scoreboard_season", "standings", "standings_2026", "standings_divisions"),
        "season_input",
        ("2026-11-28T17:00:00+00:00",),
    ),
    Case(
        "backtest",
        ("scoreboard_season_2026", "standings", "standings_2025", "standings_divisions"),
        "backtest",
        ("2026", "2026-11-28T17:00:00+00:00"),
    ),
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
