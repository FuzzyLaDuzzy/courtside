package app.courtside.provider.espn;

import static app.courtside.provider.espn.Json.decimal;
import static app.courtside.provider.espn.Json.objects;
import static app.courtside.provider.espn.Json.text;
import static app.courtside.provider.espn.Json.whole;

import app.courtside.model.WinProbability;
import app.courtside.model.WinProbability.Point;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import org.jspecify.annotations.Nullable;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.MissingNode;

final class WinProbabilityMapper {

    private static final int MAX_POINTS = 400;

    /** A change smaller than half a percentage point can't be seen on the chart. */
    private static final double VISIBLE_CHANGE = 0.005;

    private WinProbabilityMapper() {}

    /** The home team's chance of winning after a play; the play is a missing node when ESPN doesn't list it. */
    record Chance(JsonNode play, double home) {}

    /** ESPN's chances in the order of the play-by-play: their own list isn't always. */
    static List<Chance> chances(JsonNode summary) {
        var plays = new LinkedHashMap<String, JsonNode>();
        objects(summary.path("plays")).forEach(play -> plays.put(text(play.path("id")), play));
        var order = new HashMap<String, Integer>();
        plays.keySet().forEach(id -> order.put(id, order.size()));

        return objects(summary.path("winprobability"))
                .filter(entry -> decimal(entry.path("homeWinPercentage")) != null)
                .sorted(Comparator.comparingInt(entry -> order.getOrDefault(text(entry.path("playId")), order.size())))
                .map(entry -> new Chance(
                        plays.getOrDefault(text(entry.path("playId")), MissingNode.getInstance()),
                        decimal(entry.path("homeWinPercentage"))))
                .toList();
    }

    static @Nullable WinProbability winProbability(JsonNode summary) {
        var points = new ArrayList<Point>();
        for (Chance chance : chances(summary)) {
            var clock = GameClock.of(chance.play());
            Integer elapsed = clock.elapsed();
            if (elapsed != null) {
                points.add(new Point(
                        elapsed,
                        Math.clamp(chance.home(), 0.0, 1.0),
                        clock.period(),
                        clock.display(),
                        whole(chance.play().path("homeScore"), 0),
                        whole(chance.play().path("awayScore"), 0)));
            }
        }
        Double pregame = decimal(summary.path("predictor").path("homeTeam").path("gameProjection"));
        if (points.isEmpty() && pregame == null) {
            return null;
        }
        return new WinProbability(pregame == null ? null : pregame / 100, thin(points));
    }

    /** Leave out the points that change nothing visible, keeping every score change and both ends. */
    private static List<Point> thin(List<Point> points) {
        if (points.size() <= 2) {
            return points;
        }
        var kept = new ArrayList<Point>();
        kept.add(points.getFirst());
        for (Point point : points.subList(1, points.size() - 1)) {
            if (changesTheChart(kept.getLast(), point)) {
                kept.add(point);
            }
        }
        kept.add(points.getLast());
        if (kept.size() <= MAX_POINTS) {
            return kept;
        }
        // A very long overtime game: an even sample.
        double step = (double) kept.size() / MAX_POINTS;
        var sample = new ArrayList<Point>();
        for (int i = 0; i < MAX_POINTS - 1; i++) {
            sample.add(kept.get((int) (i * step)));
        }
        sample.add(kept.getLast());
        return sample;
    }

    private static boolean changesTheChart(Point last, Point next) {
        return Math.abs(next.home() - last.home()) >= VISIBLE_CHANGE
                || next.homeScore() != last.homeScore()
                || next.awayScore() != last.awayScore()
                || next.period() != last.period();
    }
}
