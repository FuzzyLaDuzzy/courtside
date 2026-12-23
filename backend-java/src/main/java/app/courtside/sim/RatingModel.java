package app.courtside.sim;

import app.courtside.model.SeasonGame;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.IntStream;

/**
 * How strong each team is, learnt from the games played so far.
 *
 * <p>A rating is the team's average margin, adjusted for its opponents and for home court (a "simple
 * rating system"), then pulled toward what it was last season while there are few games to go on. It
 * reads as "points per game better than an average team".
 */
final class RatingModel {

    /** Single games scatter this much around the expected margin. */
    static final double GAME_SD = 12;

    static final double DEFAULT_HOME_COURT = 2.5;

    /** The default home court counts as much as this many games. */
    private static final int HOME_COURT_PRIOR = 100;

    /** Every team starts as if it had played this many games at last season's level. */
    private static final double PRIOR_GAMES = 10;

    /** How far a team's true level may move over the rest of the season, in points. */
    private static final double DRIFT = 1;

    private record Result(int home, int away, int margin) {}

    private final Map<String, Integer> index = new HashMap<>();
    private final double[] priors;
    private final int[] played;
    private final List<Result> results = new ArrayList<>();
    private double[] margins;
    private double homeCourt = DEFAULT_HOME_COURT;

    /** @param priors where teams start, in points around the average; 0 for a team without one */
    RatingModel(List<String> teamIds, Map<String, Double> priors) {
        teamIds.forEach(id -> index.put(id, index.size()));
        this.priors = teamIds.stream().mapToDouble(id -> priors.getOrDefault(id, 0.0)).toArray();
        this.played = new int[teamIds.size()];
        this.margins = new double[teamIds.size()];
    }

    /** Counts from the next {@link #refit} on. */
    void add(SeasonGame game) {
        var result = new Result(index.get(game.home()), index.get(game.away()), game.homeMargin());
        results.add(result);
        played[result.home]++;
        played[result.away]++;
    }

    /**
     * Rate the teams again, starting from the last ratings: 100 rounds are enough from nothing, and a
     * dozen after a day's games.
     */
    void refit(int rounds) {
        if (results.isEmpty()) {
            return;
        }
        for (int round = 0; round < rounds; round++) {
            double[] rating = margins;
            double unexplained = results.stream()
                    .mapToDouble(game -> game.margin - (rating[game.home] - rating[game.away]))
                    .sum();
            homeCourt = (unexplained + DEFAULT_HOME_COURT * HOME_COURT_PRIOR) / (results.size() + HOME_COURT_PRIOR);

            var totals = new double[rating.length];
            for (Result game : results) {
                double margin = game.margin - homeCourt;
                totals[game.home] += margin + rating[game.away];
                totals[game.away] += -margin + rating[game.home];
            }
            double average = teamsThatPlayed().mapToDouble(i -> totals[i] / played[i]).average().orElseThrow();
            margins = new double[rating.length];
            teamsThatPlayed().forEach(i -> margins[i] = totals[i] / played[i] - average);
        }
    }

    private IntStream teamsThatPlayed() {
        return IntStream.range(0, played.length).filter(i -> played[i] > 0);
    }

    double homeCourt() {
        return homeCourt;
    }

    double rating(String teamId) {
        int i = index.get(teamId);
        return (margins[i] * played[i] + priors[i] * PRIOR_GAMES) / (played[i] + PRIOR_GAMES);
    }

    /** The standard deviation of a team's true rating, given how many games it has played. */
    double uncertainty(String teamId) {
        return Math.sqrt(GAME_SD * GAME_SD / (played[index.get(teamId)] + PRIOR_GAMES) + DRIFT * DRIFT);
    }

    /** The home team's chance of winning. */
    double homeChance(String home, String away) {
        double spread = Math.sqrt(
                GAME_SD * GAME_SD + Math.pow(uncertainty(home), 2) + Math.pow(uncertainty(away), 2));
        return normalCdf((rating(home) - rating(away) + homeCourt) / spread);
    }

    /**
     * The chance that a normal variable is below z. Java has no erf(); this is Marsaglia's series, 1/2 +
     * density(z) · (z + z³/3 + z⁵/(3·5) + ...), which adds terms of one sign and so loses no digits.
     */
    static double normalCdf(double z) {
        if (Math.abs(z) > 8.5) { // as close to 0 or 1 as a double gets
            return z < 0 ? 0 : 1;
        }
        double sum = 0;
        double term = z;
        for (int i = 3; sum + term != sum; i += 2) {
            sum += term;
            term *= z * z / i;
        }
        return 0.5 + sum * Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI);
    }
}
