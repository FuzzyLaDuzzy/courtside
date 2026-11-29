"""Runtime settings, overridable with COURTSIDE_* environment variables."""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="COURTSIDE_", env_file=".env", extra="ignore")

    # Upstream provider
    espn_site_base: str = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba"
    espn_web_base: str = "https://site.web.api.espn.com/apis"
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

    # How long an expired entry may still be served when the upstream is failing
    stale_grace: int = 86_400
    cache_max_entries: int = 2_048

    # Serve recorded ESPN responses from this folder instead of calling ESPN
    # (end-to-end tests, screenshots, offline demos).
    fixtures_dir: str | None = None

    # Serve the built web app (frontend/dist) from this folder: single-container deploys.
    static_dir: str | None = None


@lru_cache
def get_settings() -> Settings:
    return Settings()
