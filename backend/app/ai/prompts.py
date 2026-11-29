"""Prompts and compact fact sheets for the AI features.

The model only ever sees facts built here from Courtside's own data, and is told
to use nothing else: that keeps stories accurate and the prompts small (cheap on
free tiers).
"""

from __future__ import annotations

from datetime import datetime

from app.models import (
    BoxPlayer,
    GameDetail,
    GameSummary,
    GameTeam,
    LeagueLeaders,
    PlayerDetail,
    Scoreboard,
    Standings,
    StatLine,
    TeamBox,
    TeamDetail,
)
from app.timeutil import LEAGUE_TZ

STYLE = (
    "Use ONLY the facts provided. Never invent quotes, injuries, streaks, history or anything not in the data. "
    "Plain text, no markdown, no headline, no emojis."
)

STORY_SYSTEM = {
    "recap": "You are a sharp basketball writer for a scores app. Write a 3-4 sentence recap of this finished "
    "game: the result, how it was won (use the quarter-by-quarter scores and team stats), and the standout "
    "players with their numbers. " + STYLE,
    "live": "You are a basketball writer for a scores app. In 2-3 sentences, say how this game in progress is "
    "going: the score and period, the momentum shown by the quarter scores, and who is playing well so far. "
    + STYLE,
    "preview": "You are a basketball writer for a scores app. Write a 3 sentence preview of this upcoming game "
    "using the teams' records, season averages and leaders. You may say which way the numbers lean, but do not "
    "predict a final score. " + STYLE,
}

ASK_SYSTEM = (
    "You answer questions for the Courtside basketball app, using ONLY the data provided below (this season's "
    "standings, league leaders, recent games, and sometimes one game, player or team in detail). If the answer "
    "is not in the data, say so briefly and suggest where in the app to look (a team page, a player page, "
    "Standings or Players). Answer in under 120 words, plain text, no markdown tables."
)


# ------------------------------------------------------------------ helpers


def _n(value: float | int | None, digits: int = 1) -> str:
    if value is None:
        return "n/a"
    return f"{value:.{digits}f}" if isinstance(value, float) else str(value)


def _pct(made: int | None, attempted: int | None) -> str:
    if made is None or not attempted:
        return "n/a"
    return f"{100 * made / attempted:.1f}%"


def game_score(s: StatLine) -> float:
    """John Hollinger's Game Score: one number for a box score line."""
    v = lambda x: x or 0  # noqa: E731
    dreb = s.dreb if s.dreb is not None else max(0, v(s.reb) - v(s.oreb))
    return (
        v(s.points)
        + 0.4 * v(s.fgm)
        - 0.7 * v(s.fga)
        - 0.4 * (v(s.fta) - v(s.ftm))
        + 0.7 * v(s.oreb)
        + 0.3 * dreb
        + v(s.stl)
        + 0.7 * v(s.ast)
        + 0.7 * v(s.blk)
        - 0.4 * v(s.pf)
        - v(s.tov)
    )


def _player_line(player: BoxPlayer, team: str) -> str:
    s = player.stats or StatLine()
    parts = [
        f"{_n(s.points)} pts",
        f"{_n(s.reb)} reb",
        f"{_n(s.ast)} ast",
        f"{_n(s.fgm)}-{_n(s.fga)} FG",
        f"{_n(s.tpm)}-{_n(s.tpa)} 3PT",
    ]
    if s.stl:
        parts.append(f"{s.stl} stl")
    if s.blk:
        parts.append(f"{s.blk} blk")
    if s.minutes is not None:
        parts.append(f"{s.minutes} min")
    if s.plus_minus is not None:
        parts.append(f"{s.plus_minus:+d}")
    return f"- {player.name} ({team}): " + ", ".join(parts)


def _top_players(box: TeamBox, count: int = 3) -> list[BoxPlayer]:
    played = [p for p in box.players if p.stats and not p.did_not_play]
    return sorted(played, key=lambda p: game_score(p.stats or StatLine()), reverse=True)[:count]


def _status(game: GameSummary) -> str:
    s = game.status
    period = "" if not s.period else (f"Q{s.period}" if s.period <= 4 else f"OT{s.period - 4}")
    if s.state == "post":
        return "Final" + (f" ({period})" if s.period > 4 else "")
    if s.state == "in":
        if s.phase == "halftime":
            return "Halftime"
        return f"In progress, {period} {s.clock or ''}".strip()
    return f"Scheduled, tip-off {_eastern(game.date) if game.date else 'TBD'}"


def _eastern(moment: datetime) -> str:
    """Tip-off in US Eastern time, how the league itself lists games."""
    local = moment.astimezone(LEAGUE_TZ)
    return f"{local:%a %b} {local.day}, {local.hour % 12 or 12}:{local:%M %p} ET"


def _team_label(side: GameTeam) -> str:
    record = f", {side.record}" if side.record else ""
    return f"{side.team.display_name} ({side.team.abbreviation}{record})"


# ------------------------------------------------------------- fact sheets


def game_facts(detail: GameDetail) -> str:
    g = detail.game
    away, home = g.away, g.home
    lines = [
        f"Game: {_team_label(away)} at {_team_label(home)}. Status: {_status(g)}.",
    ]
    if g.status.state in ("in", "post"):
        lines.append(
            f"Score: {away.team.abbreviation} {_n(away.score)}, {home.team.abbreviation} {_n(home.score)}."
        )
    if away.linescores or home.linescores:
        lines.append(
            f"By quarter: {away.team.abbreviation} {away.linescores}; {home.team.abbreviation} {home.linescores}."
        )
    extras = [x for x in (g.note, g.venue and f"at {g.venue}") if x]
    if extras:
        lines.append("Context: " + "; ".join(extras) + ".")

    boxes = {box.team_id: box for box in detail.teams}
    for side in (away, home):
        box = boxes.get(side.team.id)
        if not box:
            continue
        abbr = side.team.abbreviation
        if box.stats:
            st = box.stats
            lines.append(
                f"{abbr} team stats: FG {_pct(st.fgm, st.fga)}, 3P {_pct(st.tpm, st.tpa)}, FT {_pct(st.ftm, st.fta)}, "
                f"{_n(st.reb)} reb, {_n(st.ast)} ast, {_n(st.tov)} turnovers, {_n(st.points_in_paint)} paint pts, "
                f"{_n(st.fast_break_points)} fast-break pts, largest lead {_n(st.largest_lead)}."
            )
        if box.season:
            ss = box.season
            lines.append(
                f"{abbr} season averages: {_n(ss.points)} pts, {_n(ss.points_against)} allowed, "
                f"FG {_n(ss.fg_pct)}%, 3P {_n(ss.tp_pct)}%, {_n(ss.rebounds)} reb, {_n(ss.assists)} ast; "
                f"streak {ss.streak or 'n/a'}, last 10 {ss.last_ten or 'n/a'}."
            )
        top = _top_players(box)
        if top:
            lines.append(f"{abbr} top performers:")
            lines.extend(_player_line(p, abbr) for p in top)

    for entry in detail.leaders:
        if entry.leaders and g.status.state == "pre":
            abbr = next(
                (s.team.abbreviation for s in (away, home) if s.team.id == entry.team_id), entry.team_id
            )
            leaders = ", ".join(f"{leader.name} {leader.value} {leader.stat}" for leader in entry.leaders)
            lines.append(f"{abbr} season leaders: {leaders}.")
    return "\n".join(lines)


def standings_facts(standings: Standings) -> str:
    lines = ["Standings (seed. team W-L, games behind, streak):"]
    for conference in standings.conferences:
        teams = "; ".join(
            f"{e.seed or '?'}. {e.team.display_name} {e.wins}-{e.losses}, GB {_n(e.games_behind)}, {e.streak or '-'}"
            for e in conference.entries
        )
        lines.append(f"{conference.name}: {teams}")
    return "\n".join(lines)


def leaders_facts(leaders: LeagueLeaders, top: int = 5) -> str:
    lines = ["League leaders:"]
    for category in leaders.categories:
        entries = "; ".join(
            f"{e.rank}. {e.name} ({e.team.abbreviation if e.team else '?'}) {e.display_value}"
            for e in category.leaders[:top]
        )
        lines.append(f"{category.title}: {entries}")
    return "\n".join(lines)


def scoreboard_facts(board: Scoreboard, label: str) -> str:
    if not board.games:
        return f"Games {label} ({board.date}): none."
    games = []
    for g in board.games:
        if g.status.state in ("in", "post"):
            games.append(
                f"{g.away.team.abbreviation} {_n(g.away.score)} at {g.home.team.abbreviation} {_n(g.home.score)} "
                f"({_status(g)})"
            )
        else:
            games.append(f"{g.away.team.abbreviation} at {g.home.team.abbreviation} ({_status(g)})")
    return f"Games {label} ({board.date}): " + "; ".join(games) + "."


def player_facts(player: PlayerDetail) -> str:
    p = player.profile
    team = p.team.display_name if p.team else "no team"
    lines = [
        f"Player: {p.name}, {p.position or 'position n/a'}, {team}, age {_n(p.age)}, {p.experience or ''}".strip(
            ", "
        ),
    ]
    if p.injury:
        lines.append(f"Injury status: {p.injury}.")
    for label, avg in (("This season", player.averages), ("Career", player.career)):
        if avg:
            lines.append(
                f"{label} averages ({_n(avg.games_played)} games): {_n(avg.points)} pts, {_n(avg.rebounds)} reb, "
                f"{_n(avg.assists)} ast, {_n(avg.steals)} stl, {_n(avg.blocks)} blk, FG {_n(avg.fg_pct)}%, "
                f"3P {_n(avg.tp_pct)}%, FT {_n(avg.ft_pct)}%, {_n(avg.minutes)} min."
            )
    if player.games:
        lines.append("Last games (newest first):")
        for game in player.games[:5]:
            s = game.stats
            where = "vs" if game.home else "at"
            opponent = game.opponent.abbreviation if game.opponent else "?"
            result = f"{game.result} {_n(game.team_score)}-{_n(game.opponent_score)}" if game.result else ""
            day = game.date.astimezone(LEAGUE_TZ).date().isoformat() if game.date else "?"
            lines.append(
                f"- {day} {where} {opponent} {result}: {_n(s.points)} pts, {_n(s.reb)} reb, {_n(s.ast)} ast, "
                f"{_n(s.fgm)}-{_n(s.fga)} FG"
            )
    return "\n".join(lines)


def team_facts(team: TeamDetail) -> str:
    t = team.team
    lines = [
        f"Team: {t.display_name}. Record {team.record.overall or 'n/a'} (home {team.record.home or 'n/a'}, "
        f"road {team.record.road or 'n/a'}). {team.standing or ''}".strip()
    ]
    if team.coach:
        lines.append(f"Coach: {team.coach}.")

    def describe(g: GameSummary) -> str:
        us, them = (g.home, g.away) if g.home.team.id == t.id else (g.away, g.home)
        where = "vs" if us.home_away == "home" else "at"
        if g.status.state == "post":
            result = "W" if (us.score or 0) > (them.score or 0) else "L"
            return f"{where} {them.team.abbreviation} {result} {_n(us.score)}-{_n(them.score)}"
        return f"{where} {them.team.abbreviation} ({_status(g)})"

    if team.last_games:
        lines.append("Last games: " + "; ".join(describe(g) for g in team.last_games) + ".")
    if team.next_games:
        lines.append("Next games: " + "; ".join(describe(g) for g in team.next_games) + ".")
    if team.roster:
        roster = ", ".join(
            f"{p.name} ({p.position or '?'}){' - ' + p.injury if p.injury else ''}" for p in team.roster
        )
        lines.append(f"Roster: {roster}.")
    return "\n".join(lines)
