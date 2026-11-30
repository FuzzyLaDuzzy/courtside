"""The contract every data provider implements.

Routes and the cache layer only ever talk to a ``StatsProvider``; swapping
ESPN for another source means writing a new implementation of this protocol
and wiring it up in ``app.main``.
"""

from __future__ import annotations

from typing import Protocol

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


class ProviderError(Exception):
    """Base class for provider failures."""


class NotFound(ProviderError):
    """The requested resource does not exist upstream."""


class UpstreamUnavailable(ProviderError):
    """The upstream timed out, errored, or returned something unparseable."""


class StatsProvider(Protocol):
    name: str

    async def scoreboard(self, date: str) -> Scoreboard:
        """Games for one league day (``YYYYMMDD``, US Eastern game day)."""
        ...

    async def calendar(self) -> Calendar:
        """Days of the current season that have games."""
        ...

    async def game(self, game_id: str) -> GameDetail:
        """Box score, line score and leaders for one game."""
        ...

    async def player_overview(self, player_id: str) -> PlayerOverview:
        """Bio plus season and career averages."""
        ...

    async def player_games(self, player_id: str) -> list[PlayerGame]:
        """This season's games for a player, newest first."""
        ...

    async def teams(self) -> list[TeamRef]:
        """Every active team in the league."""
        ...

    async def team_overview(self, team_id: str) -> TeamOverview:
        """Team info, record and roster."""
        ...

    async def team_schedule(self, team_id: str) -> list[GameSummary]:
        """The team's games this season (regular season and playoffs), oldest first."""
        ...

    async def standings(self, season: int | None = None) -> Standings:
        """Conference standings (a past season when given: the year it ends)."""
        ...

    async def search_players(self, query: str, limit: int = 12) -> list[PlayerHit]:
        """Players whose name starts with the query."""
        ...

    async def leaders(self) -> LeagueLeaders:
        """League leaders by category (points, rebounds, ...)."""
        ...

    async def season_games(self, months: list[str]) -> list[SeasonGame]:
        """Every regular-season game in the given months (YYYYMM)."""
        ...

    async def team_season_stats(self) -> dict[str, tuple[TeamRates, TeamRates]]:
        """Per-game stats for every team: its own and its opponents'."""
        ...

    async def player_season_stats(self) -> dict[str, list[SimPlayer]]:
        """Per-game averages for every player, grouped by team id."""
        ...

    async def player_seasons(self, player_id: str) -> PlayerSeasons:
        """A player's averages season by season, regular season and playoffs."""
        ...

    async def season_players(self, season: int) -> dict[str, list[SimPlayer]]:
        """Every player's averages in a season (the year it ends), by team id."""
        ...

    async def team_record(self, season: int, team_id: str) -> str | None:
        """A team's overall record in a season, e.g. "53-29"."""
        ...

    async def divisions(self) -> dict[str, str]:
        """Team id -> division name."""
        ...

    async def past_season_games(self, season: int) -> tuple[list[SeasonGame], list[SeasonGame]]:
        """A finished season's regular-season and playoff games."""
        ...
