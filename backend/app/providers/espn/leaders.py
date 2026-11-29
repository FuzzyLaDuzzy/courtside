"""League leaders mapping: ``/apis/site/v3/sports/basketball/nba/leaders``."""

from __future__ import annotations

from typing import Any

from app.models import LeaderCategory, LeaderEntry, LeagueLeaders
from app.parse import as_dict, dicts, dig, to_float, to_str
from app.providers.espn.mappers import HEADSHOT_SMALL, athlete_headshot, map_team, position_abbr, sized_image

# ESPN category name -> (our key, short label, title). Order is display order;
# categories not listed here are ignored.
CATEGORIES: dict[str, tuple[str, str, str]] = {
    "pointspergame": ("points", "PTS", "Points per game"),
    "reboundspergame": ("rebounds", "REB", "Rebounds per game"),
    "assistspergame": ("assists", "AST", "Assists per game"),
    "stealspergame": ("steals", "STL", "Steals per game"),
    "blockspergame": ("blocks", "BLK", "Blocks per game"),
    "3pointsmadepergame": ("threes", "3PM", "Threes made per game"),
    "fieldgoalpercentage": ("fgPct", "FG%", "Field goal %"),
    "3pointpct": ("tpPct", "3P%", "Three-point %"),
    "freethrowpct": ("ftPct", "FT%", "Free throw %"),
    "doubledouble": ("doubleDoubles", "DD", "Double-doubles"),
    "minutespergame": ("minutes", "MIN", "Minutes per game"),
}
ORDER = list(CATEGORIES)
PERCENT_KEYS = {"fgPct", "tpPct", "ftPct"}


def _entry(raw: dict[str, Any], rank: int, percent: bool = False) -> LeaderEntry | None:
    athlete = as_dict(raw.get("athlete"))
    athlete_id = to_str(athlete.get("id"))
    if not athlete_id:
        return None
    display = to_str(raw.get("displayValue")) or ""
    value = to_float(raw.get("value"), to_float(display))
    if percent and value is not None:
        # ESPN sends some percentages as fractions (0.625, shown as "0.6"): use 0-100.
        if value <= 1:
            value *= 100
        display = f"{value:.1f}"
    return LeaderEntry(
        rank=rank,
        athlete_id=athlete_id,
        name=to_str(athlete.get("displayName")) or to_str(athlete.get("fullName")) or "",
        short_name=to_str(athlete.get("shortName")) or to_str(athlete.get("displayName")) or "",
        headshot=sized_image(athlete_headshot(athlete), *HEADSHOT_SMALL),
        position=position_abbr(athlete.get("position")),
        jersey=to_str(athlete.get("jersey")),
        team=map_team(raw.get("team")) or map_team(athlete.get("team")),
        value=value,
        display_value=display,
    )


def map_leaders(raw: Any) -> LeagueLeaders:
    categories: list[LeaderCategory] = []
    for category in dicts(dig(raw, "leaders", "categories")):
        known = CATEGORIES.get((to_str(category.get("name")) or "").lower())
        if not known:
            continue
        key, label, title = known
        rows = enumerate(dicts(category.get("leaders")))
        entries = [e for e in (_entry(r, i + 1, key in PERCENT_KEYS) for i, r in rows) if e]
        if entries:
            categories.append(LeaderCategory(key=key, label=label, title=title, leaders=entries))
    rank = {CATEGORIES[name][0]: i for i, name in enumerate(ORDER)}
    categories.sort(key=lambda c: rank[c.key])
    season = to_str(dig(raw, "requestedSeason", "displayName")) or to_str(
        dig(raw, "currentSeason", "displayName")
    )
    return LeagueLeaders(season=season, categories=categories)
