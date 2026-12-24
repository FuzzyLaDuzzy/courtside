package app.courtside.model;

import java.time.Instant;
import java.util.List;
import org.jspecify.annotations.Nullable;

/**
 * What the browser needs to simulate the rest of the season.
 *
 * @param homeCourt the home team's advantage, in points
 * @param gameSd how much single games scatter around the expected margin
 * @param headToHead {@code headToHead[i][j]}: wins of {@code teams[i]} over {@code teams[j]}, the first tiebreaker
 */
public record SeasonSimInput(
        @Nullable String season,
        Instant updated,
        double homeCourt,
        double gameSd,
        List<SimTeam> teams,
        List<SimGame> remaining,
        List<List<Integer>> headToHead) {

    /**
     * @param rating points per game better than an average team, on a neutral floor
     * @param uncertainty the standard deviation of that rating
     * @param pointDiff points scored minus allowed, a tiebreaker
     * @param unscheduled games without a date yet (the NBA Cup leaves some open until December)
     */
    public record SimTeam(
            TeamRef team,
            String conference,
            int wins,
            int losses,
            double rating,
            double uncertainty,
            int gamesLeft,
            @Nullable String division,
            int pointDiff,
            int unscheduled) {}

    public record SimGame(String id, @Nullable Instant date, String home, String away) {}
}
