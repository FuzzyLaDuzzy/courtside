package app.courtside.provider.espn;

import static app.courtside.provider.espn.Json.objects;
import static app.courtside.provider.espn.Json.orEmpty;
import static app.courtside.provider.espn.Json.text;

import app.courtside.model.SimPlayer;
import app.courtside.model.SimPlayer.Averages;
import app.courtside.model.TeamRates;
import app.courtside.model.TeamStats;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.MissingNode;

/** ESPN's league-wide season stats: one response with everybody. */
final class SeasonStatsMapper {

    private SeasonStatsMapper() {}

    /** Everyone's averages by team id, most minutes first. Traded players are on the list of each of their teams. */
    static Map<String, List<SimPlayer>> playersByTeam(JsonNode raw) {
        Map<String, JsonNode> names = namesByCategory(raw.path("categories"));
        var byTeam = new LinkedHashMap<String, List<SimPlayer>>();
        for (JsonNode entry : objects(raw.path("athletes")).toList()) {
            JsonNode athlete = entry.path("athlete");
            String id = text(athlete.path("id"));
            String teamId = text(athlete.path("teamId")); // the team they finished with
            String name = text(athlete.path("displayName"));
            if (id == null || teamId == null || name == null) {
                continue;
            }
            var playedFor = new LinkedHashSet<String>();
            objects(athlete.path("teams")).map(team -> text(team.path("id"))).filter(Objects::nonNull).forEach(playedFor::add);
            playedFor.add(teamId);
            var player = new SimPlayer(
                    id,
                    name,
                    Objects.requireNonNullElse(text(athlete.path("shortName")), name),
                    text(athlete.path("position").path("abbreviation")),
                    Images.headshot(athlete),
                    averages(rows(objects(entry.path("categories")).toList(), names)),
                    null,
                    playedFor.size() > 1,
                    false);
            for (String team : playedFor) {
                byTeam.computeIfAbsent(team, key -> new ArrayList<>()).add(team.equals(teamId) ? player : player.asLeft());
            }
        }
        var byMinutes = Comparator.comparingDouble((SimPlayer player) -> player.averages().minutes()).reversed();
        byTeam.values().forEach(players -> players.sort(byMinutes));
        return byTeam;
    }

    private static Averages averages(List<JsonNode> rows) {
        return new Averages(
                (int) average(rows, "gamesPlayed"),
                average(rows, "avgMinutes"),
                average(rows, "avgPoints"),
                average(rows, "avgFieldGoalsMade"),
                average(rows, "avgFieldGoalsAttempted"),
                average(rows, "avgThreePointFieldGoalsMade"),
                average(rows, "avgThreePointFieldGoalsAttempted"),
                average(rows, "avgFreeThrowsMade"),
                average(rows, "avgFreeThrowsAttempted"),
                average(rows, "avgRebounds"),
                average(rows, "avgAssists"),
                average(rows, "avgSteals"),
                average(rows, "avgBlocks"),
                average(rows, "avgTurnovers"));
    }

    /** Every team's averages by team id. The categories about opponents have the same stats under the same names. */
    static Map<String, TeamStats> teams(JsonNode raw) {
        Map<String, JsonNode> names = namesByCategory(raw.path("categories"));
        var teams = new HashMap<String, TeamStats>();
        objects(raw.path("teams")).forEach(entry -> {
            String id = text(entry.path("team").path("id"));
            if (id != null) {
                Map<Boolean, List<JsonNode>> categories = objects(entry.path("categories"))
                        .collect(Collectors.partitioningBy(SeasonStatsMapper::isAboutOpponents));
                List<JsonNode> own = rows(categories.get(false), names);
                int games = (int) average(own, "gamesPlayed");
                teams.put(id, new TeamStats(rates(games, own), rates(games, rows(categories.get(true), names))));
            }
        });
        return teams;
    }

    private static boolean isAboutOpponents(JsonNode category) {
        return orEmpty(text(category, "displayName", "name")).toLowerCase(Locale.ROOT).startsWith("opponent");
    }

    private static TeamRates rates(int games, List<JsonNode> rows) {
        return new TeamRates(
                games,
                average(rows, "avgPoints"),
                average(rows, "avgFieldGoalsMade"),
                average(rows, "avgFieldGoalsAttempted"),
                average(rows, "avgThreePointFieldGoalsMade"),
                average(rows, "avgThreePointFieldGoalsAttempted"),
                average(rows, "avgFreeThrowsMade"),
                average(rows, "avgFreeThrowsAttempted"),
                average(rows, "avgOffensiveRebounds"),
                average(rows, "avgDefensiveRebounds"),
                average(rows, "avgAssists"),
                average(rows, "avgTurnovers"),
                average(rows, "avgSteals"),
                average(rows, "avgBlocks"));
    }

    /** From the first category that has it. */
    private static double average(List<JsonNode> rows, String stat) {
        return rows.stream()
                .map(row -> Json.decimal(row.path(stat)))
                .filter(Objects::nonNull)
                .findFirst()
                .orElse(0.0);
    }

    /** The names of the stats are listed once for everybody, and only for the first of a repeated category. */
    private static Map<String, JsonNode> namesByCategory(JsonNode glossary) {
        var names = new HashMap<String, JsonNode>();
        objects(glossary)
                .filter(category -> !category.path("names").isEmpty())
                .forEach(category -> names.putIfAbsent(orEmpty(text(category.path("name"))), category.path("names")));
        return names;
    }

    private static List<JsonNode> rows(List<JsonNode> categories, Map<String, JsonNode> names) {
        return categories.stream()
                .map(category -> Json.row(
                        names.getOrDefault(orEmpty(text(category.path("name"))), MissingNode.getInstance()),
                        category.path("values")))
                .toList();
    }
}
