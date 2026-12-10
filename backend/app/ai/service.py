"""AI features: game stories (recap / live take / preview) and Ask Courtside."""

from __future__ import annotations

import asyncio
import hashlib
import logging
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, timedelta
from typing import Any

from app.ai import prompts
from app.ai.client import AIUnavailable, Chat
from app.ai.limits import AskLimiter
from app.cache import CacheResult, TTLCache
from app.models import AIStatus, AskAnswer, AskRequest, GameStory, StoryKind
from app.providers.base import NotFound
from app.service import StatsService
from app.timeutil import league_today

log = logging.getLogger(__name__)

STORY_TTL: dict[StoryKind, int] = {"recap": 7 * 86_400, "live": 180, "preview": 6 * 3_600}
ASK_TTL = 600


class AIService:
    def __init__(
        self,
        stats: StatsService,
        chat: Chat | None,
        cache: TTLCache,
        limiter: AskLimiter,
        story_limiter: AskLimiter,
        now: Callable[[], datetime] = lambda: datetime.now(UTC),
    ) -> None:
        self.stats = stats
        self.chat = chat
        self.cache = cache
        self.limiter = limiter
        self.story_limiter = story_limiter
        self._now = now

    def status(self) -> AIStatus:
        if not self.chat:
            return AIStatus(enabled=False)
        return AIStatus(enabled=True, provider=self.chat.provider, model=self.chat.model)

    def _require(self) -> Chat:
        if not self.chat:
            raise AIUnavailable("AI is not set up on this server")
        return self.chat

    # ------------------------------------------------------------------ stories

    async def game_story(self, game_id: str, visitor: str) -> CacheResult[GameStory]:
        chat = self._require()
        detail = (await self.stats.game(game_id)).value
        state = detail.game.status.state
        if state in ("postponed", "canceled"):
            raise NotFound("No story for a postponed or canceled game")
        kind: StoryKind = "recap" if state == "post" else "live" if state == "in" else "preview"

        async def load() -> tuple[GameStory, int]:
            # Only writing counts: a cached story is free. When the limit is hit, the
            # cache serves the last story it had (a live take a few minutes old).
            self.story_limiter.check(visitor)
            text = await chat.complete(prompts.STORY_SYSTEM[kind], prompts.game_facts(detail))
            story = GameStory(
                game_id=game_id, kind=kind, text=text, model=chat.model, generated_at=self._now()
            )
            return story, STORY_TTL[kind]

        return await self.cache.get_or_load(f"ai:story:{game_id}:{kind}", load)

    # ---------------------------------------------------------------------- ask

    async def ask(self, request: AskRequest, visitor: str) -> AskAnswer:
        chat = self._require()
        question = " ".join(request.question.split())

        ids = f"{request.game_id}|{request.player_id}|{request.team_id}"
        key = "ai:ask:" + hashlib.sha1(f"{question.lower()}|{ids}".encode()).hexdigest()

        async def load() -> tuple[AskAnswer, int]:
            self.limiter.check(visitor)  # only questions the model answers count
            context, sources = await self._context(request)
            user = "\n\n".join(context) + f"\n\nQuestion: {question}"
            answer = await chat.complete(prompts.ASK_SYSTEM, user, max_tokens=400, temperature=0.3)
            return AskAnswer(question=question, answer=answer, model=chat.model, sources=sources), ASK_TTL

        return (await self.cache.get_or_load(key, load)).value

    async def _context(self, request: AskRequest) -> tuple[list[str], list[str]]:
        """Facts for a question: the page's subject first (if any), then league-wide data."""
        today = league_today(self._now())
        yesterday = (datetime.strptime(today, "%Y%m%d") - timedelta(days=1)).strftime("%Y%m%d")

        jobs: list[tuple[str, Awaitable[Any], Callable[[Any], str]]] = []
        if request.game_id:
            jobs.append(
                ("this game", self.stats.game(request.game_id), lambda r: prompts.game_facts(r.value))
            )
        if request.player_id:
            jobs.append(
                ("this player", self.stats.player(request.player_id), lambda r: prompts.player_facts(r.value))
            )
        if request.team_id:
            jobs.append(
                ("this team", self.stats.team(request.team_id), lambda r: prompts.team_facts(r.value))
            )
        jobs += [
            ("standings", self.stats.standings(), lambda r: prompts.standings_facts(r.value)),
            ("league leaders", self.stats.leaders(), lambda r: prompts.leaders_facts(r.value)),
            (
                "today's games",
                self.stats.scoreboard(today),
                lambda r: prompts.scoreboard_facts(r.value, "today"),
            ),
            (
                "yesterday's games",
                self.stats.scoreboard(yesterday),
                lambda r: prompts.scoreboard_facts(r.value, "yesterday"),
            ),
        ]
        results = await asyncio.gather(*(job for _, job, _ in jobs), return_exceptions=True)

        context: list[str] = []
        sources: list[str] = []
        for (name, _, render), result in zip(jobs, results, strict=True):
            if isinstance(result, BaseException):
                log.info("Ask context %s unavailable: %s", name, result)
                continue
            context.append(render(result))
            sources.append(name)
        return context, sources
