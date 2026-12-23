package app.courtside.provider.espn;

import static app.courtside.provider.espn.Json.decimal;
import static app.courtside.provider.espn.Json.objects;
import static app.courtside.provider.espn.Json.orEmpty;
import static app.courtside.provider.espn.Json.text;
import static app.courtside.provider.espn.Json.whole;

import app.courtside.model.PlayerGame;
import app.courtside.model.PlayerGame.Result;
import app.courtside.model.PlayerGame.SeasonType;
import app.courtside.model.PlayerOverview;
import app.courtside.model.PlayerProfile;
import app.courtside.model.SearchResults.PlayerHit;
import app.courtside.model.SeasonAverages;
import app.courtside.model.StatLine;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Set;
import org.jspecify.annotations.Nullable;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.MissingNode;

/** A player's page: bio, averages and game log. And the player search. */
final class PlayerMapper {

    private static final Set<String> NO_POSITION = Set.of("NA", "N/A", "-", "--", "UN");

    private static final SeasonAverages NOTHING = averages(MissingNode.getInstance());

    private PlayerMapper() {}

    /** Null when ESPN's athlete has no id. Without an overview (they haven't played) it's the bio alone. */
    static @Nullable PlayerOverview overview(JsonNode raw, JsonNode overview) {
        PlayerProfile profile = profile(raw.path("athlete").isEmpty() ? raw : raw.path("athlete"));
        if (profile == null) {
            return null;
        }
        JsonNode statistics = overview.path("statistics");
        List<JsonNode> splits = objects(statistics.path("splits")).toList();
        JsonNode career = split(splits, "Career");
        JsonNode regular = split(splits, "Regular Season");
        JsonNode season = regular.isMissingNode()
                ? splits.stream().filter(split -> split != career).findFirst().orElse(regular)
                : regular;
        return new PlayerOverview(
                profile,
                text(raw.path("season"), "displayName", "year"),
                averages(statistics.path("names"), season.path("stats")),
                averages(statistics.path("names"), career.path("stats")));
    }

    private static @Nullable PlayerProfile profile(JsonNode athlete) {
        String id = text(athlete.path("id"));
        if (id == null) {
            return null;
        }
        JsonNode college = athlete.path("college");
        return new PlayerProfile(
                id,
                Objects.requireNonNullElse(text(athlete, "displayName", "fullName"), "Unknown player"),
                text(athlete.path("firstName")),
                text(athlete.path("lastName")),
                text(athlete, "jersey", "displayJersey"),
                text(athlete.path("position"), "displayName", "name"),
                position(athlete),
                Images.largeHeadshot(athlete),
                TeamMapper.team(athlete.path("team")),
                text(athlete.path("displayHeight")),
                text(athlete.path("displayWeight")),
                whole(athlete.path("age")),
                text(athlete.path("displayDOB")),
                text(athlete.path("displayBirthPlace")),
                text(college.isObject() ? college.path("name") : college),
                text(athlete.path("displayDraft")),
                text(athlete.path("displayExperience")),
                text(athlete.path("status").path("name")),
                injury(athlete.path("injuries").path(0)));
    }

    /** "G", or null for ESPN's ways of saying it doesn't know. */
    static @Nullable String position(JsonNode athlete) {
        JsonNode position = athlete.path("position");
        String abbreviation = text(position.isObject() ? position.path("abbreviation") : position);
        return abbreviation == null || NO_POSITION.contains(abbreviation.toUpperCase(Locale.ROOT)) ? null : abbreviation;
    }

    /** "Out (Groin)", or the status alone when ESPN gives no detail. */
    static @Nullable String injury(JsonNode injury) {
        String status = text(injury.path("status"));
        String part = text(injury.path("details").path("type"));
        String detail = part != null ? part : text(injury.path("type"));
        return status == null || detail == null ? status : "%s (%s)".formatted(status, detail);
    }

    private static JsonNode split(List<JsonNode> splits, String name) {
        return splits.stream()
                .filter(split -> name.equals(text(split.path("displayName"))))
                .findFirst()
                .orElse(MissingNode.getInstance());
    }

    private static @Nullable SeasonAverages averages(JsonNode names, JsonNode values) {
        SeasonAverages averages = averages(Json.row(names, values));
        return averages.equals(NOTHING) ? null : averages;
    }

    private static SeasonAverages averages(JsonNode row) {
        return new SeasonAverages(
                whole(row.path("gamesPlayed")),
                decimal(row.path("avgMinutes")),
                decimal(row.path("avgPoints")),
                decimal(row.path("avgRebounds")),
                decimal(row.path("avgAssists")),
                decimal(row.path("avgSteals")),
                decimal(row.path("avgBlocks")),
                decimal(row.path("avgTurnovers")),
                decimal(row.path("avgFouls")),
                decimal(row.path("fieldGoalPct")),
                decimal(row.path(row.has("threePointPct") ? "threePointPct" : "threePointFieldGoalPct")),
                decimal(row.path("freeThrowPct")));
    }

    // -------------------------------------------------------------- game log

    /** This season's games, newest first. Preseason ones only when there's nothing else. */
    static List<PlayerGame> games(JsonNode raw) {
        var games = new LinkedHashMap<String, PlayerGame>(); // ESPN can repeat a game in another category
        for (JsonNode season : objects(raw.path("seasonTypes")).toList()) {
            SeasonType type = seasonType(orEmpty(text(season.path("displayName"))));
            objects(season.path("categories")).flatMap(category -> objects(category.path("events"))).forEach(row -> {
                String id = text(row.path("eventId"));
                StatLine line = StatLines.of(raw.path("names"), row.path("stats"));
                if (id != null && line != null) {
                    games.putIfAbsent(id, game(id, raw.path("events").path(id), type, line));
                }
            });
        }
        boolean onlyPreseason = games.values().stream().allMatch(game -> game.seasonType() == SeasonType.PRESEASON);
        return games.values().stream()
                .filter(game -> onlyPreseason || game.seasonType() != SeasonType.PRESEASON)
                .sorted(Comparator.comparing(PlayerGame::date, Comparator.nullsLast(Comparator.reverseOrder())))
                .toList();
    }

    private static PlayerGame game(String id, JsonNode details, SeasonType type, StatLine line) {
        Boolean home = atHome(details);
        Integer homeScore = whole(details.path("homeTeamScore"));
        Integer awayScore = whole(details.path("awayTeamScore"));
        return new PlayerGame(
                id,
                Json.instant(details.path("gameDate")),
                TeamMapper.team(details.path("opponent")),
                home,
                switch (orEmpty(text(details.path("gameResult")))) {
                    case "W" -> Result.W;
                    case "L" -> Result.L;
                    case "T" -> Result.T;
                    default -> null;
                },
                home == null ? null : home ? homeScore : awayScore,
                home == null ? null : home ? awayScore : homeScore,
                type,
                text(details.path("eventNote")),
                line);
    }

    private static @Nullable Boolean atHome(JsonNode details) {
        String teamId = text(details.path("team").path("id"));
        String homeId = text(details.path("homeTeamId"));
        if (teamId != null && homeId != null) {
            return teamId.equals(homeId);
        }
        String atVs = text(details.path("atVs"));
        return atVs == null ? null : Boolean.valueOf(atVs.equals("vs"));
    }

    private static SeasonType seasonType(String displayName) {
        String name = displayName.toLowerCase(Locale.ROOT);
        if (name.contains("preseason")) {
            return SeasonType.PRESEASON;
        }
        if (name.contains("postseason") || name.contains("playoff")) {
            return SeasonType.POSTSEASON;
        }
        return name.contains("regular") ? SeasonType.REGULAR : SeasonType.OTHER;
    }

    // ---------------------------------------------------------------- search

    static List<PlayerHit> search(JsonNode raw) {
        return objects(raw.path("items"))
                .filter(item -> Objects.requireNonNullElse(text(item.path("type")), "player").equals("player"))
                .filter(item -> text(item.path("id")) != null)
                .map(item -> new PlayerHit(
                        orEmpty(text(item.path("id"))),
                        orEmpty(text(item, "displayName", "shortName")),
                        TeamMapper.team(item.path("teamRelationships").path(0).path("core")),
                        position(item),
                        text(item.path("jersey")),
                        Images.headshot(item),
                        !Json.isTrue(item.path("isRetired"))))
                .toList();
    }
}
