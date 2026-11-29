"""Season stats for a head-to-head game simulation."""

from __future__ import annotations

from app.models import Matchup, MatchupTeam, RosterPlayer, SimPlayer, Standings, TeamRates, TeamRef
from app.providers.base import NotFound
from app.sim.season import DEFAULT_HOME_COURT

ROTATION = 13  # deepest bench the simulation uses


def league_average(stats: dict[str, tuple[TeamRates, TeamRates]]) -> TeamRates:
    own = [line for line, _ in stats.values() if line.games]
    if not own:
        return TeamRates()
    fields = TeamRates.model_fields
    averaged = {
        name: sum(getattr(line, name) for line in own) / len(own) for name in fields if name != "games"
    }
    return TeamRates(games=round(sum(line.games for line in own) / len(own)), **averaged)


def rotation(players: list[SimPlayer], roster: list[RosterPlayer] | None) -> list[SimPlayer]:
    """Players who have actually played, most minutes first, with today's injury status."""
    injuries = {p.id: p.injury for p in roster or [] if p.injury}
    active = [p for p in players if p.games > 0 and p.minutes > 0 and not p.left]
    active.sort(key=lambda p: p.minutes, reverse=True)
    return [p.model_copy(update={"injury": injuries.get(p.id)}) for p in active[:ROTATION]]


def _record(standings: Standings | None, team_id: str) -> str | None:
    for conference in standings.conferences if standings else []:
        for entry in conference.entries:
            if entry.team.id == team_id:
                return f"{entry.wins}-{entry.losses}"
    return None


def build_matchup(
    away_id: str,
    home_id: str,
    teams: list[TeamRef],
    stats: dict[str, tuple[TeamRates, TeamRates]],
    players: dict[str, list[SimPlayer]],
    standings: Standings | None,
    rosters: dict[str, list[RosterPlayer]],
    home_court: float = DEFAULT_HOME_COURT,
) -> Matchup:
    refs = {team.id: team for team in teams}

    def side(team_id: str) -> MatchupTeam:
        team = refs.get(team_id)
        if team is None or team_id not in stats:
            raise NotFound(f"No season stats for team {team_id}")
        offense, defense = stats[team_id]
        return MatchupTeam(
            team=team,
            record=_record(standings, team_id),
            offense=offense,
            defense=defense,
            players=rotation(players.get(team_id, []), rosters.get(team_id)),
        )

    return Matchup(
        away=side(away_id), home=side(home_id), league=league_average(stats), home_court=home_court
    )
