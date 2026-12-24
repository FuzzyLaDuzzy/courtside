"""HTTP routes. Thin: validate input, ask the service, set cache headers."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Annotated, Any

from fastapi import APIRouter, HTTPException, Path, Query, Request, Response

from app.ai.client import RateLimited
from app.ai.service import AIService
from app.alerts.firebase import AlertsUnavailable, Firebase
from app.cache import CacheResult
from app.ics import team_calendar
from app.models import (
    AIStatus,
    AlertRequest,
    AlertsStatus,
    AskAnswer,
    AskRequest,
    Backtest,
    Calendar,
    DayRatings,
    GameDetail,
    GameStory,
    LeagueLeaders,
    Matchup,
    PlayerDetail,
    PlayerSeasons,
    Scoreboard,
    SearchResults,
    SeasonSimInput,
    Standings,
    TeamDetail,
    TeamList,
    TeamSchedule,
    TeamSeason,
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


@router.get("/ratings", response_model=DayRatings)
async def ratings(
    request: Request,
    response: Response,
    date: Annotated[str | None, Query(pattern=r"^\d{8}$", description="League day, YYYYMMDD")] = None,
) -> Any:
    """How exciting each started game of the day is: a 0-10 rating once it's over, runs while live."""
    day = date or league_today()
    if not is_valid_day(day):
        raise HTTPException(status_code=422, detail="date must be a real calendar day (YYYYMMDD)")
    return _send(response, await _service(request).ratings(day))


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


@router.get("/teams/{team_id}/schedule", response_model=TeamSchedule)
async def team_schedule(request: Request, response: Response, team_id: EspnId) -> Any:
    return _send(response, await _service(request).team_schedule(team_id))


@router.get("/teams/{team_id}/calendar.ics", response_class=Response)
async def team_calendar_feed(request: Request, team_id: EspnId) -> Response:
    """The team's games for calendar apps to subscribe to; links point back at this site."""
    result = await _service(request).team_schedule(team_id)
    site = str(request.base_url).rstrip("/")
    text = team_calendar(result.value.team, result.value.games, site, datetime.now(UTC))
    response = Response(text, media_type="text/calendar; charset=utf-8")
    _send(response, result)
    return response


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


# ---------------------------------------------------------------------- AI


def _ai(request: Request) -> AIService:
    return request.app.state.ai


def _visitor(request: Request) -> str:
    """The visitor's IP, for rate limits: from the proxy's header when one is configured, since
    X-Forwarded-For (behind --forwarded-allow-ips '*') starts with whatever the visitor sent."""
    header = _service(request).settings.client_ip_header
    if header and (ip := request.headers.get(header, "").strip()):
        return ip
    return request.client.host if request.client else "unknown"


@router.get("/ai", response_model=AIStatus)
async def ai_status(request: Request) -> Any:
    return _ai(request).status()


@router.get("/games/{game_id}/story", response_model=GameStory)
async def game_story(request: Request, response: Response, game_id: EspnId) -> Any:
    return _send(response, await _ai(request).game_story(game_id, _visitor(request)))


@router.post("/ask", response_model=AskAnswer)
async def ask(request: Request, response: Response, body: AskRequest) -> Any:
    response.headers["Cache-Control"] = "no-store"
    return await _ai(request).ask(body, _visitor(request))


# ----------------------------------------------------------------------- alerts


@router.get("/alerts", response_model=AlertsStatus)
async def alerts_status(request: Request) -> Any:
    enabled = request.app.state.firebase is not None
    return AlertsStatus(enabled=enabled, web=_service(request).settings.firebase_web if enabled else None)


@router.post("/alerts", status_code=204)
async def set_alert(request: Request, body: AlertRequest) -> None:
    """Turn the bell on a team or a game on or off for one device."""
    firebase: Firebase | None = request.app.state.firebase
    if firebase is None:
        raise AlertsUnavailable
    try:
        request.app.state.alert_limiter.check(_visitor(request))
    except RateLimited as exc:
        raise HTTPException(
            429, "Too many changes; try again in a minute", {"Retry-After": str(exc.retry_after)}
        ) from None
    await firebase.set_topic(body.device, body.topic, body.on)


# ------------------------------------------------------------------ simulations


@router.get("/sim/season", response_model=SeasonSimInput)
async def season_sim(request: Request, response: Response) -> Any:
    """Records, team ratings and every remaining game, for the playoff-odds simulation."""
    return _send(response, await _service(request).season_sim())


@router.get("/sim/backtest", response_model=Backtest)
async def backtest(request: Request, response: Response) -> Any:
    """Last season replayed through the model: game predictions and playoff-odds checkpoints."""
    return _send(response, await _service(request).backtest())


TeamId = Annotated[str, Query(pattern=r"^\d{1,12}$")]


@router.get("/sim/matchup", response_model=Matchup)
async def matchup(request: Request, response: Response, away: TeamId, home: TeamId) -> Any:
    """Season stats and rotations of two teams, for the head-to-head game simulation."""
    if away == home:
        raise HTTPException(status_code=422, detail="Pick two different teams")
    return _send(response, await _service(request).matchup(away, home))


# ---------------------------------------------------------------------- history


@router.get("/players/{player_id}/seasons", response_model=PlayerSeasons)
async def player_seasons(request: Request, response: Response, player_id: EspnId) -> Any:
    """Per-game averages for every season of a career, regular season and playoffs."""
    return _send(response, await _service(request).player_seasons(player_id))


SeasonYear = Annotated[int, Path(ge=2002, le=2100, description="The year the season ends: 2026 = 2025-26")]


@router.get("/teams/{team_id}/seasons/{season}", response_model=TeamSeason)
async def team_season(request: Request, response: Response, team_id: EspnId, season: SeasonYear) -> Any:
    """Who played for a team in a past season, with their averages, and the team's record."""
    return _send(response, await _service(request).team_season(team_id, season))
