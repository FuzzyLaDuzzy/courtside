"""HTTP routes. Thin: validate input, ask the service, set cache headers."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, HTTPException, Path, Query, Request, Response

from app.cache import CacheResult
from app.models import (
    Calendar,
    GameDetail,
    LeagueLeaders,
    PlayerDetail,
    Scoreboard,
    SearchResults,
    Standings,
    TeamDetail,
    TeamList,
)
from app.service import StatsService
from app.timeutil import is_valid_day, league_today

router = APIRouter(prefix="/api")

# Browsers and the service worker may reuse a response at most this long.
MAX_BROWSER_AGE = 3_600

EspnId = Annotated[str, Path(pattern=r"^\d{1,12}$")]


def _service(request: Request) -> StatsService:
    return request.app.state.service


def _send(response: Response, result: CacheResult[Any]) -> Any:
    response.headers["X-Cache"] = result.status.upper()
    if result.status == "stale":
        response.headers["Cache-Control"] = "no-cache"
    else:
        response.headers["Cache-Control"] = f"public, max-age={min(result.ttl, MAX_BROWSER_AGE)}"
    return result.value


@router.get("/health")
async def health(request: Request) -> dict[str, Any]:
    service = _service(request)
    return {
        "status": "ok",
        "provider": service.provider.name,
        "fixtures": bool(service.settings.fixtures_dir),
        "cacheEntries": len(service.cache),
    }


@router.get("/scoreboard", response_model=Scoreboard)
async def scoreboard(
    request: Request,
    response: Response,
    date: Annotated[str | None, Query(pattern=r"^\d{8}$", description="League day, YYYYMMDD")] = None,
) -> Any:
    day = date or league_today()
    if not is_valid_day(day):
        raise HTTPException(status_code=422, detail="date must be a real calendar day (YYYYMMDD)")
    return _send(response, await _service(request).scoreboard(day))


@router.get("/calendar", response_model=Calendar)
async def calendar(request: Request, response: Response) -> Any:
    return _send(response, await _service(request).calendar())


@router.get("/games/{game_id}", response_model=GameDetail)
async def game(request: Request, response: Response, game_id: EspnId) -> Any:
    return _send(response, await _service(request).game(game_id))


@router.get("/players/{player_id}", response_model=PlayerDetail)
async def player(request: Request, response: Response, player_id: EspnId) -> Any:
    return _send(response, await _service(request).player(player_id))


@router.get("/teams", response_model=TeamList)
async def teams(request: Request, response: Response) -> Any:
    return _send(response, await _service(request).teams())


@router.get("/teams/{team_id}", response_model=TeamDetail)
async def team(request: Request, response: Response, team_id: EspnId) -> Any:
    return _send(response, await _service(request).team(team_id))


@router.get("/leaders", response_model=LeagueLeaders)
async def leaders(request: Request, response: Response) -> Any:
    return _send(response, await _service(request).leaders())


@router.get("/standings", response_model=Standings)
async def standings(request: Request, response: Response) -> Any:
    return _send(response, await _service(request).standings())


@router.get("/search", response_model=SearchResults)
async def search(
    request: Request,
    response: Response,
    q: Annotated[str, Query(min_length=2, max_length=50, description="Start of a player's name")],
) -> Any:
    if len(q.strip()) < 2:
        raise HTTPException(status_code=422, detail="q must have at least 2 non-space characters")
    return _send(response, await _service(request).search(q))
