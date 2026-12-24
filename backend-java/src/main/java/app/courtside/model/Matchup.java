package app.courtside.model;

import java.util.List;
import org.jspecify.annotations.Nullable;

/**
 * Two teams' seasons, for the browser to simulate a game between them.
 *
 * @param league the average team
 */
public record Matchup(MatchupTeam away, MatchupTeam home, TeamRates league, double homeCourt) {

    /** @param defense what opponents average against this team */
    public record MatchupTeam(
            TeamRef team, @Nullable String record, TeamRates offense, TeamRates defense, List<SimPlayer> players) {}
}
