"""ESPN implementation of :class:`app.providers.base.StatsProvider`."""

from __future__ import annotations

import asyncio

from app.models import (
    Calendar,
    GameDetail,
    GameSummary,
    LeagueLeaders,
    PlayerGame,
    PlayerHit,
    PlayerOverview,
    PlayerSeasons,
    Scoreboard,
    SeasonGame,
    SimPlayer,
    Standings,
    TeamOverview,
    TeamRates,
    TeamRef,
)
from app.providers.base import NotFound, UpstreamUnavailable
from app.providers.espn import athletes, boxscore, history, leaders, mappers, sim, teams
from app.providers.espn.client import JsonSource


class EspnProvider:
    name = "espn"

    def __init__(self, client: JsonSource) -> None:
        self._client = client
        self._urls = client.urls

    async def scoreboard(self, date: str) -> Scoreboard:
        raw = await self._client.get_json(self._urls.scoreboard, {"dates": date})
        return mappers.map_scoreboard(raw, date)

    async def calendar(self) -> Calendar:
        raw = await self._client.get_json(self._urls.scoreboard)
        return mappers.map_calendar(raw)

    async def game(self, game_id: str) -> GameDetail:
        raw = await self._client.get_json(self._urls.summary, {"event": game_id})
        detail = boxscore.map_game_detail(raw)
        if detail is None:
            raise UpstreamUnavailable("ESPN game summary had no usable header")
        return detail

    async def player_overview(self, player_id: str) -> PlayerOverview:
        athlete_raw, overview_raw = await asyncio.gather(
            self._client.get_json(self._urls.athlete(player_id)),
            self._client.get_json(self._urls.athlete_overview(player_id)),
            return_exceptions=True,
        )
        if isinstance(athlete_raw, BaseException):
            raise athlete_raw
        if isinstance(overview_raw, NotFound):
            overview_raw = {}  # players without stats yet still have a bio
        elif isinstance(overview_raw, BaseException):
            raise overview_raw
        overview = athletes.map_overview(athlete_raw, overview_raw)
        if overview is None:
            raise NotFound(f"No athlete {player_id}")
        return overview

    async def player_games(self, player_id: str) -> list[PlayerGame]:
        try:
            raw = await self._client.get_json(self._urls.athlete_gamelog(player_id))
        except NotFound:
            return []
        return athletes.map_gamelog(raw)

    async def teams(self) -> list[TeamRef]:
        return teams.map_team_list(await self._client.get_json(self._urls.teams))

    async def team_overview(self, team_id: str) -> TeamOverview:
        team_raw, roster_raw = await asyncio.gather(
            self._client.get_json(self._urls.team(team_id)),
            self._client.get_json(self._urls.roster(team_id)),
            return_exceptions=True,
        )
        if isinstance(team_raw, BaseException):
            raise team_raw
        if isinstance(roster_raw, NotFound):
            roster_raw = {}
        elif isinstance(roster_raw, BaseException):
            raise roster_raw
        overview = teams.map_team_overview(team_raw, roster_raw)
        if overview is None:
            raise NotFound(f"No team {team_id}")
        return overview

    async def team_schedule(self, team_id: str) -> list[GameSummary]:
        url = self._urls.schedule(team_id)
        regular, playoffs = await asyncio.gather(
            self._client.get_json(url),
            self._client.get_json(url, {"seasontype": 3}),
            return_exceptions=True,
        )
        if isinstance(regular, BaseException):
            raise regular
        # The playoff schedule is empty (or missing) most of the year; never fail on it.
        return teams.map_schedule(regular, {} if isinstance(playoffs, BaseException) else playoffs)

    async def standings(self, season: int | None = None) -> Standings:
        params = {"season": season} if season else None
        season_label, conferences = teams.map_standings(
            await self._client.get_json(self._urls.standings, params)
        )
        if not conferences:
            raise UpstreamUnavailable("ESPN standings had no conferences")
        return Standings(season=season_label, conferences=conferences)

    async def divisions(self) -> dict[str, str]:
        """Team id -> division name ("Atlantic", ...)."""
        raw = await self._client.get_json(self._urls.standings, {"level": 3})
        result = teams.map_divisions(raw)
        if not result:
            raise UpstreamUnavailable("ESPN standings had no divisions")
        return result

    async def search_players(self, query: str, limit: int = 12) -> list[PlayerHit]:
        params = {
            "query": query,
            "limit": limit,
            "mode": "prefix",
            "type": "player",
            "sport": "basketball",
            "league": "nba",
        }
        return teams.map_player_search(await self._client.get_json(self._urls.search, params))

    async def leaders(self) -> LeagueLeaders:
        result = leaders.map_leaders(await self._client.get_json(self._urls.leaders))
        if not result.categories:
            raise UpstreamUnavailable("ESPN leaders had no categories")
        return result

    async def season_games(self, months: list[str]) -> list[SeasonGame]:
        """Every regular-season game, fetched a month at a time (each month is a few MB)."""
        gate = asyncio.Semaphore(2)  # keep at most two raw months in memory

        async def month(value: str) -> list[SeasonGame]:
            async with gate:
                raw = await self._client.get_json(self._urls.scoreboard, {"dates": value, "limit": 1000})
                return sim.map_season_games(raw)

        games: dict[str, SeasonGame] = {}
        for batch in await asyncio.gather(*(month(m) for m in months)):
            games.update((g.id, g) for g in batch)
        if not games:
            raise UpstreamUnavailable("ESPN returned no games for the season")
        return list(games.values())

    async def past_season_games(self, season: int) -> tuple[list[SeasonGame], list[SeasonGame]]:
        """A finished season's regular-season and playoff games (October to June)."""
        months = [f"{season - 1}{m:02d}" for m in (10, 11, 12)] + [f"{season}{m:02d}" for m in range(1, 7)]
        gate = asyncio.Semaphore(2)

        async def month(value: str) -> tuple[list[SeasonGame], list[SeasonGame]]:
            async with gate:
                raw = await self._client.get_json(self._urls.scoreboard, {"dates": value, "limit": 1000})
                return sim.map_season_games(raw, season=season), sim.map_season_games(raw, (3,), season)

        regular: dict[str, SeasonGame] = {}
        playoffs: dict[str, SeasonGame] = {}
        for games, postseason in await asyncio.gather(*(month(m) for m in months)):
            regular.update((g.id, g) for g in games)
            playoffs.update((g.id, g) for g in postseason)
        if not regular:
            raise NotFound(f"No games for the {season} season")
        return list(regular.values()), list(playoffs.values())

    async def team_season_stats(self) -> dict[str, tuple[TeamRates, TeamRates]]:
        raw = await self._client.get_json(self._urls.team_stats, {"limit": 50, "seasontype": 2})
        stats = sim.map_team_season_stats(raw)
        if not stats:
            raise UpstreamUnavailable("ESPN team stats were empty")
        return stats

    async def player_season_stats(self) -> dict[str, list[SimPlayer]]:
        raw = await self._client.get_json(self._urls.player_stats, {"limit": 1000, "seasontype": 2})
        return sim.map_player_season_stats(raw)

    # -------------------------------------------------------------- history

    async def player_seasons(self, player_id: str) -> PlayerSeasons:
        url = self._urls.athlete_stats(player_id)
        regular, playoffs = await asyncio.gather(
            self._client.get_json(url, {"seasontype": 2}),
            self._client.get_json(url, {"seasontype": 3}),
            return_exceptions=True,
        )
        if isinstance(regular, NotFound):
            regular = {}  # hasn't played yet
        elif isinstance(regular, BaseException):
            raise regular
        return PlayerSeasons(
            regular=history.map_career(regular),
            playoffs=history.map_career({} if isinstance(playoffs, BaseException) else playoffs),
        )

    async def season_players(self, season: int) -> dict[str, list[SimPlayer]]:
        """Everyone's per-game averages in one season, by the team they finished it with."""
        params = {"limit": 1000, "seasontype": 2, "season": season}
        return sim.map_player_season_stats(await self._client.get_json(self._urls.player_stats, params))

    async def team_record(self, season: int, team_id: str) -> str | None:
        try:
            raw = await self._client.get_json(self._urls.team_record(season, team_id))
        except NotFound:
            return None
        return history.map_record(raw)
