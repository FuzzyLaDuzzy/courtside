"""Glue between routes, the cache, and the active provider."""

from __future__ import annotations

import asyncio
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any

from app.cache import CacheResult, TTLCache
from app.config import Settings
from app.models import (
    Calendar,
    GameDetail,
    GameSummary,
    LeagueLeaders,
    PlayerDetail,
    PlayerGame,
    PlayerOverview,
    Scoreboard,
    SearchResults,
    Standings,
    TeamDetail,
    TeamList,
    TeamOverview,
)
from app.providers.base import StatsProvider
from app.ttl import game_ttl, scoreboard_ttl


class StatsService:
    def __init__(
        self,
        provider: StatsProvider,
        cache: TTLCache,
        settings: Settings,
        now: Callable[[], datetime] = lambda: datetime.now(UTC),
    ) -> None:
        self.provider = provider
        self.cache = cache
        self.settings = settings
        self._now = now

    def _key(self, *parts: str) -> str:
        return ":".join((self.provider.name, *parts))

    async def scoreboard(self, date: str) -> CacheResult[Scoreboard]:
        async def load() -> tuple[Scoreboard, int]:
            board = await self.provider.scoreboard(date)
            return board, scoreboard_ttl(board.games, self._now(), self.settings)

        return await self.cache.get_or_load(self._key("scoreboard", date), load)

    async def calendar(self) -> CacheResult[Calendar]:
        async def load() -> tuple[Calendar, int]:
            return await self.provider.calendar(), self.settings.ttl_calendar

        return await self.cache.get_or_load(self._key("calendar"), load)

    async def game(self, game_id: str) -> CacheResult[GameDetail]:
        async def load() -> tuple[GameDetail, int]:
            detail = await self.provider.game(game_id)
            return detail, game_ttl(detail.game.status, detail.game.date, self._now(), self.settings)

        return await self.cache.get_or_load(self._key("game", game_id), load)

    async def player(self, player_id: str) -> CacheResult[PlayerDetail]:
        """Bio and averages (6h) and the game log (30 min) are cached separately, then merged."""

        async def load_overview() -> tuple[PlayerOverview, int]:
            return await self.provider.player_overview(player_id), self.settings.ttl_season

        async def load_games() -> tuple[list[PlayerGame], int]:
            return await self.provider.player_games(player_id), self.settings.ttl_gamelog

        overview, games = await asyncio.gather(
            self.cache.get_or_load(self._key("player", player_id), load_overview),
            self.cache.get_or_load(self._key("gamelog", player_id), load_games),
        )
        detail = PlayerDetail(**dict(overview.value), games=games.value)
        return _merge(detail, overview, games)

    async def teams(self) -> CacheResult[TeamList]:
        async def load() -> tuple[TeamList, int]:
            return TeamList(teams=await self.provider.teams()), self.settings.ttl_teams

        return await self.cache.get_or_load(self._key("teams"), load)

    def schedule_ttl(self, games: list[GameSummary]) -> int:
        """Refresh fast while the team plays or is about to; otherwise every ttl_schedule."""
        live = [g for g in games if g.status.state == "in"]
        upcoming = next((g for g in games if g.status.state == "pre"), None)
        relevant = live + ([upcoming] if upcoming else [])
        if not relevant:
            return self.settings.ttl_schedule
        return min(self.settings.ttl_schedule, scoreboard_ttl(relevant, self._now(), self.settings))

    async def team(self, team_id: str) -> CacheResult[TeamDetail]:
        async def load_overview() -> tuple[TeamOverview, int]:
            return await self.provider.team_overview(team_id), self.settings.ttl_roster

        async def load_schedule() -> tuple[list[GameSummary], int]:
            games = await self.provider.team_schedule(team_id)
            return games, self.schedule_ttl(games)

        overview, schedule = await asyncio.gather(
            self.cache.get_or_load(self._key("team", team_id), load_overview),
            self.cache.get_or_load(self._key("schedule", team_id), load_schedule),
        )
        games = schedule.value
        finished = [g for g in games if g.status.state == "post"]
        coming = [g for g in games if g.status.state in ("in", "pre", "postponed")]
        detail = TeamDetail(**dict(overview.value), last_games=finished[-5:][::-1], next_games=coming[:5])
        return _merge(detail, overview, schedule)

    async def leaders(self) -> CacheResult[LeagueLeaders]:
        async def load() -> tuple[LeagueLeaders, int]:
            return await self.provider.leaders(), self.settings.ttl_season

        return await self.cache.get_or_load(self._key("leaders"), load)

    async def standings(self) -> CacheResult[Standings]:
        async def load() -> tuple[Standings, int]:
            return await self.provider.standings(), self.settings.ttl_standings

        return await self.cache.get_or_load(self._key("standings"), load)

    async def search(self, query: str) -> CacheResult[SearchResults]:
        normalized = " ".join(query.lower().split())

        async def load() -> tuple[SearchResults, int]:
            players = await self.provider.search_players(normalized)
            return SearchResults(query=normalized, players=players), self.settings.ttl_search

        return await self.cache.get_or_load(self._key("search", normalized), load)


def _merge[T](value: T, *parts: CacheResult[Any]) -> CacheResult[T]:
    """Combine several cached parts: the most pessimistic status, the shortest TTL."""
    statuses = {part.status for part in parts}
    status = "stale" if "stale" in statuses else "miss" if "miss" in statuses else "hit"
    return CacheResult(value, status, min(part.ttl for part in parts))
