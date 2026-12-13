"""Glue between routes, the cache, and the active provider."""

from __future__ import annotations

import asyncio
import logging
import time
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any

from app.cache import CacheResult, TTLCache
from app.config import Settings
from app.models import (
    Backtest,
    Calendar,
    DayRatings,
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
    TeamSchedule,
    TeamSeason,
)
from app.providers.base import NotFound, StatsProvider
from app.sim.backtest import build_backtest
from app.sim.matchup import build_matchup
from app.sim.roster import team_split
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

    async def ratings(self, date: str) -> CacheResult[DayRatings]:
        """How exciting each started game of a day is, from each game's play-by-play (cached per game)."""
        board = await self.scoreboard(date)
        started = [g for g in board.value.games if g.status.state in ("in", "post")]
        results = await asyncio.gather(*(self.game(g.id) for g in started), return_exceptions=True)
        loaded = [r for r in results if not isinstance(r, BaseException)]
        ratings = [r.value.rating for r in loaded if r.value.rating]
        return _merge(DayRatings(date=date, games=ratings), board, *loaded)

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

    async def _schedule(self, team_id: str) -> CacheResult[list[GameSummary]]:
        """The team's whole season, shared by the team page and its schedule."""

        async def load() -> tuple[list[GameSummary], int]:
            games = await self.provider.team_schedule(team_id)
            return games, self.schedule_ttl(games)

        return await self.cache.get_or_load(self._key("schedule", team_id), load)

    async def team(self, team_id: str) -> CacheResult[TeamDetail]:
        overview, schedule = await asyncio.gather(self.team_overview(team_id), self._schedule(team_id))
        games = schedule.value
        finished = [g for g in games if g.status.state == "post"]
        coming = [g for g in games if g.status.state in ("in", "pre", "postponed")]
        detail = TeamDetail(**dict(overview.value), last_games=finished[-5:][::-1], next_games=coming[:5])
        return _merge(detail, overview, schedule)

    async def team_schedule(self, team_id: str) -> CacheResult[TeamSchedule]:
        overview, schedule = await asyncio.gather(self.team_overview(team_id), self._schedule(team_id))
        return _merge(TeamSchedule(team=overview.value.team, games=schedule.value), overview, schedule)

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
            calendar, standings, margins, divisions = await asyncio.gather(
                self.calendar(),
                self.standings(),
                self.last_season_margins(),
                self.divisions(),
                return_exceptions=True,
            )
            if isinstance(calendar, BaseException):
                raise calendar
            if isinstance(standings, BaseException):
                raise standings
            months = sorted({day[:6] for day in calendar.value.dates})
            games = await self.provider.season_games(months)
            # Last season only sharpens early-season ratings; never fail without it.
            last = {} if isinstance(margins, BaseException) else margins.value
            # Without divisions the tiebreakers simply skip the division steps.
            groups = {} if isinstance(divisions, BaseException) else divisions.value
            value = build_season_input(standings.value, games, self._now(), last, groups)
            return value, self.settings.ttl_sim

        return await self.cache.get_or_load(self._key("season-sim"), load)

    async def divisions(self) -> CacheResult[dict[str, str]]:
        async def load() -> tuple[dict[str, str], int]:
            return await self.provider.divisions(), self.settings.ttl_teams

        return await self.cache.get_or_load(self._key("divisions"), load)

    async def last_season_margins(self) -> CacheResult[dict[str, float]]:
        """Each team's average point margin last season (team id -> points per game)."""
        return await self.season_margins(self.current_season() - 1)

    async def season_margins(self, season: int) -> CacheResult[dict[str, float]]:
        """Each team's average point margin in a finished season (team id -> points per game)."""

        async def load() -> tuple[dict[str, float], int]:
            standings = await self.provider.standings(season)
            margins: dict[str, float] = {}
            for conference in standings.conferences:
                for entry in conference.entries:
                    margin = entry.differential
                    if margin is None and entry.points_for is not None and entry.points_against is not None:
                        margin = entry.points_for - entry.points_against
                    if margin is not None:
                        margins[entry.team.id] = margin
            return margins, self.settings.ttl_history

        return await self.cache.get_or_load(self._key("margins", str(season)), load)

    async def backtest(self) -> CacheResult[Backtest]:
        """Last season replayed through the model (cached for a week: it doesn't change)."""
        season = self.current_season() - 1

        async def load() -> tuple[Backtest, int]:
            (regular, postseason), standings, margins, divisions = await asyncio.gather(
                self.provider.past_season_games(season),
                self.standings(),
                self.season_margins(season - 1),
                self.divisions(),
            )
            # Several seconds of pure computation: keep it off the event loop.
            value = await asyncio.to_thread(
                build_backtest,
                season,
                regular,
                postseason,
                standings.value,
                margins.value,
                divisions.value,
                self._now(),
            )
            return value, self.settings.ttl_history

        return await self.cache.get_or_load(self._key("backtest", str(season)), load)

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

    async def _with_team_splits(self, players: list[SimPlayer], season: int, team_id: str) -> list[SimPlayer]:
        """Swap traded players' combined lines for their numbers with this team (from their
        career pages, which are cached and shared with the player screen)."""
        traded = [p for p in players if p.traded]
        careers = await asyncio.gather(*(self.player_seasons(p.id) for p in traded), return_exceptions=True)
        splits = {
            p.id: team_split(p, career.value.regular, season, team_id)
            for p, career in zip(traded, careers, strict=True)
            if isinstance(career, CacheResult)
        }
        return [splits.get(p.id, p) for p in players]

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
        roster = await self._with_team_splits(players.value.get(team_id, []), season, team_id)
        roster.sort(key=lambda p: p.games * p.minutes, reverse=True)
        label = f"{season - 1}-{season % 100:02d}"
        value = TeamSeason(season=season, label=label, team=team, record=record.value, players=roster)
        return _merge(value, players, record, teams)

    async def warm(self) -> None:
        """Fill the cache with the slow, shared data (one item at a time, to keep memory low)."""
        await asyncio.sleep(self.settings.warm_delay)
        log = logging.getLogger(__name__)
        steps = {
            "season schedule": self.season_sim,
            "player stats": self.players_by_team,
            "team list": self.teams,
            "standings": self.standings,
        }
        for name, load in steps.items():
            started = time.perf_counter()
            try:
                await load()
            except Exception as exc:  # a failed warm-up only means the first visitor waits
                log.warning("Cache warm-up: %s failed (%s)", name, exc.__class__.__name__)
            else:
                log.info("Cache warm-up: %s ready in %.1fs", name, time.perf_counter() - started)


def _merge[T](value: T, *parts: CacheResult[Any]) -> CacheResult[T]:
    """Combine several cached parts: the most pessimistic status, the shortest TTL."""
    statuses = {part.status for part in parts}
    status = "stale" if "stale" in statuses else "miss" if "miss" in statuses else "hit"
    return CacheResult(value, status, min(part.ttl for part in parts))
