"""Watches today's games and sends each alert once."""

from __future__ import annotations

import asyncio
import logging

from app.alerts.firebase import AlertsError, Firebase
from app.alerts.rules import Kind, current_alert
from app.service import StatsService
from app.timeutil import league_today

log = logging.getLogger(__name__)


class Watcher:
    def __init__(self, service: StatsService, firebase: Firebase) -> None:
        self._service = service
        self._firebase = firebase
        # Today's games and what has been sent for each. Kept in memory: after a restart the first
        # look at a game only notes where it stands, so nothing is sent twice.
        self._sent: dict[str, set[Kind]] = {}

    async def run(self) -> None:
        while True:
            try:
                wait = await self.check()
            except Exception as exc:  # ESPN is down, most likely: the next look may work
                log.warning("Game alerts: could not look at the games (%s)", type(exc).__name__)
                wait = self._service.settings.ttl_live
            await asyncio.sleep(wait)

    async def check(self) -> float:
        """Look at today's games, send what's new, and say how many seconds to wait."""
        result = await self._service.scoreboard(league_today())
        before, now = self._sent, {}
        for game in result.value.games:
            sent = now[game.id] = before.get(game.id, set())
            alert = current_alert(game)
            if alert is None or alert.kind in sent:
                continue
            if game.id in before:
                try:
                    await self._firebase.send(game, alert)
                except AlertsError as exc:
                    log.warning("Game alerts: %s of game %s not sent (%s)", alert.kind, game.id, exc)
                    continue  # still true at the next look: tried again
                log.info("Game alerts: %s sent for game %s", alert.kind, game.id)
            sent.add(alert.kind)
        self._sent = now
        # With every game over the answer lasts a day, but tomorrow's games start sooner than that.
        return min(result.ttl or self._service.settings.ttl_live, self._service.settings.ttl_upcoming)
