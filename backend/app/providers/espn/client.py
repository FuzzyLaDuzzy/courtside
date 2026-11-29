"""HTTP access to ESPN's public (unofficial, keyless) JSON endpoints."""

from __future__ import annotations

import asyncio
import logging
from typing import Any, Protocol

import httpx

from app.config import Settings
from app.providers.base import NotFound, UpstreamUnavailable

log = logging.getLogger(__name__)

_RETRYABLE_STATUS = {429, 502, 503, 504}


class EspnUrls:
    """Every ESPN URL the app uses lives here."""

    def __init__(self, site_base: str, web_base: str, core_base: str = "") -> None:
        self.site = site_base.rstrip("/")
        self.web = web_base.rstrip("/")
        self.core = core_base.rstrip("/")

    @property
    def scoreboard(self) -> str:
        return f"{self.site}/scoreboard"

    @property
    def summary(self) -> str:
        return f"{self.site}/summary"

    @property
    def teams(self) -> str:
        return f"{self.site}/teams"

    def team(self, team_id: str) -> str:
        return f"{self.site}/teams/{team_id}"

    def roster(self, team_id: str) -> str:
        return f"{self.site}/teams/{team_id}/roster"

    def schedule(self, team_id: str) -> str:
        return f"{self.site}/teams/{team_id}/schedule"

    @property
    def standings(self) -> str:
        return f"{self.web}/v2/sports/basketball/nba/standings"

    def athlete(self, athlete_id: str) -> str:
        return f"{self.web}/common/v3/sports/basketball/nba/athletes/{athlete_id}"

    def athlete_overview(self, athlete_id: str) -> str:
        return f"{self.athlete(athlete_id)}/overview"

    def athlete_gamelog(self, athlete_id: str) -> str:
        return f"{self.athlete(athlete_id)}/gamelog"

    def athlete_stats(self, athlete_id: str) -> str:
        """Season-by-season averages (?seasontype=2 regular season, 3 playoffs)."""
        return f"{self.athlete(athlete_id)}/stats"

    def team_record(self, season: int, team_id: str) -> str:
        """A team's record in any season (ESPN's "core" API)."""
        return f"{self.core}/seasons/{season}/types/2/teams/{team_id}/record"

    @property
    def search(self) -> str:
        return f"{self.web}/common/v3/search"

    @property
    def team_stats(self) -> str:
        """Season stats for all 30 teams, own and opponent, in one response."""
        return f"{self.web}/common/v3/sports/basketball/nba/statistics/byteam"

    @property
    def player_stats(self) -> str:
        """Season stats for every player in the league (one ~4 MB response)."""
        return f"{self.web}/common/v3/sports/basketball/nba/statistics/byathlete"

    @property
    def leaders(self) -> str:
        # Same host as the site API, but the v3 path.
        return f"{self.site.replace('/apis/site/v2/', '/apis/site/v3/')}/leaders"


class JsonSource(Protocol):
    """What the ESPN provider needs: URL builders and a JSON getter."""

    urls: EspnUrls

    async def get_json(self, url: str, params: dict[str, Any] | None = None) -> Any: ...


class EspnClient:
    def __init__(self, http: httpx.AsyncClient, settings: Settings, retries: int = 1) -> None:
        self._http = http
        self.urls = EspnUrls(settings.espn_site_base, settings.espn_web_base, settings.espn_core_base)
        self._retries = retries

    async def get_json(self, url: str, params: dict[str, Any] | None = None) -> Any:
        last_error: Exception | None = None
        for attempt in range(self._retries + 1):
            if attempt:
                await asyncio.sleep(0.4 * attempt)
            try:
                response = await self._http.get(url, params=params)
            except httpx.TimeoutException as exc:
                last_error = UpstreamUnavailable("ESPN request timed out")
                last_error.__cause__ = exc
                continue
            except httpx.HTTPError as exc:
                last_error = UpstreamUnavailable(f"ESPN request failed: {exc.__class__.__name__}")
                last_error.__cause__ = exc
                continue

            if response.status_code in (400, 404):
                raise NotFound(f"ESPN has no data at {response.request.url.path}")
            if response.status_code in _RETRYABLE_STATUS:
                last_error = UpstreamUnavailable(f"ESPN returned {response.status_code}")
                continue
            if response.status_code >= 400:
                raise UpstreamUnavailable(f"ESPN returned {response.status_code}")
            try:
                return response.json()
            except ValueError as exc:
                raise UpstreamUnavailable("ESPN returned invalid JSON") from exc

        log.warning("ESPN request to %s failed: %s", url, last_error)
        assert last_error is not None
        raise last_error
