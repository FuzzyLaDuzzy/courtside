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
    Matchup,
    PlayerDetail,
    PlayerGame,
    PlayerOverview,
    PlayerSeasons,
    Scoreboard,
    SearchResults,
    SeasonSimInput,
    SimPlayer,
    Standings,
    TeamDetail,
    TeamList,
    TeamOverview,
    TeamSeason,
)
from app.providers.base import NotFound, StatsProvider
from app.sim.matchup import build_matchup
from app.sim.season import build_season_input
from app.timeutil import league_today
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

    async def team_overview(self, team_id: str) -> CacheResult[TeamOverview]:
        async def load() -> tuple[TeamOverview, int]:
            return await self.provider.team_overview(team_id), self.settings.ttl_roster

        return await self.cache.get_or_load(self._key("team", team_id), load)

    async def team(self, team_id: str) -> CacheResult[TeamDetail]:
        async def load_schedule() -> tuple[list[GameSummary], int]:
            games = await self.provider.team_schedule(team_id)
            return games, self.schedule_ttl(games)

        overview, schedule = await asyncio.gather(
            self.team_overview(team_id),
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

    # ------------------------------------------------------------- simulations

    async def season_sim(self) -> CacheResult[SeasonSimInput]:
        """Records, team ratings and the remaining schedule (the browser runs the simulation)."""

        async def load() -> tuple[SeasonSimInput, int]:
            calendar, standings = await asyncio.gather(self.calendar(), self.standings())
            months = sorted({day[:6] for day in calendar.value.dates})
            games = await self.provider.season_games(months)
            return build_season_input(standings.value, games, self._now()), self.settings.ttl_sim

        return await self.cache.get_or_load(self._key("season-sim"), load)

    async def matchup(self, away_id: str, home_id: str) -> CacheResult[Matchup]:
        async def load_team_stats() -> tuple[Any, int]:
            return await self.provider.team_season_stats(), self.settings.ttl_season

        team_stats, player_stats, teams, standings = await asyncio.gather(
            self.cache.get_or_load(self._key("team-stats"), load_team_stats),
            self.players_by_team(),
            self.teams(),
            self.standings(),
        )
        # Rosters only add today's injuries; the simulation works without them.
        overviews = await asyncio.gather(
            self.team_overview(away_id), self.team_overview(home_id), return_exceptions=True
        )
        rosters = {
            team_id: result.value.roster
            for team_id, result in zip((away_id, home_id), overviews, strict=True)
            if isinstance(result, CacheResult)
        }
        matchup = build_matchup(
            away_id,
            home_id,
            teams.value.teams,
            team_stats.value,
            player_stats.value,
            standings.value,
            rosters,
        )
        return _merge(matchup, team_stats, player_stats, teams, standings)

    # ---------------------------------------------------------------- history

    def current_season(self) -> int:
        """The year the current season ends (2027 for 2026-27). A new season starts in July."""
        today = league_today(self._now())
        year, month = int(today[:4]), int(today[4:6])
        return year + 1 if month >= 7 else year

    async def player_seasons(self, player_id: str) -> CacheResult[PlayerSeasons]:
        async def load() -> tuple[PlayerSeasons, int]:
            return await self.provider.player_seasons(player_id), self.settings.ttl_season

        return await self.cache.get_or_load(self._key("career", player_id), load)

    async def players_by_team(self, season: int | None = None) -> CacheResult[dict[str, list[SimPlayer]]]:
        """Every player's per-game averages by team: this season (one feed shared with the
        matchup sim, refreshed every few hours) or a finished one (kept for a week)."""
        if season is None or season == self.current_season():

            async def load_current() -> tuple[dict[str, list[SimPlayer]], int]:
                return await self.provider.player_season_stats(), self.settings.ttl_season

            return await self.cache.get_or_load(self._key("player-stats"), load_current)

        async def load_past() -> tuple[dict[str, list[SimPlayer]], int]:
            return await self.provider.season_players(season), self.settings.ttl_history

        return await self.cache.get_or_load(self._key("season-players", str(season)), load_past)

    async def team_season(self, team_id: str, season: int) -> CacheResult[TeamSeason]:
        current = self.current_season()
        if season > current:
            raise NotFound(f"The {season} season hasn't started")
        ttl = self.settings.ttl_season if season == current else self.settings.ttl_history

        async def load_record() -> tuple[str | None, int]:
            return await self.provider.team_record(season, team_id), ttl

        players, record, teams = await asyncio.gather(
            self.players_by_team(season),
            self.cache.get_or_load(self._key("record", str(season), team_id), load_record),
            self.teams(),
        )
        team = next((t for t in teams.value.teams if t.id == team_id), None)
        if team is None:
            raise NotFound(f"No team {team_id}")
        roster = sorted(players.value.get(team_id, []), key=lambda p: p.games * p.minutes, reverse=True)
        label = f"{season - 1}-{season % 100:02d}"
        value = TeamSeason(season=season, label=label, team=team, record=record.value, players=roster)
        return _merge(value, players, record, teams)


def _merge[T](value: T, *parts: CacheResult[Any]) -> CacheResult[T]:
    """Combine several cached parts: the most pessimistic status, the shortest TTL."""
    statuses = {part.status for part in parts}
    status = "stale" if "stale" in statuses else "miss" if "miss" in statuses else "hit"
    return CacheResult(value, status, min(part.ttl for part in parts))
