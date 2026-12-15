"""Team list, team page (info + roster + schedule), standings and search mapping."""

from __future__ import annotations

from typing import Any

from app.models import (
    ConferenceStandings,
    GameSummary,
    PlayerHit,
    RosterPlayer,
    StandingsEntry,
    TeamOverview,
    TeamRecord,
    TeamRef,
)
from app.parse import as_dict, as_list, dicts, dig, to_bool, to_float, to_int, to_str
from app.providers.espn.mappers import (
    HEADSHOT_SMALL,
    athlete_headshot,
    map_event,
    map_team,
    position_abbr,
    sized_image,
)
from app.standings_calc import rank

# ------------------------------------------------------------------------ teams


def map_team_list(raw: Any) -> list[TeamRef]:
    teams: list[TeamRef] = []
    for league in dicts(dig(raw, "sports", 0, "leagues")):
        for item in dicts(league.get("teams")):
            entry = as_dict(item.get("team")) or item
            if to_bool(entry.get("isAllStar"), False) or to_bool(entry.get("isActive"), True) is False:
                continue
            team = map_team(entry)
            if team and all(t.id != team.id for t in teams):
                teams.append(team)
    return sorted(teams, key=lambda t: t.display_name)


def _record(team: dict[str, Any]) -> TeamRecord:
    items = dicts(dig(team, "record", "items"))
    by_type = {to_str(item.get("type")): item for item in items}
    total = as_dict(by_type.get("total"))
    stats = {to_str(s.get("name")): s.get("value") for s in dicts(total.get("stats"))}
    return TeamRecord(
        overall=to_str(total.get("summary")),
        home=to_str(dig(by_type.get("home"), "summary")),
        road=to_str(dig(by_type.get("road"), "summary")),
        wins=to_int(stats.get("wins")),
        losses=to_int(stats.get("losses")),
    )


def _roster_player(raw: dict[str, Any]) -> RosterPlayer | None:
    athlete_id = to_str(raw.get("id"))
    if not athlete_id:
        return None
    injury = as_dict(dig(raw, "injuries", 0))
    injury_status = to_str(injury.get("status"))
    return RosterPlayer(
        id=athlete_id,
        name=to_str(raw.get("displayName")) or to_str(raw.get("fullName")) or "",
        jersey=to_str(raw.get("jersey")),
        position=position_abbr(raw.get("position")),
        position_name=to_str(dig(raw, "position", "displayName")),
        headshot=sized_image(athlete_headshot(raw), *HEADSHOT_SMALL),
        height=to_str(raw.get("displayHeight")),
        weight=to_str(raw.get("displayWeight")),
        age=to_int(raw.get("age")),
        experience=to_int(dig(raw, "experience", "years")),
        injury=injury_status,
    )


def _roster(raw: Any) -> list[RosterPlayer]:
    athletes = as_list(dig(raw, "athletes"))
    # Older responses group athletes by position: [{"position": ..., "items": [...]}]
    if athletes and all(isinstance(a, dict) and "items" in a for a in athletes):
        athletes = [item for group in athletes for item in as_list(group.get("items"))]
    players = [p for p in (_roster_player(a) for a in dicts(athletes)) if p]
    return sorted(players, key=lambda p: (p.name.split(" ")[-1], p.name))


def _coach(raw: Any) -> str | None:
    coach = as_dict(dig(raw, "coach", 0))
    name = " ".join(part for part in (to_str(coach.get("firstName")), to_str(coach.get("lastName"))) if part)
    return name or None


def map_team_overview(team_raw: Any, roster_raw: Any) -> TeamOverview | None:
    team_data = as_dict(dig(team_raw, "team")) or as_dict(team_raw)
    team = map_team(team_data)
    if team is None:
        return None
    return TeamOverview(
        team=team,
        record=_record(team_data),
        # The roster's line first: the team address gets some wrong ("5th in Eastern Conference Division").
        standing=to_str(dig(roster_raw, "team", "standingSummary"))
        or to_str(team_data.get("standingSummary")),
        venue=to_str(dig(team_data, "franchise", "venue", "fullName")),
        coach=_coach(roster_raw),
        roster=_roster(roster_raw),
    )


def map_schedule(*raws: Any) -> list[GameSummary]:
    """All games from one or more schedule responses (e.g. regular season + playoffs), by date."""
    games: dict[str, GameSummary] = {}
    for raw in raws:
        for event in as_list(dig(raw, "events")):
            game = map_event(event)
            if game:
                games[game.id] = game
    return sorted(games.values(), key=lambda g: (g.date is None, g.date))


# -------------------------------------------------------------------- standings

_STANDINGS_STATS = {
    "playoffSeed": "seed",
    "wins": "wins",
    "losses": "losses",
    "streak": "streak",
    "Home": "home",
    "Road": "road",
    "Last Ten Games": "last_ten",
    "avgPointsFor": "points_for",
    "avgPointsAgainst": "points_against",
    "differential": "differential",
    "clincher": "clincher",
}
_TEXT = {"streak", "home", "road", "last_ten", "clincher"}
_INT = {"seed", "wins", "losses"}


def _entry(raw: dict[str, Any]) -> StandingsEntry | None:
    team = map_team(raw.get("team"))
    if team is None:
        return None
    fields: dict[str, Any] = {}
    for stat in dicts(raw.get("stats")):
        field = _STANDINGS_STATS.get(str(stat.get("name") or stat.get("type")))
        if not field:
            continue
        if field in _TEXT:
            fields[field] = to_str(stat.get("displayValue")) or to_str(stat.get("summary"))
        elif field in _INT:
            fields[field] = to_int(stat.get("value"), to_int(stat.get("displayValue")))
        else:
            fields[field] = to_float(stat.get("value"), to_float(stat.get("displayValue")))
    fields["wins"] = fields.get("wins") or 0
    fields["losses"] = fields.get("losses") or 0
    if fields.get("clincher") in ("-", ""):
        fields["clincher"] = None
    return StandingsEntry(team=team, **fields)


def _short_conference(name: str, abbreviation: str | None) -> str:
    if abbreviation:
        return abbreviation
    return name.replace(" Conference", "")


def map_standings(raw: Any) -> tuple[str | None, list[ConferenceStandings]]:
    conferences: list[ConferenceStandings] = []
    for child in dicts(dig(raw, "children")):
        name = to_str(child.get("name")) or "Conference"
        entries = [e for e in (_entry(r) for r in dicts(dig(child, "standings", "entries"))) if e]
        conferences.append(
            ConferenceStandings(
                id=to_str(child.get("id")) or name,
                name=name,
                short_name=_short_conference(name, to_str(child.get("abbreviation"))),
                entries=rank(entries),
            )
        )
    # East first, then West, regardless of upstream order.
    conferences.sort(key=lambda c: (0 if c.short_name.lower().startswith("e") else 1, c.name))
    season = to_str(dig(raw, "seasons", 0, "displayName")) or to_str(dig(raw, "season", "displayName"))
    return season, conferences


# ----------------------------------------------------------------------- search


def map_player_search(raw: Any) -> list[PlayerHit]:
    hits: list[PlayerHit] = []
    for item in dicts(dig(raw, "items")):
        if to_str(item.get("type")) not in (None, "player"):
            continue
        player_id = to_str(item.get("id"))
        if not player_id:
            continue
        core = dig(item, "teamRelationships", 0, "core")
        hits.append(
            PlayerHit(
                id=player_id,
                name=to_str(item.get("displayName")) or to_str(item.get("shortName")) or "",
                team=map_team(core) if isinstance(core, dict) else None,
                position=position_abbr(item.get("position")),
                jersey=to_str(item.get("jersey")),
                headshot=sized_image(athlete_headshot(item), *HEADSHOT_SMALL),
                active=not to_bool(item.get("isRetired"), False),
            )
        )
    return hits


def map_divisions(raw: Any) -> dict[str, str]:
    """Team id -> division name, from standings requested with ``level=3``."""
    result: dict[str, str] = {}
    for conference in dicts(dig(raw, "children")):
        for division in dicts(conference.get("children")):
            name = to_str(division.get("name"))
            for entry in dicts(dig(division, "standings", "entries")):
                team_id = to_str(dig(entry, "team", "id"))
                if name and team_id:
                    result[team_id] = name
    return result
