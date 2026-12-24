"""FastAPI entry point: ``uvicorn app.main:app``."""

from __future__ import annotations

import asyncio
import contextlib
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any
from urllib.parse import parse_qsl, urlsplit, urlunsplit

import httpx
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse

from app.ai.client import AIError, AIUnavailable, RateLimited, build_chat
from app.ai.limits import AskLimiter
from app.ai.service import AIService
from app.alerts.firebase import AlertsError, AlertsUnavailable, Firebase
from app.alerts.watcher import Watcher
from app.api import router
from app.cache import TTLCache
from app.config import Settings, get_settings
from app.providers.base import NotFound, UpstreamUnavailable
from app.providers.espn import EspnClient, EspnProvider
from app.providers.espn.fixtures import FixtureEspnClient
from app.service import StatsService
from app.static import mount_frontend

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")


# Bells turned on or off: per visitor, and for the whole server (one visitor: a fifth of it).
ALERT_CHANGES_PER_MINUTE = 60
ALERT_CHANGES_PER_DAY = 10_000


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        async with httpx.AsyncClient(
            timeout=settings.http_timeout,
            headers={"User-Agent": settings.user_agent, "Accept": "application/json"},
            follow_redirects=True,
        ) as http:
            if settings.fixtures_dir:
                logging.getLogger(__name__).warning(
                    "Serving recorded fixtures from %s", settings.fixtures_dir
                )
                app.state.fixture_espn = FixtureEspnClient(Path(settings.fixtures_dir), settings)
                provider = EspnProvider(app.state.fixture_espn)
            else:
                provider = EspnProvider(EspnClient(http, settings))
            cache = TTLCache(max_entries=settings.cache_max_entries, stale_grace=settings.stale_grace)
            app.state.service = StatsService(provider, cache, settings)
            chat = build_chat(settings, http)
            if chat:
                logging.getLogger(__name__).info("AI enabled: %s / %s", chat.provider, chat.model)
            limiter = AskLimiter(settings.ai_ask_per_minute, settings.ai_ask_per_day)
            story_limiter = AskLimiter(settings.ai_story_per_minute, settings.ai_story_per_day)
            app.state.ai = AIService(app.state.service, chat, cache, limiter, story_limiter)
            firebase = Firebase(http, settings.firebase_key) if settings.firebase_key else None
            app.state.firebase = firebase
            app.state.alert_limiter = AskLimiter(ALERT_CHANGES_PER_MINUTE, ALERT_CHANGES_PER_DAY)
            jobs = []
            if settings.warm_cache:
                jobs.append(asyncio.create_task(app.state.service.warm()))
            if firebase:
                jobs.append(asyncio.create_task(Watcher(app.state.service, firebase).run()))
            yield
            for job in jobs:
                job.cancel()
                with contextlib.suppress(asyncio.CancelledError):
                    await job

    app = FastAPI(title="Courtside API", version="0.1.0", lifespan=lifespan)
    app.add_middleware(GZipMiddleware, minimum_size=1024)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=["GET", "POST"],
        allow_headers=["*"],
    )

    @app.exception_handler(NotFound)
    async def not_found(_: Request, exc: NotFound) -> JSONResponse:
        return JSONResponse({"detail": "Not found"}, status_code=404)

    @app.exception_handler(UpstreamUnavailable)
    async def upstream_down(_: Request, exc: UpstreamUnavailable) -> JSONResponse:
        return JSONResponse({"detail": "The data provider is unavailable right now"}, status_code=502)

    @app.exception_handler(AIUnavailable)
    async def ai_off(_: Request, exc: AIUnavailable) -> JSONResponse:
        return JSONResponse({"detail": "AI is not set up on this server"}, status_code=503)

    @app.exception_handler(AIError)
    async def ai_failed(_: Request, exc: AIError) -> JSONResponse:
        return JSONResponse({"detail": str(exc)}, status_code=502)

    @app.exception_handler(AlertsUnavailable)
    async def alerts_off(_: Request, exc: AlertsUnavailable) -> JSONResponse:
        return JSONResponse({"detail": "Alerts are not set up on this server"}, status_code=503)

    @app.exception_handler(AlertsError)
    async def alerts_failed(_: Request, exc: AlertsError) -> JSONResponse:
        logging.getLogger(__name__).warning("Game alerts: a bell was not changed (%s)", exc)
        return JSONResponse({"detail": "Alerts are unavailable right now"}, status_code=502)

    @app.exception_handler(RateLimited)
    async def too_many(_: Request, exc: RateLimited) -> JSONResponse:
        return JSONResponse(
            {"detail": str(exc)}, status_code=429, headers={"Retry-After": str(exc.retry_after)}
        )

    app.include_router(router)
    if settings.fixtures_dir:

        @app.get("/api/_fixtures/espn", include_in_schema=False)
        async def espn_stand_in(request: Request, url: str) -> Any:
            """Test-only: what the recorded ESPN would answer for ``url``. The browser tests send
            the app's own ESPN requests here, so they never reach the real ESPN."""
            parts = urlsplit(url)
            base = urlunsplit((parts.scheme, parts.netloc, parts.path, "", ""))
            return await request.app.state.fixture_espn.get_json(base, dict(parse_qsl(parts.query)))

    if settings.static_dir:
        mount_frontend(app, Path(settings.static_dir))  # after the API routes
    return app


app = create_app()
