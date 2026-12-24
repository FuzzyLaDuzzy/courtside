package app.courtside.provider.espn;

import static app.courtside.provider.espn.Json.objects;
import static app.courtside.provider.espn.Json.whole;

import app.courtside.model.GameRating;
import app.courtside.model.GameState;
import app.courtside.model.GameSummary;
import app.courtside.model.GameTeam.Side;
import app.courtside.model.Run;
import app.courtside.provider.espn.WinProbabilityMapper.Chance;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.stream.IntStream;
import org.jspecify.annotations.Nullable;
import tools.jackson.databind.JsonNode;

/** How a game went, from its play-by-play: the scoring runs, and how exciting it was. */
record GameFlow(@Nullable GameRating rating, List<Run> runs) {

    /**
     * A run: one team outscores the other by at least 8 while the other scores at most a third as much
     * (10-0, 12-2, 14-4, 16-5), within 6 minutes of game time.
     */
    private static final int RUN_MARGIN = 8;

    private static final double RUN_ALLOWED_SHARE = 1.0 / 3;
    private static final int RUN_LONGEST_SECONDS = 6 * 60;
    private static final int MAX_RUNS = 4;

    /**
     * The score is how far the win probability swung, play by play, with the 4th quarter and overtime
     * counting double, plus the bonuses. The weights are explained in backend/app/providers/espn/flow.py.
     */
    private static final double SWING_WEIGHT = 0.36;

    private static final int LATE_PERIOD = 4;
    private static final double OVERTIME_BONUS = 0.8;
    private static final double COMEBACK_AT = 0.15;
    private static final double CLOSE_FINISH_BONUS = 0.4;

    static GameFlow of(JsonNode summary, GameSummary game) {
        if (!game.status().started()) {
            return new GameFlow(null, List.of());
        }
        List<Basket> baskets = baskets(summary);
        List<Stretch> stretches = stretches(baskets);
        List<Run> runs = biggestRuns(stretches, baskets, game);
        if (game.status().state() == GameState.POST) {
            return new GameFlow(finalRating(summary, game, baskets), runs);
        }
        Run current = currentRun(stretches, baskets, game);
        if (current != null && !runs.isEmpty()) {
            Run last = runs.getLast();
            if (last.endElapsed() == current.endElapsed() && last.teamId().equals(current.teamId())) {
                runs.set(runs.size() - 1, last.stillGoing());
            }
        }
        return new GameFlow(liveRating(game, baskets, current), runs);
    }

    /** A change in the score: who scored, how many, when, and the score after it. */
    private record Basket(Side side, int points, int elapsed, GameClock clock, int home, int away) {}

    /** In game order; a field goal and its free throw are separate. */
    private static List<Basket> baskets(JsonNode summary) {
        var baskets = new ArrayList<Basket>();
        int home = 0;
        int away = 0;
        for (JsonNode play : objects(summary.path("plays")).toList()) {
            Integer newHome = whole(play.path("homeScore"));
            Integer newAway = whole(play.path("awayScore"));
            if (newHome == null || newAway == null) {
                continue;
            }
            var clock = GameClock.of(play);
            Integer elapsed = clock.elapsed();
            if (elapsed != null && newHome > home) {
                baskets.add(new Basket(Side.HOME, newHome - home, elapsed, clock, newHome, newAway));
            }
            if (elapsed != null && newAway > away) {
                baskets.add(new Basket(Side.AWAY, newAway - away, elapsed, clock, newHome, newAway));
            }
            home = newHome; // a correction can lower a score: follow it
            away = newAway;
        }
        return baskets;
    }

    // ------------------------------------------------------------------ runs

    /** Baskets first to last, where one side scored {@code points} and allowed {@code allowed}. */
    private record Stretch(Side side, int first, int last, int points, int allowed) {

        int margin() {
            return points - allowed;
        }

        boolean overlaps(Stretch other) {
            return last >= other.first && first <= other.last;
        }

        Run toRun(List<Basket> baskets, GameSummary game) {
            Basket start = baskets.get(first);
            Basket end = baskets.get(last);
            return new Run(
                    side == Side.HOME ? game.home().team().id() : game.away().team().id(),
                    points,
                    allowed,
                    start.elapsed(),
                    end.elapsed(),
                    start.clock().period(),
                    Json.orEmpty(start.clock().display()),
                    end.clock().period(),
                    Json.orEmpty(end.clock().display()),
                    start.home() - (start.side() == Side.HOME ? start.points() : 0),
                    start.away() - (start.side() == Side.AWAY ? start.points() : 0),
                    end.home(),
                    end.away(),
                    false);
        }
    }

    /** Every stretch that counts as a run; it starts and ends with the running team scoring. */
    private static List<Stretch> stretches(List<Basket> baskets) {
        var found = new ArrayList<Stretch>();
        for (int first = 0; first < baskets.size(); first++) {
            Basket start = baskets.get(first);
            int points = 0;
            int allowed = 0;
            for (int last = first; last < baskets.size(); last++) {
                Basket basket = baskets.get(last);
                if (basket.elapsed() - start.elapsed() > RUN_LONGEST_SECONDS) {
                    break;
                }
                if (basket.side() != start.side()) {
                    allowed += basket.points();
                    continue;
                }
                points += basket.points();
                if (points - allowed >= RUN_MARGIN && allowed <= points * RUN_ALLOWED_SHARE) {
                    found.add(new Stretch(start.side(), first, last, points, allowed));
                }
            }
        }
        return found;
    }

    /** The biggest runs that don't overlap, in game order. */
    private static List<Run> biggestRuns(List<Stretch> stretches, List<Basket> baskets, GameSummary game) {
        var chosen = new ArrayList<Stretch>();
        stretches.stream()
                .sorted(Comparator.comparingInt(Stretch::margin)
                        .thenComparingInt(Stretch::points)
                        .reversed()
                        .thenComparingInt(stretch -> stretch.last() - stretch.first()))
                .forEach(stretch -> {
                    if (chosen.size() < MAX_RUNS && chosen.stream().noneMatch(stretch::overlaps)) {
                        chosen.add(stretch);
                    }
                });
        chosen.sort(Comparator.comparingInt(Stretch::first));
        var runs = new ArrayList<Run>();
        chosen.forEach(stretch -> runs.add(stretch.toRun(baskets, game)));
        return runs;
    }

    /** The biggest run that ends with the latest basket: nobody has stopped it yet. */
    private static @Nullable Run currentRun(List<Stretch> stretches, List<Basket> baskets, GameSummary game) {
        return stretches.stream()
                .filter(stretch -> stretch.last() == baskets.size() - 1)
                .max(Comparator.comparingInt(Stretch::margin).thenComparingInt(Stretch::points))
                .map(stretch -> stretch.toRun(baskets, game).stillGoing())
                .orElse(null);
    }

    // ---------------------------------------------------------------- rating

    private static GameRating liveRating(GameSummary game, List<Basket> baskets, @Nullable Run current) {
        int period = game.status().period();
        Double remaining = new GameClock(period, game.status().clock()).remaining();
        boolean late = period > LATE_PERIOD || (period == LATE_PERIOD && remaining != null && remaining <= 300);
        return new GameRating(
                game.id(), false, null, null, List.of(), leadChanges(baskets), null, late && margin(game) <= 5, current);
    }

    private static GameRating finalRating(JsonNode summary, GameSummary game, List<Basket> baskets) {
        int leadChanges = leadChanges(baskets);
        List<Chance> chances = WinProbabilityMapper.chances(summary);
        int margin = margin(game);
        if (chances.size() < 2 || margin == 0) {
            return new GameRating(game.id(), true, null, null, List.of(), leadChanges, null, false, null);
        }
        boolean homeWon = score(game, Side.HOME) > score(game, Side.AWAY);
        double winnerLowest = chances.stream()
                .mapToDouble(chance -> homeWon ? chance.home() : 1 - chance.home())
                .min()
                .orElseThrow();
        int periods = Math.max(game.status().period(), game.home().linescores().size());

        var tags = new ArrayList<String>();
        double score = swing(chances) * SWING_WEIGHT;
        if (periods > 4) {
            score += OVERTIME_BONUS;
            tags.add(periods == 5 ? "Overtime" : periods - 4 + " overtimes");
        }
        if (winnerLowest <= COMEBACK_AT) {
            score += 0.5 + 2.0 * (COMEBACK_AT - winnerLowest) / COMEBACK_AT; // up to +2.5 from 0%
            tags.add("Comeback");
        }
        if (margin <= 3) {
            score += CLOSE_FINISH_BONUS;
            tags.add("Down to the wire");
        }
        if (leadChanges >= 10) {
            tags.add(leadChanges + " lead changes");
        }
        double rounded = round(Math.min(10, score), 1);
        return new GameRating(
                game.id(), true, rounded, label(rounded, margin), tags, leadChanges, round(winnerLowest, 3), false, null);
    }

    private static double swing(List<Chance> chances) {
        return IntStream.range(1, chances.size())
                .mapToDouble(i -> {
                    Chance after = chances.get(i);
                    double change = Math.abs(after.home() - chances.get(i - 1).home());
                    return GameClock.of(after.play()).period() >= LATE_PERIOD ? change * 2 : change;
                })
                .sum();
    }

    private static String label(double score, int margin) {
        if (score < 5 && margin <= 5) {
            return "Close at the end"; // little drama along the way, but it finished close
        }
        if (score >= 8.5) {
            return "Instant classic";
        }
        if (score >= 7) {
            return "Thriller";
        }
        if (score >= 5) {
            return "Good game";
        }
        if (score >= 3) {
            return "Comfortable";
        }
        return margin >= 15 ? "Blowout" : "Never in doubt";
    }

    private static int leadChanges(List<Basket> baskets) {
        int changes = 0;
        int leader = 0;
        for (Basket basket : baskets) {
            int now = Integer.compare(basket.home(), basket.away());
            if (now != 0) {
                changes += leader != 0 && now != leader ? 1 : 0;
                leader = now;
            }
        }
        return changes;
    }

    private static int margin(GameSummary game) {
        return Math.abs(score(game, Side.HOME) - score(game, Side.AWAY));
    }

    private static int score(GameSummary game, Side side) {
        return Objects.requireNonNullElse((side == Side.HOME ? game.home() : game.away()).score(), 0);
    }

    /** Python's round(): halves of the exact binary value go to the even digit. */
    private static double round(double value, int digits) {
        return new BigDecimal(value).setScale(digits, RoundingMode.HALF_EVEN).doubleValue();
    }
}
