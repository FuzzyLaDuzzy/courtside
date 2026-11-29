"""League-day helpers. The NBA schedules games by US Eastern date."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

LEAGUE_TZ = ZoneInfo("America/New_York")

# Late West Coast games end after midnight Eastern; keep showing that slate
# as "today" until 6am Eastern.
ROLLOVER = timedelta(hours=6)


def league_today(now: datetime | None = None) -> str:
    current = (now or datetime.now(UTC)).astimezone(LEAGUE_TZ)
    return (current - ROLLOVER).strftime("%Y%m%d")


def is_valid_day(value: str) -> bool:
    try:
        datetime.strptime(value, "%Y%m%d")
    except ValueError:
        return False
    return True
