import asyncio

import pytest

from app.cache import TTLCache
from app.providers.base import NotFound, UpstreamUnavailable


class FakeClock:
    def __init__(self) -> None:
        self.now = 1_000.0

    def __call__(self) -> float:
        return self.now


@pytest.fixture
def clock() -> FakeClock:
    return FakeClock()


async def test_miss_then_hit_until_expiry(clock):
    cache = TTLCache(clock=clock)
    calls = 0

    async def loader():
        nonlocal calls
        calls += 1
        return f"v{calls}", 30

    first = await cache.get_or_load("k", loader)
    assert (first.value, first.status, first.ttl) == ("v1", "miss", 30)

    clock.now += 10
    second = await cache.get_or_load("k", loader)
    assert (second.value, second.status, second.ttl) == ("v1", "hit", 20)

    clock.now += 25
    third = await cache.get_or_load("k", loader)
    assert (third.value, third.status) == ("v2", "miss")
    assert calls == 2


async def test_concurrent_requests_share_one_upstream_call(clock):
    cache = TTLCache(clock=clock)
    calls = 0
    gate = asyncio.Event()

    async def loader():
        nonlocal calls
        calls += 1
        await gate.wait()
        return "shared", 30

    tasks = [asyncio.create_task(cache.get_or_load("k", loader)) for _ in range(5)]
    await asyncio.sleep(0)
    gate.set()
    results = await asyncio.gather(*tasks)
    assert calls == 1
    assert {r.value for r in results} == {"shared"}


async def test_serves_stale_when_refresh_fails(clock):
    cache = TTLCache(stale_grace=600, clock=clock)

    async def good():
        return "fresh", 30

    async def bad():
        raise UpstreamUnavailable("down")

    await cache.get_or_load("k", good)
    clock.now += 60
    result = await cache.get_or_load("k", bad)
    assert (result.value, result.status, result.ttl) == ("fresh", "stale", 0)


async def test_raises_when_nothing_stale_is_left(clock):
    cache = TTLCache(stale_grace=60, clock=clock)

    async def good():
        return "fresh", 30

    async def bad():
        raise UpstreamUnavailable("down")

    with pytest.raises(UpstreamUnavailable):
        await cache.get_or_load("cold", bad)

    await cache.get_or_load("k", good)
    clock.now += 30 + 61
    with pytest.raises(UpstreamUnavailable):
        await cache.get_or_load("k", bad)


async def test_not_found_is_never_masked_by_stale(clock):
    cache = TTLCache(clock=clock)

    async def good():
        return "fresh", 1

    async def missing():
        raise NotFound("gone")

    await cache.get_or_load("k", good)
    clock.now += 5
    with pytest.raises(NotFound):
        await cache.get_or_load("k", missing)
    assert len(cache) == 0


async def test_evicts_least_recently_used(clock):
    cache = TTLCache(max_entries=2, clock=clock)

    def make(value):
        async def loader():
            return value, 100

        return loader

    await cache.get_or_load("a", make("a"))
    await cache.get_or_load("b", make("b"))
    await cache.get_or_load("a", make("a2"))  # hit, refreshes recency of "a"
    await cache.get_or_load("c", make("c"))  # evicts "b"
    assert len(cache) == 2
    assert (await cache.get_or_load("a", make("a3"))).status == "hit"
    assert (await cache.get_or_load("b", make("b2"))).status == "miss"


async def test_drops_entries_too_old_to_serve_even_stale(clock):
    # A finished game's box score is useless once past its TTL and the stale grace: it shouldn't
    # sit in memory until the cache fills up.
    cache = TTLCache(stale_grace=60, clock=clock)

    async def loader():
        return "v", 30

    await cache.get_or_load("old", loader)
    clock.now += 30 + 60 + 1
    await cache.get_or_load("new", loader)
    assert len(cache) == 1
