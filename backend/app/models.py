"""Provider-neutral domain models served by the Courtside API.

Field names are snake_case in Python and camelCase on the wire.
"""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field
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


class WinProbPoint(ApiModel):
    """The home team's chance of winning (0-1) after a play."""

    elapsed: int  # seconds of game time played
    home: float
    period: int
    clock: str | None = None
    home_score: int = 0
    away_score: int = 0


class WinProbability(ApiModel):
    pregame_home: float | None = None
    points: list[WinProbPoint] = []


class Run(ApiModel):
    """A scoring run: one team outscoring the other by 8 or more (10-0, 12-2, 16-5)."""

    team_id: str
    points: int  # scored by the team on the run
    allowed: int  # scored by the other team meanwhile
    start_elapsed: int  # seconds of game time
    end_elapsed: int
    start_period: int
    start_clock: str
    end_period: int
    end_clock: str
    home_before: int
    away_before: int
    home_after: int
    away_after: int
    ongoing: bool = False  # a live game, and nobody has stopped it yet


class GameRating(ApiModel):
    """How exciting a game was: a 0-10 rating once it's over; close late and runs while it's live."""

    game_id: str
    final: bool
    score: float | None = None
    label: str | None = None  # "Instant classic", "Thriller", "Good game", "Comfortable", ...
    tags: list[str] = []  # "Overtime", "Comeback", "Down to the wire", "12 lead changes"
    lead_changes: int = 0
    winner_lowest: float | None = None  # the winner's lowest chance of winning along the way
    close_late: bool = False  # live: within 5 points with 5 minutes or less left (or overtime)
    current_run: Run | None = None  # live: a run still going


class DayRatings(ApiModel):
    date: str
    games: list[GameRating] = []


class Shot(ApiModel):
    """A field-goal attempt and where on the half court it was taken from."""

    id: str  # the play's id
    team_id: str
    player_id: str | None = None
    player: str | None = None
    x: float  # feet across the court, 0-50 (the basket is at 25)
    y: float  # feet from the baseline (the basket is at 5.25)
    made: bool
    points: int  # 2 or 3
    period: int
    clock: str
    description: str | None = None


class Play(ApiModel):
    """One line of the play-by-play, with the score after it."""

    id: str
    period: int
    clock: str
    team_id: str | None = None  # none for end of period, official timeouts, reviews
    text: str
    scoring: bool = False
    away_score: int
    home_score: int


class InjuredPlayer(ApiModel):
    id: str
    name: str
    injury: str  # "Out (Groin)", like PlayerProfile.injury


class TeamInjuries(ApiModel):
    """A team's injury report as ESPN has it today (not as it was on game day)."""

    team_id: str
    players: list[InjuredPlayer] = []


class SeriesGame(ApiModel):
    id: str
    date: str
    state: str  # "pre", "in" or "post"
    status: str  # ESPN's short status: "Final", "Final/OT", "Postponed", a tip-off time
    away_id: str
    home_id: str
    away_score: int | None = None  # none before tip-off
    home_score: int | None = None
    winner_id: str | None = None


class SeasonSeries(ApiModel):
    """Every meeting of the two teams in a season (or a playoff round), with ESPN's summary."""

    title: str
    summary: str | None = None  # "MIA leads series 1-0"
    games: list[SeriesGame] = []


class GameDetail(ApiModel):
    game: GameSummary
    attendance: int | None = None
    teams: list[TeamBox] = []
    leaders: list[TeamLeaders] = []
    win_probability: WinProbability | None = None
    shots: list[Shot] = []
    rating: GameRating | None = None
    runs: list[Run] = []
    plays: list[Play] = []
    injuries: list[TeamInjuries] = []  # away, then home
    series: list[SeasonSeries] = []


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


class TeamSchedule(ApiModel):
    """Every game of the team's season, in date order (regular season, then playoffs)."""

    team: TeamRef
    games: list[GameSummary] = []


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


# -------------------------------------------------------------------------- AI


class AIStatus(ApiModel):
    enabled: bool
    provider: str | None = None
    model: str | None = None


StoryKind = Literal["recap", "live", "preview"]


class GameStory(ApiModel):
    game_id: str
    kind: StoryKind
    text: str
    model: str
    generated_at: datetime


class AskRequest(ApiModel):
    question: str = Field(min_length=3, max_length=300)
    game_id: str | None = Field(default=None, pattern=r"^\d{1,12}$")
    player_id: str | None = Field(default=None, pattern=r"^\d{1,12}$")
    team_id: str | None = Field(default=None, pattern=r"^\d{1,12}$")


class AskAnswer(ApiModel):
    question: str
    answer: str
    model: str
    sources: list[str]


# ----------------------------------------------------------------- simulations


class SeasonGame(ApiModel):
    """One regular-season game, as the season simulation sees it."""

    id: str
    date: datetime | None = None
    home: str  # team ids
    away: str
    state: GameState = "pre"
    home_score: int | None = None
    away_score: int | None = None


class SimTeam(ApiModel):
    team: TeamRef
    conference: str
    wins: int
    losses: int
    rating: float  # points per game better than an average team, on a neutral floor
    uncertainty: float  # standard deviation of that rating
    games_left: int
    division: str | None = None
    #: Season points scored minus allowed (a tiebreaker).
    point_diff: int = 0
    #: Games still to be put on the schedule (the NBA Cup knockout rounds leave
    #: dates to be set in December); simulated against an average opponent.
    unscheduled: int = 0


class SimGame(ApiModel):
    id: str
    date: datetime | None = None
    home: str
    away: str


class SeasonSimInput(ApiModel):
    """Everything the browser needs to simulate the rest of the season."""

    season: str | None = None
    updated: datetime
    home_court: float  # points
    game_sd: float  # spread of single-game margins around the expected margin
    teams: list[SimTeam]
    remaining: list[SimGame]
    #: head_to_head[i][j]: wins by teams[i] over teams[j] so far (the first tiebreaker).
    head_to_head: list[list[int]] = []


class TeamRates(ApiModel):
    """Per-game averages for a team (or for its opponents), for the game simulation."""

    games: int = 0
    points: float = 0
    fgm: float = 0
    fga: float = 0
    tpm: float = 0
    tpa: float = 0
    ftm: float = 0
    fta: float = 0
    oreb: float = 0
    dreb: float = 0
    ast: float = 0
    tov: float = 0
    stl: float = 0
    blk: float = 0


class SimPlayer(ApiModel):
    """A player's per-game averages this season."""

    id: str
    name: str
    short_name: str
    position: str | None = None
    headshot: str | None = None
    games: int = 0
    minutes: float = 0
    points: float = 0
    fgm: float = 0
    fga: float = 0
    tpm: float = 0
    tpa: float = 0
    ftm: float = 0
    fta: float = 0
    reb: float = 0
    ast: float = 0
    stl: float = 0
    blk: float = 0
    tov: float = 0
    injury: str | None = None
    #: Played for more than one team that season.
    traded: bool = False
    #: Finished the season with another team (still listed: they played here).
    left: bool = False


class MatchupTeam(ApiModel):
    team: TeamRef
    record: str | None = None
    offense: TeamRates
    defense: TeamRates  # what opponents average against this team
    players: list[SimPlayer] = []


class Matchup(ApiModel):
    away: MatchupTeam
    home: MatchupTeam
    league: TeamRates  # the average team
    home_court: float


# --------------------------------------------------------------------- history


class SeasonLine(ApiModel):
    """A player's per-game averages for one season (with one team, or all of them)."""

    season: int  # the year the season ends: 2026 = 2025-26
    label: str  # "2025-26"
    team: TeamRef | None = None
    #: The combined line of a season split between teams (after a trade).
    total: bool = False
    games: int = 0
    starts: int | None = None
    minutes: float | None = None
    points: float | None = None
    rebounds: float | None = None
    assists: float | None = None
    steals: float | None = None
    blocks: float | None = None
    turnovers: float | None = None
    fg_pct: float | None = None
    tp_pct: float | None = None
    ft_pct: float | None = None
    # Made and attempted per game.
    fgm: float | None = None
    fga: float | None = None
    tpm: float | None = None
    tpa: float | None = None
    ftm: float | None = None
    fta: float | None = None


class CareerSplit(ApiModel):
    seasons: list[SeasonLine] = []  # newest first
    career: SeasonLine | None = None


class PlayerSeasons(ApiModel):
    regular: CareerSplit
    playoffs: CareerSplit


class TeamSeason(ApiModel):
    """Who played for a team in a past season, with their per-game averages there."""

    season: int
    label: str
    team: TeamRef
    record: str | None = None
    players: list[SimPlayer] = []


# ------------------------------------------------------------------ backtest


class CalibrationBin(ApiModel):
    """Games whose favourite had a chance in [low, high): how often the favourite won."""

    low: float
    high: float
    predicted: float
    actual: float
    games: int


class MonthScore(ApiModel):
    month: str  # YYYY-MM
    games: int
    accuracy: float
    brier: float


class Upset(ApiModel):
    game_id: str
    date: datetime | None = None
    favorite: TeamRef
    underdog: TeamRef
    chance: float
    favorite_score: int
    underdog_score: int


class GameBacktest(ApiModel):
    """Every game of a season, predicted the day before it was played."""

    games: int
    accuracy: float  # how often the favourite won
    brier: float  # mean squared error of the probabilities (coin flip: 0.25)
    log_loss: float
    home_accuracy: float  # "the home team wins"
    home_brier: float  # the home-win rate so far, as a forecast
    record_accuracy: float  # "the better record wins"
    calibration: list[CalibrationBin] = []
    by_month: list[MonthScore] = []
    upsets: list[Upset] = []


class Checkpoint(ApiModel):
    date: str  # YYYY-MM-DD
    label: str
    input: SeasonSimInput


class SeasonOutcome(ApiModel):
    wins: dict[str, int]
    losses: dict[str, int]
    playoffs: list[str]
    finalists: list[str]
    champion: str | None = None


class Backtest(ApiModel):
    season: str
    generated: datetime
    games: GameBacktest
    checkpoints: list[Checkpoint]
    outcome: SeasonOutcome


# ---------------------------------------------------------------------- alerts


class FirebaseWeb(ApiModel):
    """What a browser needs to sign up for alerts: Firebase's public settings, no secrets."""

    api_key: str
    project_id: str
    messaging_sender_id: str
    app_id: str
    vapid_key: str


class AlertsStatus(ApiModel):
    enabled: bool
    web: FirebaseWeb | None = None


class AlertRequest(ApiModel):
    # A Firebase installation id (browsers) or registration token (the Android app).
    device: str = Field(pattern=r"^[A-Za-z0-9_:-]+$", min_length=10, max_length=4096)
    topic: str = Field(pattern=r"^(team|game)-[0-9]{1,12}$")
    on: bool
