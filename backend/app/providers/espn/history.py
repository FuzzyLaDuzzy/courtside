"""ESPN mapping for past seasons: a player's year-by-year averages and a team's record."""

from __future__ import annotations

from typing import Any

from app.models import CareerSplit, SeasonLine, TeamRef
from app.parse import as_dict, as_list, dicts, dig, to_float, to_int, to_str
from app.providers.espn.mappers import map_team

# Made-attempted pairs ("avgFieldGoalsMade-avgFieldGoalsAttempted") are skipped: the
# percentages come in their own columns.
_FIELDS = {
    "gamesPlayed": "games",
    "gamesStarted": "starts",
    "avgMinutes": "minutes",
    "avgPoints": "points",
    "avgRebounds": "rebounds",
    "avgAssists": "assists",
    "avgSteals": "steals",
    "avgBlocks": "blocks",
    "avgTurnovers": "turnovers",
    "fieldGoalPct": "fg_pct",
    "threePointFieldGoalPct": "tp_pct",
    "freeThrowPct": "ft_pct",
}
_INT_FIELDS = {"games", "starts"}
# "7.1-14.7": made and attempted per game.
_PAIRS = {
    "avgFieldGoalsMade-avgFieldGoalsAttempted": ("fgm", "fga"),
    "avgThreePointFieldGoalsMade-avgThreePointFieldGoalsAttempted": ("tpm", "tpa"),
    "avgFreeThrowsMade-avgFreeThrowsAttempted": ("ftm", "fta"),
}


def _line(names: list[str], values: list[Any], **fixed: Any) -> SeasonLine:
    fields: dict[str, Any] = {}
    for name, value in zip(names, values, strict=False):
        field = _FIELDS.get(name)
        if field:
            fields[field] = to_int(value) if field in _INT_FIELDS else to_float(value)
        elif name in _PAIRS and isinstance(value, str) and "-" in value:
            made, attempted = value.split("-", 1)
            fields[_PAIRS[name][0]] = to_float(made)
            fields[_PAIRS[name][1]] = to_float(attempted)
    fields["games"] = fields.get("games") or 0
    return SeasonLine(**fixed, **fields)


def map_career(raw: Any) -> CareerSplit:
    """A player's per-game averages by season, newest first, plus the career line."""
    data = as_dict(raw)
    by_slug: dict[str, TeamRef] = {}
    for slug, team in as_dict(data.get("teams")).items():
        ref = map_team(team)
        if ref:
            by_slug[str(slug)] = ref
    by_id = {team.id: team for team in by_slug.values()}

    averages = next((c for c in dicts(data.get("categories")) if c.get("name") == "averages"), None)
    if averages is None:
        return CareerSplit()
    names = [to_str(name) or "" for name in as_list(averages.get("names"))]

    seasons: list[SeasonLine] = []
    for row in dicts(averages.get("statistics")):
        year = to_int(dig(row, "season", "year"))
        label = to_str(dig(row, "season", "displayName"))
        if not year or not label:
            continue
        slug = to_str(row.get("teamSlug")) or ""
        team = by_slug.get(slug) or by_id.get(to_str(row.get("teamId")) or "")
        # A season split by a trade has one row per team, then a "2020-21 Totals" row.
        total = team is None and "total" in slug.lower()
        seasons.append(
            _line(names, as_list(row.get("stats")), season=year, label=label, team=team, total=total)
        )
    seasons.sort(key=lambda line: -line.season)  # stable: a season's team rows keep their order

    totals = as_list(averages.get("totals"))
    career = _line(names, totals, season=0, label="Career", total=True) if totals else None
    return CareerSplit(seasons=seasons, career=career)


def map_record(raw: Any) -> str | None:
    """Overall record ("53-29") from ESPN's core-API record list."""
    for item in dicts(dig(raw, "items")):
        if item.get("type") == "total" or item.get("name") == "overall":
            return to_str(item.get("summary"))
    return None
