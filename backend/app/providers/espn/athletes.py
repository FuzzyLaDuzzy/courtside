"""Player mapping: athlete bio, overview (season averages) and game log."""

from __future__ import annotations

from typing import Any

from app.models import (
    InjuredPlayer,
    PlayerGame,
    PlayerOverview,
    PlayerProfile,
    SeasonAverages,
    SeasonType,
    TeamInjuries,
)
from app.parse import as_dict, as_list, dicts, dig, to_datetime, to_float, to_int, to_str
from app.providers.espn.mappers import athlete_headshot, map_team, position_abbr, sized_image
from app.providers.espn.stats import stat_line

HEADSHOT_LARGE = (520, 378)

_AVERAGE_FIELDS = {
    "gamesPlayed": "games_played",
    "avgMinutes": "minutes",
    "avgPoints": "points",
    "avgRebounds": "rebounds",
    "avgAssists": "assists",
    "avgSteals": "steals",
    "avgBlocks": "blocks",
    "avgTurnovers": "turnovers",
    "avgFouls": "fouls",
    "fieldGoalPct": "fg_pct",
    "threePointPct": "tp_pct",
    "threePointFieldGoalPct": "tp_pct",
    "freeThrowPct": "ft_pct",
}


# ------------------------------------------------------------------------ profile


def injury_label(injury: dict[str, Any]) -> str | None:
    """ "Out (Groin)", or the status alone when ESPN gives no detail."""
    status = to_str(injury.get("status"))
    detail = to_str(dig(injury, "details", "type")) or to_str(injury.get("type"))
    if not status:
        return None
    return f"{status} ({detail})" if detail else status


def _injury(athlete: dict[str, Any]) -> str | None:
    return injury_label(as_dict(dig(athlete, "injuries", 0)))


def map_injuries(raw: Any) -> list[TeamInjuries]:
    """Each team's injury report from a game summary (ESPN's report of today, not of game day)."""
    report: list[TeamInjuries] = []
    for entry in dicts(as_dict(raw).get("injuries")):
        team_id = to_str(dig(entry, "team", "id"))
        if not team_id:
            continue
        players: list[InjuredPlayer] = []
        for injury in dicts(entry.get("injuries")):
            athlete = as_dict(injury.get("athlete"))
            player_id = to_str(athlete.get("id"))
            label = injury_label(injury)
            if player_id and label:
                name = to_str(athlete.get("shortName")) or to_str(athlete.get("displayName")) or ""
                players.append(InjuredPlayer(id=player_id, name=name, injury=label))
        report.append(TeamInjuries(team_id=team_id, players=players))
    return report


def map_profile(raw: Any) -> PlayerProfile | None:
    athlete = as_dict(dig(raw, "athlete")) or as_dict(raw)
    athlete_id = to_str(athlete.get("id"))
    if not athlete_id:
        return None
    position = as_dict(athlete.get("position"))
    college = athlete.get("college")
    return PlayerProfile(
        id=athlete_id,
        name=to_str(athlete.get("displayName")) or to_str(athlete.get("fullName")) or "Unknown player",
        first_name=to_str(athlete.get("firstName")),
        last_name=to_str(athlete.get("lastName")),
        jersey=to_str(athlete.get("jersey")) or to_str(athlete.get("displayJersey")),
        position=to_str(position.get("displayName")) or to_str(position.get("name")),
        position_abbr=position_abbr(position),
        headshot=sized_image(athlete_headshot(athlete), *HEADSHOT_LARGE),
        team=map_team(athlete.get("team")),
        height=to_str(athlete.get("displayHeight")),
        weight=to_str(athlete.get("displayWeight")),
        age=to_int(athlete.get("age")),
        birth_date=to_str(athlete.get("displayDOB")),
        birth_place=to_str(athlete.get("displayBirthPlace")),
        college=to_str(dig(college, "name")) if isinstance(college, dict) else to_str(college),
        draft=to_str(athlete.get("displayDraft")),
        experience=to_str(athlete.get("displayExperience")),
        status=to_str(dig(athlete, "status", "name")),
        injury=_injury(athlete),
    )


def _averages(names: list[Any], values: list[Any]) -> SeasonAverages | None:
    fields: dict[str, Any] = {}
    for name, value in zip(names, values, strict=False):
        field = _AVERAGE_FIELDS.get(str(name))
        if field:
            fields[field] = to_int(value) if field == "games_played" else to_float(value)
    if not any(v is not None for v in fields.values()):
        return None
    return SeasonAverages(**fields)


def map_overview(athlete_raw: Any, overview_raw: Any) -> PlayerOverview | None:
    profile = map_profile(athlete_raw)
    if profile is None:
        return None

    statistics = as_dict(dig(overview_raw, "statistics"))
    names = as_list(statistics.get("names"))
    splits = dicts(statistics.get("splits"))
    career_split = next((s for s in splits if to_str(s.get("displayName")) == "Career"), None)
    season_split = next((s for s in splits if to_str(s.get("displayName")) == "Regular Season"), None)
    if season_split is None:
        season_split = next((s for s in splits if s is not career_split), None)

    return PlayerOverview(
        profile=profile,
        season=to_str(dig(athlete_raw, "season", "displayName"))
        or to_str(dig(athlete_raw, "season", "year")),
        averages=_averages(names, as_list(dig(season_split, "stats"))) if season_split else None,
        career=_averages(names, as_list(dig(career_split, "stats"))) if career_split else None,
    )


# ----------------------------------------------------------------------- game log


def _season_type(display_name: str | None) -> SeasonType:
    name = (display_name or "").lower()
    if "preseason" in name:
        return "preseason"
    if "postseason" in name or "playoff" in name:
        return "postseason"
    if "regular" in name:
        return "regular"
    return "other"


def _game(event_id: str, details: dict[str, Any], keys: list[Any], values: list[Any], kind: SeasonType):
    line = stat_line(keys, values)
    if line is None:
        return None
    team_id = to_str(dig(details, "team", "id"))
    home_id = to_str(details.get("homeTeamId"))
    home_score, away_score = to_int(details.get("homeTeamScore")), to_int(details.get("awayTeamScore"))
    at_vs = to_str(details.get("atVs"))
    is_home = (team_id == home_id) if team_id and home_id else (at_vs == "vs" if at_vs else None)
    result = to_str(details.get("gameResult"))
    return PlayerGame(
        id=event_id,
        date=to_datetime(details.get("gameDate")),
        opponent=map_team(details.get("opponent")),
        home=is_home,
        result=result if result in ("W", "L", "T") else None,  # type: ignore[arg-type]
        team_score=home_score if is_home else away_score if is_home is not None else None,
        opponent_score=away_score if is_home else home_score if is_home is not None else None,
        season_type=kind,
        note=to_str(details.get("eventNote")),
        stats=line,
    )


def map_gamelog(raw: Any) -> list[PlayerGame]:
    """Games of the current season, newest first. Preseason only when nothing else exists."""
    data = as_dict(raw)
    keys = as_list(data.get("names"))
    details = as_dict(data.get("events"))
    games: list[PlayerGame] = []
    seen: set[str] = set()

    for season in dicts(data.get("seasonTypes")):
        kind = _season_type(to_str(season.get("displayName")))
        for category in dicts(season.get("categories")):
            for row in dicts(category.get("events")):
                event_id = to_str(row.get("eventId"))
                if not event_id or event_id in seen:
                    continue
                game = _game(event_id, as_dict(details.get(event_id)), keys, as_list(row.get("stats")), kind)
                if game:
                    seen.add(event_id)
                    games.append(game)

    real = [g for g in games if g.season_type != "preseason"]
    chosen = real or games
    chosen.sort(key=lambda g: (g.date is not None, g.date), reverse=True)
    return chosen
