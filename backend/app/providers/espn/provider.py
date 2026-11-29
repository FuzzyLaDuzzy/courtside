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
    Scoreboard,
    Standings,
    TeamOverview,
    TeamRef,
)
from app.providers.base import NotFound, UpstreamUnavailable
from app.providers.espn import athletes, boxscore, leaders, mappers, teams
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

    async def standings(self) -> Standings:
        season, conferences = teams.map_standings(await self._client.get_json(self._urls.standings))
        if not conferences:
            raise UpstreamUnavailable("ESPN standings had no conferences")
        return Standings(season=season, conferences=conferences)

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
