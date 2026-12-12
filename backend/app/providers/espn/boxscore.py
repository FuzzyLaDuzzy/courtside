"""Game summary (box score) mapping: ``/summary?event={id}``."""

from __future__ import annotations

from typing import Any

from app.models import BoxPlayer, GameDetail, TeamBox, TeamGameStats, TeamLeaders, TeamSeasonStats
from app.parse import as_dict, as_list, dicts, dig, to_bool, to_float, to_int, to_str
from app.providers.espn.athletes import map_injuries
from app.providers.espn.flow import map_flow
from app.providers.espn.mappers import (
    HEADSHOT_SMALL,
    athlete_headshot,
    map_event,
    map_leader,
    position_abbr,
    sized_image,
)
from app.providers.espn.plays import map_plays
from app.providers.espn.series import map_season_series
from app.providers.espn.shots import map_shots
from app.providers.espn.sim import map_win_probability
from app.providers.espn.stats import stat_fields, stat_line

# Team box score statistics (by ESPN "name") beyond the shared stat keys.
_TEAM_EXTRA = {
    "totalTurnovers": "tov",  # includes team turnovers; preferred over "turnovers"
    "pointsInPaint": "points_in_paint",
    "fastBreakPoints": "fast_break_points",
    "turnoverPoints": "points_off_turnovers",
    "largestLead": "largest_lead",
}

_TEAM_SEASON = {
    "avgPoints": "points",
    "avgPointsAgainst": "points_against",
    "fieldGoalPct": "fg_pct",
    "threePointFieldGoalPct": "tp_pct",
    "avgRebounds": "rebounds",
    "avgAssists": "assists",
    "avgSteals": "steals",
    "avgBlocks": "blocks",
    "avgTotalTurnovers": "turnovers",
}


def _box_player(row: dict[str, Any], keys: list[Any]) -> BoxPlayer | None:
    athlete = as_dict(row.get("athlete"))
    athlete_id = to_str(athlete.get("id"))
    if not athlete_id:
        return None
    values = as_list(row.get("stats"))
    did_not_play = bool(to_bool(row.get("didNotPlay"), False)) or not values
    return BoxPlayer(
        id=athlete_id,
        name=to_str(athlete.get("displayName")) or to_str(athlete.get("shortName")) or "",
        short_name=to_str(athlete.get("shortName")) or to_str(athlete.get("displayName")) or "",
        jersey=to_str(athlete.get("jersey")),
        position=position_abbr(athlete.get("position")),
        headshot=sized_image(athlete_headshot(athlete), *HEADSHOT_SMALL),
        starter=bool(to_bool(row.get("starter"), False)),
        did_not_play=did_not_play,
        # ESPN fills "reason" for everyone; it only means something for DNPs.
        reason=to_str(row.get("reason")) if did_not_play else None,
        ejected=bool(to_bool(row.get("ejected"), False)),
        stats=None if did_not_play else stat_line(keys, values),
    )


def _players(group: Any) -> tuple[list[BoxPlayer], Any]:
    statistics = as_dict(dig(group, "statistics", 0))
    keys = as_list(statistics.get("keys"))
    players = [p for p in (_box_player(row, keys) for row in dicts(statistics.get("athletes"))) if p]
    totals = stat_line(keys, as_list(statistics.get("totals")))
    return players, totals


def _team_stats(statistics: list[dict[str, Any]]) -> tuple[TeamGameStats | None, TeamSeasonStats | None]:
    by_name = {to_str(s.get("name")): s.get("displayValue") for s in statistics}
    if "fieldGoalsMade-fieldGoalsAttempted" in by_name:
        fields: dict[str, Any] = stat_fields(list(by_name.keys()), list(by_name.values()))
        for name, field in _TEAM_EXTRA.items():
            if name in by_name and to_int(by_name[name]) is not None:
                fields[field] = to_int(by_name[name])
        return TeamGameStats(**fields), None
    if "avgPoints" in by_name:
        season: dict[str, Any] = {field: to_float(by_name.get(name)) for name, field in _TEAM_SEASON.items()}
        season["streak"] = to_str(by_name.get("streak"))
        season["last_ten"] = to_str(by_name.get("Last Ten Games"))
        return None, TeamSeasonStats(**season)
    return None, None


def map_game_detail(raw: Any) -> GameDetail | None:
    data = as_dict(raw)
    game = map_event(data.get("header"))
    if game is None:
        return None

    if game.venue is None:
        game.venue = to_str(dig(data, "gameInfo", "venue", "fullName"))
    attendance = to_int(dig(data, "gameInfo", "attendance"))

    boxes: dict[str, TeamBox] = {}

    def box_for(team_id: str) -> TeamBox:
        return boxes.setdefault(team_id, TeamBox(team_id=team_id))

    for entry in dicts(dig(data, "boxscore", "teams")):
        team_id = to_str(dig(entry, "team", "id"))
        if team_id:
            box = box_for(team_id)
            box.stats, box.season = _team_stats(dicts(entry.get("statistics")))

    for group in dicts(dig(data, "boxscore", "players")):
        team_id = to_str(dig(group, "team", "id"))
        if team_id:
            box = box_for(team_id)
            box.players, box.totals = _players(group)

    leaders: list[TeamLeaders] = []
    for entry in dicts(data.get("leaders")):
        team_id = to_str(dig(entry, "team", "id"))
        if not team_id:
            continue
        found = [leader for leader in (map_leader(c) for c in dicts(entry.get("leaders"))) if leader]
        leaders.append(TeamLeaders(team_id=team_id, leaders=found))

    rating, runs = map_flow(data, game)
    order = [game.away.team.id, game.home.team.id]
    rank = {team_id: i for i, team_id in enumerate(order)}
    return GameDetail(
        game=game,
        attendance=attendance or None,
        teams=sorted((b for b in boxes.values() if b.team_id in rank), key=lambda b: rank[b.team_id]),
        leaders=sorted((t for t in leaders if t.team_id in rank), key=lambda t: rank[t.team_id]),
        win_probability=map_win_probability(data),
        shots=map_shots(data),
        rating=rating,
        runs=runs,
        plays=map_plays(data),
        injuries=sorted((t for t in map_injuries(data) if t.team_id in rank), key=lambda t: rank[t.team_id]),
        series=map_season_series(data),
    )
