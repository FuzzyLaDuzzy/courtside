"""Which alert a game is in right now.

One reading of the game is enough: news that has passed stops being true, so after an ESPN outage
nobody gets "Tip-off" in the 3rd quarter. Sending each alert once is the watcher's job.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

from app.models import GameSummary

Kind = Literal["start", "halftime", "close", "final"]

# How long an alert is still worth delivering to a phone that was off, in seconds.
TTL: dict[Kind, int] = {"start": 600, "halftime": 900, "close": 300, "final": 43_200}

CLOSE_SECONDS = 5 * 60
CLOSE_POINTS = 5


@dataclass(frozen=True, slots=True)
class Alert:
    kind: Kind
    title: str
    text: str

    @property
    def ttl(self) -> int:
        return TTL[self.kind]


def current_alert(game: GameSummary) -> Alert | None:
    status = game.status
    away, home = game.away.score or 0, game.home.score or 0
    score = f"{game.away.team.abbreviation} {away}–{home} {game.home.team.abbreviation}"

    if status.state == "post":
        return Alert("final", score, f"Final, {_overtime(status.period)}" if status.period > 4 else "Final")
    if status.state != "in":
        return None
    if status.phase == "halftime":
        return Alert("halftime", score, "Halftime")
    if status.period <= 1:
        return Alert("start", f"{game.away.team.abbreviation} @ {game.home.team.abbreviation}", "Tip-off")
    if status.period >= 4 and abs(away - home) <= CLOSE_POINTS:
        if status.phase == "end_period" and away == home:
            return Alert("close", score, "Heading to overtime")
        left = _seconds(status.clock)
        if left is not None and 0 < left <= CLOSE_SECONDS:
            period = {4: "the 4th", 5: "overtime"}.get(status.period) or _overtime(status.period)
            return Alert("close", score, f"{left // 60}:{left % 60:02d} left in {period}")
    return None


def _overtime(period: int) -> str:
    return "OT" if period == 5 else f"{period - 4}OT"


def _seconds(clock: str | None) -> int | None:
    """ "2:41" -> 161, "45.2" -> 45 (ESPN shows tenths in the last minute)."""
    minutes, _, seconds = (clock or "").rpartition(":")
    try:
        return int(minutes or 0) * 60 + int(float(seconds))
    except ValueError:
        return None
