package app.courtside.provider.espn;

import static app.courtside.provider.espn.Json.text;
import static app.courtside.provider.espn.Json.whole;

import app.courtside.model.StatLine;
import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;
import org.jspecify.annotations.Nullable;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.MissingNode;
import tools.jackson.databind.node.StringNode;

/** Stat lines from ESPN's names and values, paired by name so the order of the columns never matters. */
final class StatLines {

    static final String FIELD_GOALS = "fieldGoalsMade-fieldGoalsAttempted";

    private static final StatLine NOTHING = of(Map.of());

    private StatLines() {}

    /** Null when nothing in the row is a stat. */
    static @Nullable StatLine of(JsonNode keys, JsonNode values) {
        var row = new HashMap<String, JsonNode>();
        Iterator<JsonNode> value = values.iterator();
        for (JsonNode key : keys) {
            if (!value.hasNext()) {
                break;
            }
            row.put(key.asString(), value.next());
        }
        StatLine line = of(row);
        return line.equals(NOTHING) ? null : line;
    }

    static StatLine of(Map<String, JsonNode> row) {
        String fieldGoals = pair(row, FIELD_GOALS);
        String threes = pair(row, "threePointFieldGoalsMade-threePointFieldGoalsAttempted");
        String freeThrows = pair(row, "freeThrowsMade-freeThrowsAttempted");
        return new StatLine(
                stat(row, "minutes"),
                stat(row, "points"),
                made(fieldGoals),
                attempted(fieldGoals),
                made(threes),
                attempted(threes),
                made(freeThrows),
                attempted(freeThrows),
                stat(row, "offensiveRebounds"),
                stat(row, "defensiveRebounds"),
                stat(row, row.containsKey("totalRebounds") ? "totalRebounds" : "rebounds"),
                stat(row, "assists"),
                stat(row, "steals"),
                stat(row, "blocks"),
                stat(row, "turnovers"),
                stat(row, "fouls"),
                stat(row, "plusMinus"));
    }

    static @Nullable Integer stat(Map<String, JsonNode> row, String key) {
        return whole(row.getOrDefault(key, MissingNode.getInstance()));
    }

    /** "39-90", or null when it isn't a pair. */
    private static @Nullable String pair(Map<String, JsonNode> row, String key) {
        String pair = text(row.getOrDefault(key, MissingNode.getInstance()));
        return pair != null && pair.contains("-") ? pair : null;
    }

    private static @Nullable Integer made(@Nullable String pair) {
        return pair == null ? null : whole(StringNode.valueOf(pair.substring(0, pair.indexOf('-'))));
    }

    private static @Nullable Integer attempted(@Nullable String pair) {
        return pair == null ? null : whole(StringNode.valueOf(pair.substring(pair.indexOf('-') + 1)));
    }
}
