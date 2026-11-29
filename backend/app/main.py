"""FastAPI entry point: ``uvicorn app.main:app``."""

from __future__ import annotations

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

import httpx
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse

from app.api import router
from app.cache import TTLCache
from app.config import Settings, get_settings
from app.providers.base import NotFound, UpstreamUnavailable
from app.providers.espn import EspnClient, EspnProvider
from app.providers.espn.fixtures import FixtureEspnClient
from app.service import StatsService
from app.static import mount_frontend

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")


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
                provider = EspnProvider(FixtureEspnClient(Path(settings.fixtures_dir), settings))
            else:
                provider = EspnProvider(EspnClient(http, settings))
            cache = TTLCache(max_entries=settings.cache_max_entries, stale_grace=settings.stale_grace)
            app.state.service = StatsService(provider, cache, settings)
            yield

    app = FastAPI(title="Courtside API", version="0.1.0", lifespan=lifespan)
    app.add_middleware(GZipMiddleware, minimum_size=1024)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=["GET"],
        allow_headers=["*"],
    )

    @app.exception_handler(NotFound)
    async def not_found(_: Request, exc: NotFound) -> JSONResponse:
        return JSONResponse({"detail": "Not found"}, status_code=404)

    @app.exception_handler(UpstreamUnavailable)
    async def upstream_down(_: Request, exc: UpstreamUnavailable) -> JSONResponse:
        return JSONResponse({"detail": "The data provider is unavailable right now"}, status_code=502)

    app.include_router(router)
    if settings.static_dir:
        mount_frontend(app, Path(settings.static_dir))  # after the API routes
    return app


app = create_app()
