"""In-memory rate limiting for AI questions, so one visitor can't use up a free quota."""

from __future__ import annotations

import math
import time
from collections import defaultdict, deque
from collections.abc import Callable
from datetime import UTC, datetime

from app.ai.client import RateLimited


class AskLimiter:
    def __init__(
        self,
        per_minute: int,
        per_day: int,
        clock: Callable[[], float] = time.monotonic,
        today: Callable[[], str] = lambda: datetime.now(UTC).strftime("%Y-%m-%d"),
    ) -> None:
        self._per_minute = per_minute
        self._per_day = per_day
        self._clock = clock
        self._today = today
        self._recent: defaultdict[str, deque[float]] = defaultdict(deque)
        self._day = ""
        self._day_count = 0

    def check(self, visitor: str) -> None:
        """Record one question from `visitor`, or raise RateLimited."""
        now = self._clock()
        window = self._recent[visitor]
        while window and now - window[0] >= 60:
            window.popleft()
        if len(window) >= self._per_minute:
            raise RateLimited(max(1, math.ceil(60 - (now - window[0]))))

        day = self._today()
        if day != self._day:
            self._day, self._day_count = day, 0
        if self._day_count >= self._per_day:
            raise RateLimited(3600)

        window.append(now)
        self._day_count += 1
        if len(self._recent) > 10_000:  # forget idle visitors
            for key in [k for k, v in self._recent.items() if not v]:
                del self._recent[key]
