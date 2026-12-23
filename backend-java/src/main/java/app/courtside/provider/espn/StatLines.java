package app.courtside.provider.espn;

import static app.courtside.provider.espn.Json.whole;

import app.courtside.model.StatLine;
import org.jspecify.annotations.Nullable;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.MissingNode;

final class StatLines {

    static final String FIELD_GOALS = "fieldGoalsMade-fieldGoalsAttempted";

    private static final StatLine NOTHING = of(MissingNode.getInstance());

    private StatLines() {}

    /** Null when nothing in the row is a stat. */
    static @Nullable StatLine of(JsonNode names, JsonNode values) {
        StatLine line = of(Json.row(names, values));
        return line.equals(NOTHING) ? null : line;
    }

    static StatLine of(JsonNode row) {
        var fieldGoals = Json.pair(row.path(FIELD_GOALS));
        var threes = Json.pair(row.path("threePointFieldGoalsMade-threePointFieldGoalsAttempted"));
        var freeThrows = Json.pair(row.path("freeThrowsMade-freeThrowsAttempted"));
        return new StatLine(
                whole(row.path("minutes")),
                whole(row.path("points")),
                whole(fieldGoals.made()),
                whole(fieldGoals.attempted()),
                whole(threes.made()),
                whole(threes.attempted()),
                whole(freeThrows.made()),
                whole(freeThrows.attempted()),
                whole(row.path("offensiveRebounds")),
                whole(row.path("defensiveRebounds")),
                whole(row.path(row.has("totalRebounds") ? "totalRebounds" : "rebounds")),
                whole(row.path("assists")),
                whole(row.path("steals")),
                whole(row.path("blocks")),
                whole(row.path("turnovers")),
                whole(row.path("fouls")),
                whole(row.path("plusMinus")));
    }
}
