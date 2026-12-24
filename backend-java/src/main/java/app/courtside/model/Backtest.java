package app.courtside.model;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.jspecify.annotations.Nullable;

/**
 * A finished season replayed through the model, using only what was known on each day.
 *
 * @param checkpoints what the season simulation would have been given on a few dates
 */
public record Backtest(
        String season, Instant generated, GameBacktest games, List<Checkpoint> checkpoints, SeasonOutcome outcome) {

    /**
     * Every game, predicted the day before.
     *
     * @param accuracy how often the favourite won
     * @param brier the mean squared error of the probabilities; a coin flip scores 0.25
     * @param homeAccuracy how often the home team won
     * @param homeBrier the score of giving every home team the share of home wins so far
     * @param recordAccuracy how often the team with the better record won
     */
    public record GameBacktest(
            int games,
            double accuracy,
            double brier,
            double logLoss,
            double homeAccuracy,
            double homeBrier,
            double recordAccuracy,
            List<CalibrationBin> calibration,
            List<MonthScore> byMonth,
            List<Upset> upsets) {}

    /** Games whose favourite had a chance from low to high: the average chance, and how often they won. */
    public record CalibrationBin(double low, double high, double predicted, double actual, int games) {}

    /** @param month "2025-12" */
    public record MonthScore(String month, int games, double accuracy, double brier) {}

    /** @param chance the favourite's */
    public record Upset(
            String gameId,
            @Nullable Instant date,
            TeamRef favorite,
            TeamRef underdog,
            double chance,
            int favoriteScore,
            int underdogScore) {}

    /** @param label "Dec 1" */
    public record Checkpoint(LocalDate date, String label, SeasonSimInput input) {}

    /** How it ended, by team id. */
    public record SeasonOutcome(
            Map<String, Integer> wins,
            Map<String, Integer> losses,
            List<String> playoffs,
            List<String> finalists,
            @Nullable String champion) {}
}
