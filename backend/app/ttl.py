"""Cache-lifetime policy: how long each kind of response may be reused."""

from __future__ import annotations

from collections.abc import Iterable
from datetime import datetime

from app.config import Settings
from app.models import GameStatus, GameSummary

# Start polling at live speed this long before tip-off.
TIPOFF_WINDOW_SECONDS = 15 * 60


def game_ttl(status: GameStatus, start: datetime | None, now: datetime, settings: Settings) -> int:
    if status.state == "in":
        return settings.ttl_live
    if status.state in ("post", "canceled"):
        return settings.ttl_final
    if status.state == "postponed" or start is None:
        return settings.ttl_upcoming

    seconds_to_tip = (start - now).total_seconds()
    if seconds_to_tip <= TIPOFF_WINDOW_SECONDS:
        return settings.ttl_live
    # Expire right as the tip-off window opens, never later than ttl_upcoming.
    return int(max(settings.ttl_live, min(settings.ttl_upcoming, seconds_to_tip - TIPOFF_WINDOW_SECONDS)))


def scoreboard_ttl(games: Iterable[GameSummary], now: datetime, settings: Settings) -> int:
    ttls = [game_ttl(g.status, g.date, now, settings) for g in games]
    return min(ttls) if ttls else settings.ttl_upcoming
