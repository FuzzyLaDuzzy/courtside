"""In-process TTL cache with request coalescing and stale-if-error.

* Concurrent requests for the same key share one upstream call.
* Each loader returns ``(value, ttl_seconds)`` so the TTL can depend on the
  data (a live game expires in 30s, a final one in 24h).
* When a refresh fails, an expired entry is still served for ``stale_grace``
  seconds so the app keeps working through upstream hiccups.
"""

from __future__ import annotations

import asyncio
import math
import time
from collections import OrderedDict
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any, Literal

from app.providers.base import NotFound

type Loader[T] = Callable[[], Awaitable[tuple[T, int]]]


@dataclass(slots=True)
class _Entry:
    value: Any
    expires_at: float


@dataclass(slots=True)
class CacheResult[T]:
    value: T
    status: Literal["hit", "miss", "stale"]
    ttl: int


class TTLCache:
    def __init__(
        self,
        max_entries: int = 2048,
        stale_grace: float = 86_400,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._data: OrderedDict[str, _Entry] = OrderedDict()
        self._inflight: dict[str, asyncio.Future[tuple[Any, int]]] = {}
        self._max = max_entries
        self._grace = stale_grace
        self._clock = clock

    def __len__(self) -> int:
        return len(self._data)

    def clear(self) -> None:
        self._data.clear()

    async def get_or_load[T](self, key: str, loader: Loader[T]) -> CacheResult[T]:
        now = self._clock()
        entry = self._data.get(key)
        if entry is not None and entry.expires_at > now:
            self._data.move_to_end(key)
            return CacheResult(entry.value, "hit", math.ceil(entry.expires_at - now))

        future = self._inflight.get(key)
        if future is None:
            future = asyncio.ensure_future(self._load(key, loader))
            self._inflight[key] = future
            future.add_done_callback(lambda done, k=key: self._forget(k, done))

        try:
            # shield: one client disconnecting must not cancel a shared refresh
            value, ttl = await asyncio.shield(future)
        except NotFound:
            self._data.pop(key, None)
            raise
        except Exception:
            if entry is not None and now - entry.expires_at <= self._grace:
                return CacheResult(entry.value, "stale", 0)
            raise
        return CacheResult(value, "miss", ttl)

    async def _load(self, key: str, loader: Loader[Any]) -> tuple[Any, int]:
        value, ttl = await loader()
        ttl = max(0, int(ttl))
        now = self._clock()
        # Past the stale grace an entry can never be served again: free it now, not when the cache is full.
        for old in [k for k, e in self._data.items() if e.expires_at + self._grace < now]:
            del self._data[old]
        self._data[key] = _Entry(value, now + ttl)
        self._data.move_to_end(key)
        while len(self._data) > self._max:
            self._data.popitem(last=False)
        return value, ttl

    def _forget(self, key: str, done: asyncio.Future[Any]) -> None:
        if self._inflight.get(key) is done:
            del self._inflight[key]
        if not done.cancelled():
            done.exception()  # mark retrieved so asyncio doesn't log it twice
