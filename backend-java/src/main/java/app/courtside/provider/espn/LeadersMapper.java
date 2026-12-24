package app.courtside.provider.espn;

import static app.courtside.provider.espn.Json.decimal;
import static app.courtside.provider.espn.Json.objects;
import static app.courtside.provider.espn.Json.orEmpty;
import static app.courtside.provider.espn.Json.text;

import app.courtside.model.LeagueLeaders;
import app.courtside.model.LeagueLeaders.Category;
import app.courtside.model.LeagueLeaders.LeaderEntry;
import app.courtside.model.TeamRef;
import app.courtside.support.Rounding;
import java.util.Arrays;
import java.util.List;
import java.util.Objects;
import java.util.stream.IntStream;
import java.util.stream.Stream;
import org.jspecify.annotations.Nullable;
import tools.jackson.databind.JsonNode;

final class LeadersMapper {

    /** The categories the app shows, in its order. ESPN has others. */
    private enum Stat {
        POINTS("pointsPerGame", "points", "PTS", "Points per game"),
        REBOUNDS("reboundsPerGame", "rebounds", "REB", "Rebounds per game"),
        ASSISTS("assistsPerGame", "assists", "AST", "Assists per game"),
        STEALS("stealsPerGame", "steals", "STL", "Steals per game"),
        BLOCKS("blocksPerGame", "blocks", "BLK", "Blocks per game"),
        THREES("3PointsMadePerGame", "threes", "3PM", "Threes made per game"),
        FIELD_GOALS("fieldGoalPercentage", "fgPct", "FG%", "Field goal %"),
        THREE_POINTERS("3PointPct", "tpPct", "3P%", "Three-point %"),
        FREE_THROWS("freeThrowPct", "ftPct", "FT%", "Free throw %"),
        DOUBLE_DOUBLES("doubleDouble", "doubleDoubles", "DD", "Double-doubles"),
        MINUTES("minutesPerGame", "minutes", "MIN", "Minutes per game");

        private final String espnName;
        private final String key;
        private final String label;
        private final String title;

        Stat(String espnName, String key, String label, String title) {
            this.espnName = espnName;
            this.key = key;
            this.label = label;
            this.title = title;
        }

        boolean isPercentage() {
            return label.endsWith("%");
        }
    }

    private LeadersMapper() {}

    static LeagueLeaders leaders(JsonNode raw) {
        List<JsonNode> all = objects(raw.path("leaders").path("categories")).toList();
        List<Category> categories = Arrays.stream(Stat.values())
                .flatMap(stat -> all.stream()
                        .filter(category -> stat.espnName.equalsIgnoreCase(text(category.path("name"))))
                        .map(category -> category(stat, objects(category.path("leaders")).toList())))
                .filter(category -> !category.leaders().isEmpty())
                .toList();
        String season = Stream.of("requestedSeason", "currentSeason")
                .map(field -> text(raw.path(field).path("displayName")))
                .filter(Objects::nonNull)
                .findFirst()
                .orElse(null);
        return new LeagueLeaders(season, categories);
    }

    private static Category category(Stat stat, List<JsonNode> rows) {
        List<LeaderEntry> leaders = IntStream.range(0, rows.size())
                .mapToObj(i -> entry(rows.get(i), i + 1, stat.isPercentage()))
                .filter(Objects::nonNull)
                .toList();
        return new Category(stat.key, stat.label, stat.title, leaders);
    }

    private static @Nullable LeaderEntry entry(JsonNode row, int rank, boolean percentage) {
        JsonNode athlete = row.path("athlete");
        String id = text(athlete.path("id"));
        if (id == null) {
            return null;
        }
        String display = orEmpty(text(row.path("displayValue")));
        Double value = decimal(row.path("value"));
        if (value == null) {
            value = decimal(row.path("displayValue"));
        }
        if (percentage && value != null) {
            if (value <= 1) {
                value *= 100; // ESPN sends some as fractions: 0.625, displayed as "0.6"
            }
            display = Rounding.fixed(value, 1);
        }
        TeamRef team = TeamMapper.team(row.path("team"));
        return new LeaderEntry(
                rank,
                id,
                orEmpty(text(athlete, "displayName", "fullName")),
                orEmpty(text(athlete, "shortName", "displayName")),
                Images.headshot(athlete),
                PlayerMapper.position(athlete),
                text(athlete.path("jersey")),
                team != null ? team : TeamMapper.team(athlete.path("team")),
                value,
                display);
    }
}
