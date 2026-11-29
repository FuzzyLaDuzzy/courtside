"""Provider-neutral standings math: win percentage, games behind, ordering."""

from __future__ import annotations

from collections.abc import Sequence

from app.models import StandingsEntry


def win_pct(wins: int, losses: int) -> float | None:
    games = wins + losses
    return round(wins / games, 3) if games else None


def games_behind(wins: int, losses: int, leader_wins: int, leader_losses: int) -> float:
    """Classic GB: half the gap in (wins - losses) to the leader. Never negative."""
    return max(0.0, ((leader_wins - wins) + (losses - leader_losses)) / 2)


def rank(entries: Sequence[StandingsEntry]) -> list[StandingsEntry]:
    """Order by playoff seed when every team has one, else by record; fill pct and GB."""
    for entry in entries:
        entry.win_pct = win_pct(entry.wins, entry.losses)

    def by_record(e: StandingsEntry) -> tuple[float, int, int]:
        return (-(e.win_pct or 0.0), -e.wins, e.losses)

    seeded = all(e.seed is not None for e in entries) and len({e.seed for e in entries}) == len(entries)
    ordered = sorted(entries, key=(lambda e: e.seed or 0) if seeded else by_record)
    if not ordered:
        return []

    leader = min(ordered, key=lambda e: (-(e.wins - e.losses), -e.wins))
    for entry in ordered:
        entry.games_behind = games_behind(entry.wins, entry.losses, leader.wins, leader.losses)
    return ordered
