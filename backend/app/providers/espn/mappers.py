"""Translate raw ESPN JSON into Courtside domain models.

Each mapper takes the decoded JSON as-is and never assumes a field exists:
a malformed game is skipped, a missing stat becomes ``None``.
"""

from __future__ import annotations

import re
from typing import Any

from app.models import (
    Calendar,
    GameState,
    GameStatus,
    GameSummary,
    GameTeam,
    Leader,
    Scoreboard,
    TeamRef,
)
from app.parse import (
    as_dict,
    as_list,
    dicts,
    dig,
    to_bool,
    to_color,
    to_datetime,
    to_int,
    to_str,
)

# -------------------------------------------------------------------------- images

_ESPN_IMAGE = re.compile(r"^https?://a\.espncdn\.com(/i/[^?#]+\.(?:png|jpe?g))$", re.IGNORECASE)

LOGO_SIZE = 128
HEADSHOT_SMALL = (160, 116)


def sized_image(url: str | None, width: int, height: int | None = None) -> str | None:
    """Rewrite an ESPN CDN image to its resizing endpoint (~10x smaller than the 500px originals)."""
    if not url:
        return None
    match = _ESPN_IMAGE.match(url)
    if not match:
        return url
    return f"https://a.espncdn.com/combiner/i?img={match.group(1)}&w={width}&h={height or width}"


_NO_POSITION = {"NA", "N/A", "-", "--", "UN"}


def position_abbr(raw: Any) -> str | None:
    """ESPN position abbreviation, with its "not available" placeholders treated as missing."""
    text = to_str(dig(raw, "abbreviation")) if isinstance(raw, dict) else to_str(raw)
    return None if text is None or text.upper() in _NO_POSITION else text


# --------------------------------------------------------------------------- teams


def pick_logo(logos: Any, *, dark: bool = False) -> str | None:
    """Choose the best logo from ESPN's ``logos`` list (prefer plain, non-scoreboard)."""
    candidates = [logo for logo in dicts(logos) if to_str(logo.get("href"))]
    if not candidates:
        return None

    def score(logo: dict[str, Any]) -> int:
        rel = {str(r) for r in as_list(logo.get("rel"))}
        points = 0
        if ("dark" in rel) == dark:
            points += 4
        if "default" in rel or ("full" in rel and len(rel - {"dark"}) <= 1):
            points += 2
        if "scoreboard" in rel:
            points -= 1
        if any(r.startswith(("primary_logo", "secondary_logo")) for r in rel):
            points -= 3
        return points

    return to_str(max(candidates, key=score).get("href"))


def map_team(raw: Any) -> TeamRef | None:
    team = as_dict(raw)
    team_id = to_str(team.get("id"))
    if not team_id:
        return None
    abbreviation = to_str(team.get("abbreviation")) or to_str(team.get("shortDisplayName")) or "TBD"
    name = to_str(team.get("name")) or to_str(team.get("shortDisplayName")) or abbreviation
    display = to_str(team.get("displayName")) or " ".join(
        part for part in (to_str(team.get("location")), name) if part
    )
    return TeamRef(
        id=team_id,
        abbreviation=abbreviation,
        name=name,
        display_name=display or abbreviation,
        location=to_str(team.get("location")),
        color=to_color(team.get("color")),
        alt_color=to_color(team.get("alternateColor")),
        logo=sized_image(to_str(team.get("logo")) or pick_logo(team.get("logos")), LOGO_SIZE),
        logo_dark=sized_image(
            to_str(team.get("logoDark")) or pick_logo(team.get("logos"), dark=True), LOGO_SIZE
        ),
    )


# -------------------------------------------------------------------------- status


def map_status(raw: Any) -> GameStatus:
    status = as_dict(raw)
    kind = as_dict(status.get("type"))
    name = (to_str(kind.get("name")) or "").upper()
    upstream_state = (to_str(kind.get("state")) or "pre").lower()

    state: GameState
    if "POSTPONED" in name:
        state = "postponed"
    elif "CANCELED" in name or "CANCELLED" in name:
        state = "canceled"
    elif upstream_state in ("pre", "in", "post"):
        state = upstream_state  # type: ignore[assignment]
    else:
        state = "pre"

    phase = None
    if name == "STATUS_HALFTIME":
        phase = "halftime"
    elif name == "STATUS_END_PERIOD":
        phase = "end_period"

    return GameStatus(
        state=state,
        phase=phase,
        period=to_int(status.get("period"), 0) or 0,
        clock=to_str(status.get("displayClock")) if state == "in" else None,
        detail=to_str(kind.get("shortDetail")) or to_str(kind.get("detail")),
        completed=bool(to_bool(kind.get("completed"), False)),
    )


# ---------------------------------------------------------------------- competitor


def _record_summary(competitor: dict[str, Any]) -> str | None:
    # Scoreboard uses "records", game summary header uses "record".
    records = dicts(competitor.get("records")) or dicts(competitor.get("record"))
    for record in records:
        if record.get("type") == "total" or record.get("name") == "overall":
            return to_str(record.get("summary")) or to_str(record.get("displayValue"))
    return to_str(dig(records, 0, "summary"))


def _linescores(competitor: dict[str, Any]) -> list[int]:
    lines = dicts(competitor.get("linescores"))
    if any("period" in line for line in lines):
        lines = sorted(lines, key=lambda line: to_int(line.get("period"), 0) or 0)
    scores = []
    for line in lines:
        value = to_int(line.get("value"))
        if value is None:
            value = to_int(line.get("displayValue"))
        scores.append(value if value is not None else 0)
    return scores


LEADER_LABELS = {
    "points": "PTS",
    "rebounds": "REB",
    "assists": "AST",
    "pointsPerGame": "PPG",
    "reboundsPerGame": "RPG",
    "assistsPerGame": "APG",
}


def athlete_headshot(athlete: dict[str, Any]) -> str | None:
    headshot = athlete.get("headshot")
    return to_str(dig(headshot, "href")) if isinstance(headshot, dict) else to_str(headshot)


def map_leader(category: Any) -> Leader | None:
    """Top athlete of an ESPN leader category (``{"name": "points", "leaders": [...]}``)."""
    name = to_str(dig(category, "name"))
    top = dig(category, "leaders", 0)
    athlete = as_dict(dig(top, "athlete"))
    athlete_id = to_str(athlete.get("id"))
    if not name or not athlete_id:
        return None
    return Leader(
        athlete_id=athlete_id,
        name=to_str(athlete.get("displayName")) or to_str(athlete.get("fullName")) or "",
        short_name=to_str(athlete.get("shortName")) or to_str(athlete.get("displayName")) or "",
        headshot=sized_image(athlete_headshot(athlete), *HEADSHOT_SMALL),
        value=to_str(dig(top, "displayValue")) or "",
        stat=LEADER_LABELS.get(name, name.upper()[:4]),
    )


def _points_leader(competitor: dict[str, Any]) -> Leader | None:
    for category in dicts(competitor.get("leaders")):
        if category.get("name") in ("points", "pointsPerGame"):
            leader = map_leader(category)
            if leader:
                return leader
    return None


def map_competitor(raw: Any, side: str, status: GameStatus) -> GameTeam | None:
    competitor = as_dict(raw)
    team = map_team(competitor.get("team"))
    if team is None:
        return None
    started = status.state in ("in", "post")
    return GameTeam(
        team=team,
        home_away="home" if side == "home" else "away",
        score=to_int(competitor.get("score")) if started else None,
        winner=to_bool(competitor.get("winner")) if status.state == "post" else None,
        record=_record_summary(competitor),
        linescores=_linescores(competitor) if started else [],
        leader=_points_leader(competitor),
    )


def _split_sides(competitors: list[dict[str, Any]]) -> tuple[Any, Any]:
    home = next((c for c in competitors if c.get("homeAway") == "home"), None)
    away = next((c for c in competitors if c.get("homeAway") == "away"), None)
    if home is None and away is None and len(competitors) == 2:
        # ESPN lists the home team first when homeAway is missing.
        home, away = competitors
    return home, away


def _broadcast(competition: dict[str, Any]) -> str | None:
    direct = to_str(competition.get("broadcast"))
    if direct:
        return direct
    broadcasts = dicts(competition.get("broadcasts"))
    national = [b for b in broadcasts if b.get("market") == "national"]
    names: list[str] = []
    for item in national or broadcasts:
        # Scoreboard: {"names": [...]}; game summary: {"media": {"shortName": ...}}
        candidates = as_list(item.get("names")) or [dig(item, "media", "shortName")]
        for name in candidates:
            text = to_str(name)
            if text and text not in names:
                names.append(text)
    return " · ".join(names[:2]) or None


# --------------------------------------------------------------------------- games


def map_event(raw: Any) -> GameSummary | None:
    event = as_dict(raw)
    game_id = to_str(event.get("id"))
    competition = as_dict(dig(event, "competitions", 0))
    if not game_id or not competition:
        return None

    status = map_status(event.get("status") or competition.get("status"))
    home_raw, away_raw = _split_sides(dicts(competition.get("competitors")))
    home = map_competitor(home_raw, "home", status)
    away = map_competitor(away_raw, "away", status)
    if home is None or away is None:
        return None
    if status.period == 0 and status.state in ("in", "post"):
        # The game-summary header omits "period" once a game is final; the
        # line score still tells how many periods (including OT) were played.
        status.period = max(len(home.linescores), len(away.linescores))

    return GameSummary(
        id=game_id,
        date=to_datetime(event.get("date") or competition.get("date")),
        status=status,
        home=home,
        away=away,
        venue=to_str(dig(competition, "venue", "fullName")),
        broadcast=_broadcast(competition),
        note=to_str(dig(competition, "notes", 0, "headline")) or to_str(event.get("gameNote")),
    )


def map_scoreboard(raw: Any, date: str) -> Scoreboard:
    games = [game for game in (map_event(e) for e in as_list(dig(raw, "events"))) if game]
    games.sort(key=lambda g: (g.date is None, g.date))
    return Scoreboard(date=date, games=games)


def map_calendar(raw: Any) -> Calendar:
    league = as_dict(dig(raw, "leagues", 0))
    dates: list[str] = []
    for entry in as_list(league.get("calendar")):
        # Day calendars are ISO strings; some leagues use {"startDate": ...} objects.
        stamp = to_str(entry) if not isinstance(entry, dict) else to_str(entry.get("startDate"))
        if stamp and len(stamp) >= 10:
            day = stamp[:10].replace("-", "")
            if day.isdigit() and day not in dates:
                dates.append(day)
    season = to_str(dig(league, "season", "displayName")) or to_str(dig(league, "season", "year"))
    return Calendar(season=season, dates=sorted(dates))
