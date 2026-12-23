package app.courtside.sim;

import app.courtside.model.Matchup;
import app.courtside.model.Matchup.MatchupTeam;
import app.courtside.model.RosterPlayer;
import app.courtside.model.SimPlayer;
import app.courtside.model.Standings;
import app.courtside.model.StandingsEntry;
import app.courtside.model.TeamRates;
import app.courtside.model.TeamRef;
import app.courtside.model.TeamStats;
import app.courtside.provider.NotFoundException;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.function.ToDoubleFunction;
import org.jspecify.annotations.Nullable;

/** Two teams' season stats and rotations, for the head-to-head simulation. */
public final class Matchups {

    /** The deepest bench the simulation uses. */
    private static final int ROTATION = 13;

    private Matchups() {}

    /**
     * @param stats by team id, for the whole league
     * @param players everyone who played for each team this season
     * @param rosters only for today's injuries; a team may be missing
     */
    public static Matchup build(
            String awayId,
            String homeId,
            List<TeamRef> teams,
            Map<String, TeamStats> stats,
            Map<String, List<SimPlayer>> players,
            Standings standings,
            Map<String, List<RosterPlayer>> rosters) {
        return new Matchup(
                side(awayId, teams, stats, players, standings, rosters),
                side(homeId, teams, stats, players, standings, rosters),
                average(stats.values()),
                RatingModel.DEFAULT_HOME_COURT);
    }

    private static MatchupTeam side(
            String teamId,
            List<TeamRef> teams,
            Map<String, TeamStats> stats,
            Map<String, List<SimPlayer>> players,
            Standings standings,
            Map<String, List<RosterPlayer>> rosters) {
        TeamStats season = stats.get(teamId);
        TeamRef team = teams.stream().filter(candidate -> candidate.id().equals(teamId)).findFirst().orElse(null);
        if (team == null || season == null) {
            throw new NotFoundException("No season stats for team " + teamId);
        }
        return new MatchupTeam(
                team,
                record(standings, teamId),
                season.own(),
                season.opponents(),
                rotation(players.getOrDefault(teamId, List.of()), rosters.getOrDefault(teamId, List.of())));
    }

    private static @Nullable String record(Standings standings, String teamId) {
        return standings.conferences().stream()
                .flatMap(conference -> conference.entries().stream())
                .filter(entry -> entry.team().id().equals(teamId))
                .findFirst()
                .map((StandingsEntry entry) -> entry.wins() + "-" + entry.losses())
                .orElse(null);
    }

    /** Whoever has played for the team and is still there, most minutes first, with today's injuries. */
    private static List<SimPlayer> rotation(List<SimPlayer> players, List<RosterPlayer> roster) {
        return players.stream()
                .filter(player -> player.averages().games() > 0 && player.averages().minutes() > 0 && !player.left())
                .sorted(Comparator.comparingDouble((SimPlayer player) -> player.averages().minutes()).reversed())
                .limit(ROTATION)
                .map(player -> player.withInjury(injury(roster, player.id())))
                .toList();
    }

    private static @Nullable String injury(List<RosterPlayer> roster, String playerId) {
        return roster.stream()
                .filter(player -> player.id().equals(playerId))
                .findFirst()
                .map(RosterPlayer::injury)
                .orElse(null);
    }

    private static TeamRates average(Collection<TeamStats> stats) {
        List<TeamRates> teams = stats.stream().map(TeamStats::own).filter(team -> team.games() > 0).toList();
        return new TeamRates(
                (int) Math.rint(average(teams, TeamRates::games)),
                average(teams, TeamRates::points),
                average(teams, TeamRates::fgm),
                average(teams, TeamRates::fga),
                average(teams, TeamRates::tpm),
                average(teams, TeamRates::tpa),
                average(teams, TeamRates::ftm),
                average(teams, TeamRates::fta),
                average(teams, TeamRates::oreb),
                average(teams, TeamRates::dreb),
                average(teams, TeamRates::ast),
                average(teams, TeamRates::tov),
                average(teams, TeamRates::stl),
                average(teams, TeamRates::blk));
    }

    private static double average(List<TeamRates> teams, ToDoubleFunction<TeamRates> stat) {
        return teams.stream().mapToDouble(stat).average().orElse(0);
    }
}
