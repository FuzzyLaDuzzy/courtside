"""An offline stand-in for :class:`EspnClient` that answers from recorded responses.

Used by the end-to-end tests and the README screenshots (``COURTSIDE_FIXTURES_DIR``):
the full stack runs exactly as in production (mapping, caching, routes) but every
"ESPN" call is served from ``backend/tests/fixtures``, so results never change.
"""

from __future__ import annotations

import contextlib
import json
import re
from collections.abc import Callable
from pathlib import Path
from typing import Any

from app.config import Settings
from app.providers.base import NotFound
from app.providers.espn.client import EspnUrls
from app.timeutil import league_today

_ID = r"(\d+)"


class FixtureEspnClient:
    def __init__(self, directory: Path, settings: Settings, today: Callable[[], str] = league_today) -> None:
        self.urls = EspnUrls(settings.espn_site_base, settings.espn_web_base, settings.espn_core_base)
        self._dir = directory
        self._today = today
        self._loaded: dict[str, Any] = {}
        site, athletes = re.escape(self.urls.site), re.escape(self.urls.athlete("X")[:-1])
        core = re.escape(self.urls.core)
        self._record_url = re.compile(rf"^{core}/seasons/{_ID}/types/2/teams/{_ID}/record$")
        self._routes: list[tuple[re.Pattern[str], Callable[..., Any]]] = [
            (re.compile(rf"^{site}/teams/{_ID}/roster$"), self._roster),
            (re.compile(rf"^{site}/teams/{_ID}/schedule$"), self._schedule),
            (re.compile(rf"^{site}/teams/{_ID}$"), self._team),
            (re.compile(rf"^{athletes}{_ID}/overview$"), lambda i, p: self._athlete(i, "athlete_overview")),
            (re.compile(rf"^{athletes}{_ID}/stats$"), self._athlete_stats),
            (re.compile(rf"^{athletes}{_ID}/gamelog$"), lambda i, p: self._athlete(i, "athlete_gamelog")),
            (re.compile(rf"^{athletes}{_ID}$"), lambda i, p: self._athlete(i, "athlete")),
        ]

    # ------------------------------------------------------------------ helpers

    def _load(self, name: str) -> Any:
        if name not in self._loaded:
            path = self._dir / f"{name}.json"
            if not path.is_file():
                raise NotFound(f"No fixture {name}")
            self._loaded[name] = json.loads(path.read_text(encoding="utf-8"))
        return self._loaded[name]

    def _team_fixture_id(self) -> str:
        return str(self._load("team")["team"]["id"])

    # ------------------------------------------------------------------- routes

    def _team(self, team_id: str, _params: dict[str, Any]) -> Any:
        if team_id != self._team_fixture_id():
            raise NotFound(f"No fixture for team {team_id}")
        return self._load("team")

    def _roster(self, team_id: str, _params: dict[str, Any]) -> Any:
        self._team(team_id, _params)
        return self._load("team_roster")

    def _schedule(self, team_id: str, params: dict[str, Any]) -> Any:
        self._team(team_id, params)
        if str(params.get("seasontype", "")) == "3":
            return {"events": []}
        return self._load("team_schedule")

    def _athlete(self, athlete_id: str, name: str) -> Any:
        if athlete_id != str(self._load("athlete")["athlete"]["id"]):
            raise NotFound(f"No fixture for athlete {athlete_id}")
        return self._load(name)

    def _scoreboard(self, params: dict[str, Any]) -> Any:
        dates = str(params.get("dates") or "")
        if len(dates) == 6:  # a whole month (YYYYMM): this season's schedule, or last season's replay
            month = f"{dates[:4]}-{dates[4:]}"
            events = []
            for name in ("scoreboard_season", "scoreboard_season_2026"):
                with contextlib.suppress(NotFound):  # no recording of that season
                    events += self._load(name).get("events", [])
            return {"events": [e for e in events if str(e.get("date", "")).startswith(month)]}
        # Today's slate has a live game; any other day shows finished games.
        return self._load("scoreboard_live" if dates == self._today() else "scoreboard_final")

    def _summary(self, params: dict[str, Any]) -> Any:
        event = str(params.get("event", ""))
        for name in ("summary_live", "summary_final", "summary_pre"):
            if str(self._load(name).get("header", {}).get("id")) == event:
                return self._load(name)
        raise NotFound(f"No fixture for game {event}")

    def _standings(self, params: dict[str, Any]) -> Any:
        if str(params.get("level")) == "3":
            return self._load("standings_divisions")
        season = params.get("season")
        if season:
            try:
                return self._load(f"standings_{int(season)}")
            except NotFound:
                pass
        return self._load("standings")

    def _athlete_stats(self, athlete_id: str, params: dict[str, Any]) -> Any:
        playoffs = str(params.get("seasontype")) == "3"
        return self._athlete(athlete_id, "athlete_stats_playoffs" if playoffs else "athlete_stats")

    def _player_stats(self, params: dict[str, Any]) -> Any:
        season = params.get("season")
        if season is None:
            return self._load("player_stats")
        try:
            return self._load(f"player_stats_{int(season)}")
        except NotFound:
            return {"athletes": [], "categories": []}  # no recording for that season

    def _team_record(self, season: str, team_id: str) -> Any:
        self._team(team_id, {})
        return self._load(f"team_record_{season}")

    def _search(self, params: dict[str, Any]) -> Any:
        query = str(params.get("query", "")).lower()
        items = [
            item
            for item in self._load("search_players").get("items", [])
            if any(word.lower().startswith(query) for word in str(item.get("displayName", "")).split())
        ]
        return {"count": len(items), "items": items}

    async def get_json(self, url: str, params: dict[str, Any] | None = None) -> Any:
        params = params or {}
        fixed = {
            self.urls.scoreboard: self._scoreboard,
            self.urls.summary: self._summary,
            self.urls.search: self._search,
            self.urls.teams: lambda _p: self._load("teams"),
            self.urls.standings: self._standings,
            self.urls.leaders: lambda _p: self._load("leaders"),
            self.urls.team_stats: lambda _p: self._load("team_stats"),
            self.urls.player_stats: self._player_stats,
        }
        if url in fixed:
            return fixed[url](params)
        record = self._record_url.match(url)
        if record:
            return self._team_record(record.group(1), record.group(2))
        for pattern, handler in self._routes:
            match = pattern.match(url)
            if match:
                return handler(match.group(1), params)
        raise NotFound(f"No fixture for {url}")
