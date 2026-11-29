"""Provider-neutral domain models served by the Courtside API.

Field names are snake_case in Python and camelCase on the wire.
"""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel

GameState = Literal["pre", "in", "post", "postponed", "canceled"]
GamePhase = Literal["halftime", "end_period"]


class ApiModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class TeamRef(ApiModel):
    id: str
    abbreviation: str
    name: str
    display_name: str
    location: str | None = None
    color: str | None = None
    alt_color: str | None = None
    logo: str | None = None
    logo_dark: str | None = None


class GameStatus(ApiModel):
    state: GameState = "pre"
    phase: GamePhase | None = None
    period: int = 0
    clock: str | None = None
    detail: str | None = None
    completed: bool = False


class Leader(ApiModel):
    athlete_id: str
    name: str
    short_name: str
    headshot: str | None = None
    value: str
    stat: str


class GameTeam(ApiModel):
    team: TeamRef
    home_away: Literal["home", "away"]
    score: int | None = None
    winner: bool | None = None
    record: str | None = None
    linescores: list[int] = []
    leader: Leader | None = None


class GameSummary(ApiModel):
    id: str
    date: datetime | None = None
    status: GameStatus
    home: GameTeam
    away: GameTeam
    venue: str | None = None
    broadcast: str | None = None
    note: str | None = None


class Scoreboard(ApiModel):
    date: str
    games: list[GameSummary]


class Calendar(ApiModel):
    season: str | None = None
    dates: list[str]


# ------------------------------------------------------------------ box scores


class StatLine(ApiModel):
    """One player's (or a team's) counting stats. ``None`` means not reported."""

    minutes: int | None = None
    points: int | None = None
    fgm: int | None = None
    fga: int | None = None
    tpm: int | None = None
    tpa: int | None = None
    ftm: int | None = None
    fta: int | None = None
    oreb: int | None = None
    dreb: int | None = None
    reb: int | None = None
    ast: int | None = None
    stl: int | None = None
    blk: int | None = None
    tov: int | None = None
    pf: int | None = None
    plus_minus: int | None = None


class BoxPlayer(ApiModel):
    id: str
    name: str
    short_name: str
    jersey: str | None = None
    position: str | None = None
    headshot: str | None = None
    starter: bool = False
    did_not_play: bool = False
    reason: str | None = None
    ejected: bool = False
    stats: StatLine | None = None


class TeamGameStats(StatLine):
    points_in_paint: int | None = None
    fast_break_points: int | None = None
    points_off_turnovers: int | None = None
    largest_lead: int | None = None


class TeamSeasonStats(ApiModel):
    """Season per-game averages, shown before tip-off."""

    points: float | None = None
    points_against: float | None = None
    fg_pct: float | None = None
    tp_pct: float | None = None
    rebounds: float | None = None
    assists: float | None = None
    steals: float | None = None
    blocks: float | None = None
    turnovers: float | None = None
    streak: str | None = None
    last_ten: str | None = None


class TeamBox(ApiModel):
    team_id: str
    players: list[BoxPlayer] = []
    totals: StatLine | None = None
    stats: TeamGameStats | None = None
    season: TeamSeasonStats | None = None


class TeamLeaders(ApiModel):
    team_id: str
    leaders: list[Leader] = []


class GameDetail(ApiModel):
    game: GameSummary
    attendance: int | None = None
    teams: list[TeamBox] = []
    leaders: list[TeamLeaders] = []


# --------------------------------------------------------------------- players


class SeasonAverages(ApiModel):
    games_played: int | None = None
    minutes: float | None = None
    points: float | None = None
    rebounds: float | None = None
    assists: float | None = None
    steals: float | None = None
    blocks: float | None = None
    turnovers: float | None = None
    fouls: float | None = None
    fg_pct: float | None = None
    tp_pct: float | None = None
    ft_pct: float | None = None


SeasonType = Literal["regular", "postseason", "preseason", "other"]


class PlayerGame(ApiModel):
    id: str
    date: datetime | None = None
    opponent: TeamRef | None = None
    home: bool | None = None
    result: Literal["W", "L", "T"] | None = None
    team_score: int | None = None
    opponent_score: int | None = None
    season_type: SeasonType = "regular"
    note: str | None = None
    stats: StatLine


class PlayerProfile(ApiModel):
    id: str
    name: str
    first_name: str | None = None
    last_name: str | None = None
    jersey: str | None = None
    position: str | None = None
    position_abbr: str | None = None
    headshot: str | None = None
    team: TeamRef | None = None
    height: str | None = None
    weight: str | None = None
    age: int | None = None
    birth_date: str | None = None
    birth_place: str | None = None
    college: str | None = None
    draft: str | None = None
    experience: str | None = None
    status: str | None = None
    injury: str | None = None


class PlayerOverview(ApiModel):
    profile: PlayerProfile
    season: str | None = None
    averages: SeasonAverages | None = None
    career: SeasonAverages | None = None


class PlayerDetail(PlayerOverview):
    games: list[PlayerGame] = []


# ----------------------------------------------------------------------- teams


class TeamRecord(ApiModel):
    overall: str | None = None
    home: str | None = None
    road: str | None = None
    wins: int | None = None
    losses: int | None = None


class RosterPlayer(ApiModel):
    id: str
    name: str
    jersey: str | None = None
    position: str | None = None
    position_name: str | None = None
    headshot: str | None = None
    height: str | None = None
    weight: str | None = None
    age: int | None = None
    experience: int | None = None
    injury: str | None = None


class TeamOverview(ApiModel):
    team: TeamRef
    record: TeamRecord
    standing: str | None = None
    venue: str | None = None
    coach: str | None = None
    roster: list[RosterPlayer] = []


class TeamDetail(TeamOverview):
    last_games: list[GameSummary] = []
    next_games: list[GameSummary] = []


class TeamList(ApiModel):
    teams: list[TeamRef]


# ------------------------------------------------------------------- standings


class StandingsEntry(ApiModel):
    team: TeamRef
    seed: int | None = None
    wins: int = 0
    losses: int = 0
    win_pct: float | None = None
    games_behind: float | None = None
    streak: str | None = None
    home: str | None = None
    road: str | None = None
    last_ten: str | None = None
    points_for: float | None = None
    points_against: float | None = None
    differential: float | None = None
    clincher: str | None = None


class ConferenceStandings(ApiModel):
    id: str
    name: str
    short_name: str
    entries: list[StandingsEntry]


class Standings(ApiModel):
    season: str | None = None
    conferences: list[ConferenceStandings]


# ---------------------------------------------------------------------- search


class PlayerHit(ApiModel):
    id: str
    name: str
    team: TeamRef | None = None
    position: str | None = None
    jersey: str | None = None
    headshot: str | None = None
    active: bool = True


class SearchResults(ApiModel):
    query: str
    players: list[PlayerHit]


# --------------------------------------------------------------------- leaders


class LeaderEntry(ApiModel):
    rank: int
    athlete_id: str
    name: str
    short_name: str
    headshot: str | None = None
    position: str | None = None
    jersey: str | None = None
    team: TeamRef | None = None
    value: float | None = None
    display_value: str


class LeaderCategory(ApiModel):
    key: str
    label: str
    title: str
    leaders: list[LeaderEntry]


class LeagueLeaders(ApiModel):
    season: str | None = None
    categories: list[LeaderCategory]
