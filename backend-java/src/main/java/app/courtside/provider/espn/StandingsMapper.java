package app.courtside.provider.espn;

import static app.courtside.provider.espn.Json.objects;
import static app.courtside.provider.espn.Json.text;
import static app.courtside.provider.espn.Json.whole;

import app.courtside.model.Standings;
import app.courtside.model.Standings.Conference;
import app.courtside.model.StandingsEntry;
import app.courtside.model.TeamRef;
import app.courtside.support.Rounding;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import org.jspecify.annotations.Nullable;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.MissingNode;

final class StandingsMapper {

    private static final Comparator<StandingsEntry> BY_RECORD = Comparator.comparing(
                    StandingsMapper::winPct, Comparator.nullsLast(Comparator.<Double>reverseOrder()))
            .thenComparing(StandingsEntry::wins, Comparator.reverseOrder())
            .thenComparing(StandingsEntry::losses);

    /** The leader has the most wins above losses. */
    private static final Comparator<StandingsEntry> BY_MARGIN = Comparator.comparingInt(
                    (StandingsEntry entry) -> entry.losses() - entry.wins())
            .thenComparing(StandingsEntry::wins, Comparator.reverseOrder());

    private StandingsMapper() {}

    static Standings standings(JsonNode raw) {
        List<Conference> conferences = objects(raw.path("children"))
                .map(StandingsMapper::conference)
                .sorted(Comparator.comparing((Conference conference) -> !isEast(conference)).thenComparing(Conference::name))
                .toList();
        String season = text(raw.path("seasons").path(0).path("displayName"));
        return new Standings(season != null ? season : text(raw.path("season").path("displayName")), conferences);
    }

    /** Each team's division, from standings that are split into them. */
    static Map<String, String> divisions(JsonNode raw) {
        var divisions = new HashMap<String, String>();
        objects(raw.path("children"))
                .flatMap(conference -> objects(conference.path("children")))
                .forEach(division -> objects(division.path("standings").path("entries")).forEach(entry -> {
                    String teamId = text(entry.path("team").path("id"));
                    String name = text(division.path("name"));
                    if (teamId != null && name != null) {
                        divisions.put(teamId, name);
                    }
                }));
        return divisions;
    }

    private static boolean isEast(Conference conference) {
        return conference.shortName().toLowerCase(Locale.ROOT).startsWith("e");
    }

    private static Conference conference(JsonNode raw) {
        String name = Objects.requireNonNullElse(text(raw.path("name")), "Conference");
        List<StandingsEntry> entries = objects(raw.path("standings").path("entries"))
                .map(StandingsMapper::entry)
                .filter(Objects::nonNull)
                .toList();
        return new Conference(
                Objects.requireNonNullElse(text(raw.path("id")), name),
                name,
                Objects.requireNonNullElse(text(raw.path("abbreviation")), name.replace(" Conference", "")),
                rank(entries));
    }

    private static @Nullable StandingsEntry entry(JsonNode raw) {
        TeamRef team = TeamMapper.team(raw.path("team"));
        if (team == null) {
            return null;
        }
        var stats = new Stats();
        objects(raw.path("stats")).forEach(stat -> stats.put(text(stat, "name", "type"), stat));
        String clincher = stats.text("clincher");
        return new StandingsEntry(
                team,
                stats.whole("playoffSeed"),
                Objects.requireNonNullElse(stats.whole("wins"), 0),
                Objects.requireNonNullElse(stats.whole("losses"), 0),
                null, // rank() fills in these two
                null,
                stats.text("streak"),
                stats.text("Home"),
                stats.text("Road"),
                stats.text("Last Ten Games"),
                stats.decimal("avgPointsFor"),
                stats.decimal("avgPointsAgainst"),
                stats.decimal("differential"),
                "-".equals(clincher) ? null : clincher);
    }

    /** A team's stats by name. Numbers come as a value, as text to display, or both. */
    private static class Stats extends HashMap<String, JsonNode> {

        private JsonNode stat(String name) {
            return getOrDefault(name, MissingNode.getInstance());
        }

        @Nullable String text(String name) {
            return Json.text(stat(name), "displayValue", "summary");
        }

        @Nullable Double decimal(String name) {
            Double value = Json.decimal(stat(name).path("value"));
            return value != null ? value : Json.decimal(stat(name).path("displayValue"));
        }

        @Nullable Integer whole(String name) {
            Integer value = Json.whole(stat(name).path("value"));
            return value != null ? value : Json.whole(stat(name).path("displayValue"));
        }
    }

    /** In order of seed when every team has its own, else of record; with win percentages and games behind. */
    static List<StandingsEntry> rank(List<StandingsEntry> entries) {
        long seeds = entries.stream().map(StandingsEntry::seed).filter(Objects::nonNull).distinct().count();
        Comparator<StandingsEntry> order =
                seeds == entries.size() ? Comparator.comparing(StandingsEntry::seed) : BY_RECORD;
        return entries.stream().min(BY_MARGIN).stream()
                .flatMap(leader -> entries.stream()
                        .sorted(order)
                        .map(entry -> entry.with(winPct(entry), gamesBehind(entry, leader))))
                .toList();
    }

    private static @Nullable Double winPct(StandingsEntry entry) {
        int games = entry.wins() + entry.losses();
        return games == 0 ? null : Double.valueOf(Rounding.round((double) entry.wins() / games, 3));
    }

    /** Half the difference in wins above losses. */
    private static double gamesBehind(StandingsEntry entry, StandingsEntry leader) {
        return ((leader.wins() - entry.wins()) + (entry.losses() - leader.losses())) / 2.0;
    }
}
