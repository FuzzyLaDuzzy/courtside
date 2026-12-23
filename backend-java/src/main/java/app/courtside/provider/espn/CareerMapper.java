package app.courtside.provider.espn;

import static app.courtside.provider.espn.Json.decimal;
import static app.courtside.provider.espn.Json.objects;
import static app.courtside.provider.espn.Json.orEmpty;
import static app.courtside.provider.espn.Json.text;
import static app.courtside.provider.espn.Json.whole;

import app.courtside.model.CareerSplit;
import app.courtside.model.SeasonLine;
import app.courtside.model.TeamRef;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import org.jspecify.annotations.Nullable;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.MissingNode;

/** Past seasons: a player's averages year by year, and a team's record. */
final class CareerMapper {

    private CareerMapper() {}

    static CareerSplit career(JsonNode raw) {
        var teams = new HashMap<String, TeamRef>(); // by id and by slug: a row has one or the other
        raw.path("teams").properties().forEach(entry -> {
            TeamRef team = TeamMapper.team(entry.getValue());
            if (team != null) {
                teams.put(team.id(), team);
                teams.put(entry.getKey(), team);
            }
        });
        JsonNode averages = objects(raw.path("categories"))
                .filter(category -> "averages".equals(text(category.path("name"))))
                .findFirst()
                .orElse(MissingNode.getInstance());
        JsonNode names = averages.path("names");
        List<SeasonLine> seasons = objects(averages.path("statistics"))
                .map(row -> season(row, names, teams))
                .filter(Objects::nonNull)
                .sorted(Comparator.comparingInt(SeasonLine::season).reversed()) // a season's rows keep their order
                .toList();
        JsonNode totals = averages.path("totals");
        return new CareerSplit(
                seasons, totals.isEmpty() ? null : line(0, "Career", null, true, Json.row(names, totals)));
    }

    private static @Nullable SeasonLine season(JsonNode row, JsonNode names, HashMap<String, TeamRef> teams) {
        int year = whole(row.path("season").path("year"), 0);
        String label = text(row.path("season").path("displayName"));
        if (year == 0 || label == null) {
            return null;
        }
        String slug = orEmpty(text(row.path("teamSlug")));
        TeamRef team = teams.getOrDefault(slug, teams.get(text(row.path("teamId"))));
        // A season split by a trade has a row for each team, and then one for "2020-21 Totals".
        boolean total = team == null && slug.toLowerCase(Locale.ROOT).contains("total");
        return line(year, label, team, total, Json.row(names, row.path("stats")));
    }

    private static SeasonLine line(int season, String label, @Nullable TeamRef team, boolean total, JsonNode row) {
        var fieldGoals = Json.pair(row.path("avgFieldGoalsMade-avgFieldGoalsAttempted"));
        var threes = Json.pair(row.path("avgThreePointFieldGoalsMade-avgThreePointFieldGoalsAttempted"));
        var freeThrows = Json.pair(row.path("avgFreeThrowsMade-avgFreeThrowsAttempted"));
        return new SeasonLine(
                season,
                label,
                team,
                total,
                whole(row.path("gamesPlayed"), 0),
                whole(row.path("gamesStarted")),
                decimal(row.path("avgMinutes")),
                decimal(row.path("avgPoints")),
                decimal(row.path("avgRebounds")),
                decimal(row.path("avgAssists")),
                decimal(row.path("avgSteals")),
                decimal(row.path("avgBlocks")),
                decimal(row.path("avgTurnovers")),
                decimal(row.path("fieldGoalPct")),
                decimal(row.path("threePointFieldGoalPct")),
                decimal(row.path("freeThrowPct")),
                decimal(fieldGoals.made()),
                decimal(fieldGoals.attempted()),
                decimal(threes.made()),
                decimal(threes.attempted()),
                decimal(freeThrows.made()),
                decimal(freeThrows.attempted()));
    }

    /** A team's overall record in a season: "53-29". */
    static @Nullable String record(JsonNode raw) {
        return objects(raw.path("items"))
                .filter(item -> "total".equals(text(item.path("type"))) || "overall".equals(text(item.path("name"))))
                .findFirst()
                .map(item -> text(item.path("summary")))
                .orElse(null);
    }
}
