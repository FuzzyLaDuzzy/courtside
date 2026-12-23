package app.courtside.sim;

import static java.util.stream.Collectors.counting;
import static java.util.stream.Collectors.groupingBy;
import static java.util.stream.Collectors.toList;

import app.courtside.model.Backtest;
import app.courtside.model.Backtest.CalibrationBin;
import app.courtside.model.Backtest.Checkpoint;
import app.courtside.model.Backtest.GameBacktest;
import app.courtside.model.Backtest.MonthScore;
import app.courtside.model.Backtest.SeasonOutcome;
import app.courtside.model.Backtest.Upset;
import app.courtside.model.LeagueDay;
import app.courtside.model.PastSeason;
import app.courtside.model.SeasonGame;
import app.courtside.model.Standings;
import app.courtside.model.StandingsEntry;
import app.courtside.model.TeamRef;
import app.courtside.support.Rounding;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.YearMonth;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.function.ToDoubleFunction;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * Replays a finished season through the model, with only what was known on each day. Two checks:
 *
 * <ul>
 *   <li>Every game, predicted the day before with the live app's formula, against two simple rules: "the
 *       home team wins" and "the team with the better record wins".
 *   <li>What the season simulation would have been given on a few dates. The browser simulates the rest
 *       from there and compares the odds with what happened.
 * </ul>
 */
public final class Backtests {

    /** Favourites' chances, from 50% to 100%, in steps of 5. */
    private static final int CALIBRATION_BINS = 10;

    /** The rule about home teams starts as if they had won 55% of this many games. */
    private static final int HOME_PRIOR_GAMES = 50;

    private static final int UPSETS = 5;

    /** It takes 16 wins to be champion. A team that lost the final has at least 12, any other at most 11. */
    private static final int TITLE_WINS = 16;

    private static final int FINALIST_WINS = 12;

    private static final DateTimeFormatter LABEL = DateTimeFormatter.ofPattern("MMM d", Locale.ENGLISH);

    private Backtests() {}

    /**
     * @param season the year it ends
     * @param standings any season's: for the teams and their conferences
     * @param seasonBefore each team's margin per game in the season before that one
     */
    public static Backtest build(
            int season,
            PastSeason games,
            Standings standings,
            Map<String, Double> seasonBefore,
            Map<String, String> divisions,
            Instant now) {
        List<Checkpoint> checkpoints = Stream.of(
                        LocalDate.of(season - 1, 12, 1),
                        LocalDate.of(season, 1, 1),
                        LocalDate.of(season, 2, 1),
                        LocalDate.of(season, 3, 1))
                .map(day -> new Checkpoint(
                        day,
                        LABEL.format(day),
                        SeasonInputs.build(
                                standings,
                                asOf(day, games.regular()),
                                day.atTime(LocalTime.NOON).toInstant(ZoneOffset.UTC),
                                seasonBefore,
                                divisions)))
                .toList();
        Map<String, TeamRef> teams = standings.conferences().stream()
                .flatMap(conference -> conference.entries().stream())
                .map(StandingsEntry::team)
                .collect(Collectors.toMap(TeamRef::id, Function.identity(), (first, again) -> again, TreeMap::new));
        return new Backtest(
                LeagueDay.label(season),
                now,
                score(predictions(games.regular(), teams, seasonBefore), teams),
                checkpoints,
                outcome(games));
    }

    /** The schedule on the morning of that day: later results are still unknown. */
    private static List<SeasonGame> asOf(LocalDate day, List<SeasonGame> games) {
        return games.stream()
                .map(game -> game.over() && playedOn(game).isBefore(day) ? game : game.unplayed())
                .toList();
    }

    /** A result ESPN gives no date for counts as known all along. */
    private static LocalDate playedOn(SeasonGame game) {
        return game.date() == null ? LocalDate.MIN : LeagueDay.of(game.date());
    }

    /**
     * @param home the home team's chance
     * @param homeRule the share of home wins until then
     * @param recordRight whether the team with the better record won
     */
    private record Prediction(SeasonGame game, LocalDate day, double home, double homeRule, boolean recordRight) {

        boolean homeWon() {
            return game.homeMargin() > 0;
        }

        /** The favourite's chance. */
        double chance() {
            return Math.max(home, 1 - home);
        }

        boolean right() {
            return home >= 0.5 == homeWon();
        }

        double brier() {
            return squaredError(home);
        }

        double homeRuleBrier() {
            return squaredError(homeRule);
        }

        private double squaredError(double chance) {
            double error = chance - (homeWon() ? 1 : 0);
            return error * error;
        }

        double logLoss() {
            return -Math.log(Math.max(1e-12, homeWon() ? home : 1 - home));
        }
    }

    private static List<Prediction> predictions(
            List<SeasonGame> games, Map<String, TeamRef> teams, Map<String, Double> seasonBefore) {
        Map<LocalDate, List<SeasonGame>> days = games.stream()
                .filter(game -> game.over() && teams.containsKey(game.home()) && teams.containsKey(game.away()))
                .sorted(SeasonInputs.BY_DATE)
                .collect(groupingBy(Backtests::playedOn, TreeMap::new, toList()));
        var model = new RatingModel(List.copyOf(teams.keySet()), SeasonInputs.priors(seasonBefore));
        var records = new Records();
        var predictions = new ArrayList<Prediction>();
        days.forEach((day, today) -> {
            model.refit(12);
            double homeRule = records.homeWinRate();
            for (SeasonGame game : today) {
                boolean homePicked = records.winRate(game.home()) >= records.winRate(game.away());
                predictions.add(new Prediction(
                        game,
                        day,
                        model.homeChance(game.home(), game.away()),
                        homeRule,
                        homePicked == game.homeMargin() > 0));
            }
            for (SeasonGame game : today) { // only now: they were all played on the same evening
                model.add(game);
                records.add(game);
            }
        });
        return predictions;
    }

    /** What the two simple rules go by. */
    private static class Records {

        private final Map<String, Integer> wins = new TreeMap<>();
        private final Map<String, Integer> losses = new TreeMap<>();
        private int games;
        private int homeWins;

        void add(SeasonGame game) {
            games++;
            homeWins += game.homeMargin() > 0 ? 1 : 0;
            wins.merge(game.winner(), 1, Integer::sum);
            losses.merge(game.loser(), 1, Integer::sum);
        }

        double winRate(String teamId) {
            int won = wins.getOrDefault(teamId, 0);
            int played = won + losses.getOrDefault(teamId, 0);
            return played == 0 ? 0.5 : (double) won / played;
        }

        double homeWinRate() {
            return (homeWins + 0.55 * HOME_PRIOR_GAMES) / (games + HOME_PRIOR_GAMES);
        }
    }

    private static GameBacktest score(List<Prediction> predictions, Map<String, TeamRef> teams) {
        return new GameBacktest(
                predictions.size(),
                share(predictions, Prediction::right),
                average(predictions, Prediction::brier),
                average(predictions, Prediction::logLoss),
                share(predictions, Prediction::homeWon),
                average(predictions, Prediction::homeRuleBrier),
                share(predictions, Prediction::recordRight),
                calibration(predictions),
                byMonth(predictions),
                upsets(predictions, teams));
    }

    private static double average(List<Prediction> predictions, ToDoubleFunction<Prediction> score) {
        return predictions.stream().mapToDouble(score).average().orElse(0);
    }

    private static double share(List<Prediction> predictions, Predicate<Prediction> test) {
        return average(predictions, prediction -> test.test(prediction) ? 1 : 0);
    }

    /** Do favourites with a 70% chance win about 70% of the time? */
    private static List<CalibrationBin> calibration(List<Prediction> predictions) {
        Map<Integer, List<Prediction>> bins = predictions.stream()
                .collect(groupingBy(
                        prediction -> Math.min(
                                CALIBRATION_BINS - 1, (int) ((prediction.chance() - 0.5) / 0.5 * CALIBRATION_BINS)),
                        TreeMap::new,
                        toList()));
        return bins.entrySet().stream()
                .map(bin -> new CalibrationBin(
                        binEdge(bin.getKey()),
                        binEdge(bin.getKey() + 1),
                        average(bin.getValue(), Prediction::chance),
                        share(bin.getValue(), Prediction::right),
                        bin.getValue().size()))
                .toList();
    }

    private static double binEdge(int bin) {
        return Rounding.round(0.5 + bin * 0.5 / CALIBRATION_BINS, 3);
    }

    private static List<MonthScore> byMonth(List<Prediction> predictions) {
        Map<YearMonth, List<Prediction>> months = predictions.stream()
                .collect(groupingBy(prediction -> YearMonth.from(prediction.day()), TreeMap::new, toList()));
        return months.entrySet().stream()
                .map(month -> new MonthScore(
                        month.getKey().toString(),
                        month.getValue().size(),
                        share(month.getValue(), Prediction::right),
                        average(month.getValue(), Prediction::brier)))
                .toList();
    }

    /** The biggest favourites that lost. */
    private static List<Upset> upsets(List<Prediction> predictions, Map<String, TeamRef> teams) {
        return predictions.stream()
                .filter(prediction -> !prediction.right())
                .sorted(Comparator.comparingDouble(Prediction::chance).reversed())
                .limit(UPSETS)
                .map(prediction -> {
                    SeasonGame game = prediction.game();
                    return new Upset(
                            game.id(),
                            game.date(),
                            teams.get(game.loser()),
                            teams.get(game.winner()),
                            prediction.chance(),
                            Math.min(game.homeScore(), game.awayScore()),
                            Math.max(game.homeScore(), game.awayScore()));
                })
                .toList();
    }

    private static SeasonOutcome outcome(PastSeason games) {
        List<SeasonGame> regular = games.regular().stream().filter(SeasonGame::over).toList();
        Map<String, Integer> titles = count(games.postseason().stream().filter(SeasonGame::over), SeasonGame::winner);
        return new SeasonOutcome(
                count(regular.stream(), SeasonGame::winner),
                count(regular.stream(), SeasonGame::loser),
                games.postseason().stream()
                        .flatMap(game -> Stream.of(game.home(), game.away()))
                        .distinct()
                        .sorted()
                        .toList(),
                withAtLeast(FINALIST_WINS, titles),
                withAtLeast(TITLE_WINS, titles).stream().findFirst().orElse(null));
    }

    private static List<String> withAtLeast(int wins, Map<String, Integer> playoffWins) {
        return playoffWins.keySet().stream().filter(team -> playoffWins.get(team) >= wins).toList();
    }

    private static Map<String, Integer> count(Stream<SeasonGame> games, Function<SeasonGame, String> team) {
        return games.collect(groupingBy(team, TreeMap::new, Collectors.collectingAndThen(counting(), Math::toIntExact)));
    }
}
