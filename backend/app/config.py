"""Runtime settings, overridable with COURTSIDE_* environment variables."""

from functools import lru_cache
from typing import Any

from pydantic_settings import BaseSettings, SettingsConfigDict

from app.models import FirebaseWeb


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="COURTSIDE_", env_file=".env", extra="ignore")

    # Upstream provider
    espn_site_base: str = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba"
    espn_web_base: str = "https://site.web.api.espn.com/apis"
    espn_core_base: str = "https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba"
    http_timeout: float = 10.0
    user_agent: str = "Courtside/0.1 (self-hosted basketball stats app)"

    # Comma-free JSON list, e.g. COURTSIDE_CORS_ORIGINS='["http://localhost:5173"]'
    # "http://localhost" is the Android app (Capacitor WebView) origin.
    cors_origins: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost"]

    # Cache TTLs in seconds
    ttl_live: int = 30
    ttl_upcoming: int = 600
    ttl_final: int = 86_400
    ttl_standings: int = 21_600
    ttl_season: int = 21_600
    ttl_roster: int = 21_600
    ttl_schedule: int = 900
    ttl_gamelog: int = 1_800
    ttl_search: int = 3_600
    ttl_calendar: int = 86_400
    ttl_teams: int = 86_400
    ttl_sim: int = 3_600  # season simulation inputs (the whole schedule: ~20 MB from ESPN)
    ttl_history: int = 604_800  # finished seasons don't change

    # Load the season schedule and league-wide stats in the background right after
    # startup, so the first visitor after a cold start doesn't wait for ~25 MB from ESPN.
    # On in the Docker images (production); off for tests and local development.
    warm_cache: bool = False
    warm_delay: float = 3.0  # seconds: let the request that woke the server go first

    # How long an expired entry may still be served when the upstream is failing
    stale_grace: int = 86_400
    cache_max_entries: int = 2_048

    # Serve recorded ESPN responses from this folder instead of calling ESPN
    # (end-to-end tests, screenshots, offline demos).
    fixtures_dir: str | None = None

    # Serve the built web app (frontend/dist) from this folder: single-container deploys.
    static_dir: str | None = None

    # AI (any OpenAI-compatible chat API). Free options: "gemini" (Google AI Studio key),
    # "groq", or "ollama"/"openrouter"/"custom" with ai_base_url + ai_model. "fake" returns
    # canned text (tests, demos). Unset = AI features are hidden.
    ai_provider: str | None = None
    ai_api_key: str | None = None
    ai_base_url: str | None = None
    ai_model: str | None = None
    ai_timeout: float = 30.0
    ai_ask_per_minute: int = 6  # per visitor
    ai_ask_per_day: int = 200  # whole server: protects a free quota (one visitor: a fifth of it)
    # Game stories the model writes (a story already written is served from the cache for free).
    ai_story_per_minute: int = 10  # per visitor
    ai_story_per_day: int = 500  # whole server

    # Game alerts, through a Firebase project. The key is the service account's JSON file (a secret);
    # firebase_web is the web app's public settings plus "vapidKey" (the README has the steps), and
    # without it only the Android app gets alerts. No key = alerts are off.
    firebase_key: dict[str, Any] | None = None
    firebase_web: FirebaseWeb | None = None

    # Request header holding the visitor's real IP, set by the proxy in front of the app and
    # never passed through from the visitor (Render: "CF-Connecting-IP", docker-compose.yml:
    # "X-Real-IP"). Unset = the connecting address, or the start of X-Forwarded-For where uvicorn
    # trusts it, which a visitor can make up. Used to rate-limit AI calls per visitor.
    client_ip_header: str | None = None


@lru_cache
def get_settings() -> Settings:
    return Settings()
