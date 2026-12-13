"""A team's games as an iCalendar feed (RFC 5545) that phone calendars can subscribe to."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from app.models import GameSummary, TeamRef

GAME_LENGTH = timedelta(hours=2, minutes=30)
#: How often calendar apps should fetch the feed again (they may wait longer).
REFRESH = "PT6H"


def team_calendar(team: TeamRef, games: list[GameSummary], site: str, now: datetime) -> str:
    """Every dated game as an event titled from `team`'s side ("Knicks @ Heat (L 105-108)")."""
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Courtside//Team schedule//EN",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        f"X-WR-CALNAME:{_escape(team.display_name)}",
        f"REFRESH-INTERVAL;VALUE=DURATION:{REFRESH}",
        f"X-PUBLISHED-TTL:{REFRESH}",
    ]
    for game in games:
        if game.date is not None:
            lines += _event(team, game, site, now)
    lines.append("END:VCALENDAR")
    return "".join(_fold(line) + "\r\n" for line in lines)


def _event(team: TeamRef, game: GameSummary, site: str, now: datetime) -> list[str]:
    assert game.date is not None
    ours, theirs = (game.home, game.away) if game.home.team.id == team.id else (game.away, game.home)
    title = f"{ours.team.name} {'vs' if ours.home_away == 'home' else '@'} {theirs.team.name}"
    if game.status.state == "post" and ours.score is not None and theirs.score is not None:
        title += f" ({'W' if ours.score > theirs.score else 'L'} {ours.score}-{theirs.score})"
    elif game.status.state == "postponed":
        title += " (postponed)"
    link = f"{site}/game/{game.id}"
    about = ([f"TV: {game.broadcast}"] if game.broadcast else []) + [link]
    lines = [
        "BEGIN:VEVENT",
        f"UID:{game.id}@courtside",
        f"DTSTAMP:{_stamp(now)}",
        f"DTSTART:{_stamp(game.date)}",
        f"DTEND:{_stamp(game.date + GAME_LENGTH)}",
        f"SUMMARY:{_escape(title)}",
    ]
    if game.venue:
        lines.append(f"LOCATION:{_escape(game.venue)}")
    lines += [f"DESCRIPTION:{_escape(chr(10).join(about))}", f"URL:{link}"]
    if game.status.state == "canceled":
        lines.append("STATUS:CANCELLED")
    return [*lines, "END:VEVENT"]


def _stamp(moment: datetime) -> str:
    return moment.astimezone(UTC).strftime("%Y%m%dT%H%M%SZ")


def _escape(text: str) -> str:
    return text.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n")


def _fold(line: str) -> str:
    """Split lines over 75 octets; each continuation starts with a space. Never splits a character."""
    parts, part, size = [], "", 0
    for char in line:
        width = len(char.encode())
        if size + width > 75:
            parts.append(part)
            part, size = "", 1  # the leading space of the continuation line
        part += char
        size += width
    return "\r\n ".join([*parts, part])
