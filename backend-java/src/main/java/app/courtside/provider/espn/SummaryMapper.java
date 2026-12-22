package app.courtside.provider.espn;

import static app.courtside.provider.espn.Json.decimal;
import static app.courtside.provider.espn.Json.isTrue;
import static app.courtside.provider.espn.Json.objects;
import static app.courtside.provider.espn.Json.orEmpty;
import static app.courtside.provider.espn.Json.text;
import static app.courtside.provider.espn.Json.whole;

import app.courtside.model.GameDetail;
import app.courtside.model.GameDetail.BoxPlayer;
import app.courtside.model.GameDetail.InjuredPlayer;
import app.courtside.model.GameDetail.TeamBox;
import app.courtside.model.GameDetail.TeamGameStats;
import app.courtside.model.GameDetail.TeamInjuries;
import app.courtside.model.GameDetail.TeamLeaders;
import app.courtside.model.GameDetail.TeamSeasonStats;
import app.courtside.model.GameSummary;
import app.courtside.model.Leader;
import app.courtside.model.SeasonSeries;
import app.courtside.model.SeasonSeries.Meeting;
import app.courtside.model.StatLine;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Stream;
import org.jspecify.annotations.Nullable;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.MissingNode;

/** One game's page, from ESPN's {@code /summary?event={id}}. */
final class SummaryMapper {

    private static final Set<String> NO_POSITION = Set.of("NA", "N/A", "-", "--", "UN");

    private SummaryMapper() {}

    /** Null when the summary has no usable header. */
    static @Nullable GameDetail game(JsonNode summary) {
        GameSummary header = GameMapper.game(summary.path("header"));
        if (header == null) {
            return null;
        }
        JsonNode info = summary.path("gameInfo");
        GameSummary game = header.venue() != null ? header : header.withVenue(text(info.path("venue").path("fullName")));
        int attendance = whole(info.path("attendance"), 0);
        List<String> teams = List.of(game.away().team().id(), game.home().team().id());
        var flow = GameFlow.of(summary, game);
        return new GameDetail(
                game,
                attendance == 0 ? null : attendance,
                teams.stream().map(id -> box(id, summary.path("boxscore"))).filter(Objects::nonNull).toList(),
                byTeam(summary.path("leaders"), teams, SummaryMapper::leaders, TeamLeaders::teamId),
                WinProbabilityMapper.winProbability(summary),
                PlayMapper.shots(summary),
                flow.rating(),
                flow.runs(),
                PlayMapper.plays(summary),
                byTeam(summary.path("injuries"), teams, SummaryMapper::injuries, TeamInjuries::teamId),
                series(summary.path("seasonseries")));
    }

    /** ESPN's one-entry-per-team lists, away then home. */
    private static <T> List<T> byTeam(
            JsonNode entries, List<String> teams, Function<JsonNode, T> mapper, Function<T, String> teamId) {
        return objects(entries)
                .filter(entry -> teams.contains(orEmpty(teamId(entry))))
                .map(mapper)
                .sorted(Comparator.comparingInt(item -> teams.indexOf(teamId.apply(item))))
                .toList();
    }

    private static @Nullable String teamId(JsonNode entry) {
        return text(entry.path("team").path("id"));
    }

    // ------------------------------------------------------------- box score

    /** Null when the box score doesn't mention the team. */
    private static @Nullable TeamBox box(String teamId, JsonNode boxscore) {
        JsonNode team = lastFor(teamId, boxscore.path("teams"));
        JsonNode group = lastFor(teamId, boxscore.path("players"));
        if (team.isMissingNode() && group.isMissingNode()) {
            return null;
        }
        Map<String, JsonNode> totals = totals(team.path("statistics"));
        JsonNode table = group.path("statistics").path(0);
        JsonNode keys = table.path("keys");
        return new TeamBox(
                teamId,
                objects(table.path("athletes")).map(row -> player(row, keys)).filter(Objects::nonNull).toList(),
                StatLines.of(keys, table.path("totals")),
                gameStats(totals),
                seasonStats(totals));
    }

    private static JsonNode lastFor(String teamId, JsonNode entries) {
        return objects(entries)
                .filter(entry -> teamId.equals(teamId(entry)))
                .reduce((first, second) -> second)
                .orElse(MissingNode.getInstance());
    }

    private static Map<String, JsonNode> totals(JsonNode statistics) {
        var totals = new HashMap<String, JsonNode>();
        objects(statistics).forEach(stat -> totals.put(text(stat.path("name")), stat.path("displayValue")));
        return totals;
    }

    private static @Nullable TeamGameStats gameStats(Map<String, JsonNode> totals) {
        if (!totals.containsKey(StatLines.FIELD_GOALS)) {
            return null;
        }
        // The total includes the team's own turnovers (a shot clock violation), not just its players'.
        if (StatLines.stat(totals, "totalTurnovers") != null) {
            totals.put("turnovers", totals.get("totalTurnovers"));
        }
        return new TeamGameStats(
                StatLines.of(totals),
                StatLines.stat(totals, "pointsInPaint"),
                StatLines.stat(totals, "fastBreakPoints"),
                StatLines.stat(totals, "turnoverPoints"),
                StatLines.stat(totals, "largestLead"));
    }

    /** Before tip-off the same list holds season averages instead. */
    private static @Nullable TeamSeasonStats seasonStats(Map<String, JsonNode> totals) {
        if (totals.containsKey(StatLines.FIELD_GOALS) || !totals.containsKey("avgPoints")) {
            return null;
        }
        Function<String, JsonNode> stat = name -> totals.getOrDefault(name, MissingNode.getInstance());
        return new TeamSeasonStats(
                decimal(stat.apply("avgPoints")),
                decimal(stat.apply("avgPointsAgainst")),
                decimal(stat.apply("fieldGoalPct")),
                decimal(stat.apply("threePointFieldGoalPct")),
                decimal(stat.apply("avgRebounds")),
                decimal(stat.apply("avgAssists")),
                decimal(stat.apply("avgSteals")),
                decimal(stat.apply("avgBlocks")),
                decimal(stat.apply("avgTotalTurnovers")),
                text(stat.apply("streak")),
                text(stat.apply("Last Ten Games")));
    }

    private static @Nullable BoxPlayer player(JsonNode row, JsonNode keys) {
        JsonNode athlete = row.path("athlete");
        String id = text(athlete.path("id"));
        if (id == null) {
            return null;
        }
        JsonNode values = row.path("stats");
        boolean didNotPlay = isTrue(row.path("didNotPlay")) || values.isEmpty();
        return new BoxPlayer(
                id,
                orEmpty(text(athlete, "displayName", "shortName")),
                orEmpty(text(athlete, "shortName", "displayName")),
                text(athlete.path("jersey")),
                position(athlete.path("position")),
                Images.headshot(athlete),
                isTrue(row.path("starter")),
                didNotPlay,
                didNotPlay ? text(row.path("reason")) : null, // ESPN fills it in for everyone
                isTrue(row.path("ejected")),
                didNotPlay ? null : StatLines.of(keys, values));
    }

    private static @Nullable String position(JsonNode position) {
        String abbreviation = text(position.isObject() ? position.path("abbreviation") : position);
        return abbreviation == null || NO_POSITION.contains(abbreviation.toUpperCase(Locale.ROOT)) ? null : abbreviation;
    }

    // --------------------------------------------------- leaders and injuries

    private static TeamLeaders leaders(JsonNode entry) {
        List<Leader> leaders = objects(entry.path("leaders"))
                .map(GameMapper::leader)
                .filter(Objects::nonNull)
                .toList();
        return new TeamLeaders(orEmpty(teamId(entry)), leaders);
    }

    private static TeamInjuries injuries(JsonNode entry) {
        List<InjuredPlayer> players = objects(entry.path("injuries"))
                .map(SummaryMapper::injury)
                .filter(Objects::nonNull)
                .toList();
        return new TeamInjuries(orEmpty(teamId(entry)), players);
    }

    private static @Nullable InjuredPlayer injury(JsonNode injury) {
        JsonNode athlete = injury.path("athlete");
        String id = text(athlete.path("id"));
        String status = text(injury.path("status"));
        if (id == null || status == null) {
            return null;
        }
        String type = text(injury.path("details").path("type"));
        String detail = type != null ? type : text(injury.path("type"));
        return new InjuredPlayer(
                id,
                orEmpty(text(athlete, "shortName", "displayName")),
                detail == null ? status : "%s (%s)".formatted(status, detail));
    }

    // --------------------------------------------------------- season series

    /** In ESPN's order: in the playoffs that can be the round and then the regular season. */
    private static List<SeasonSeries> series(JsonNode entries) {
        return objects(entries)
                .map(entry -> new SeasonSeries(
                        Objects.requireNonNullElse(text(entry, "title", "description"), "Season series"),
                        text(entry.path("summary")),
                        objects(entry.path("events")).map(SummaryMapper::meeting).filter(Objects::nonNull).toList()))
                .filter(series -> !series.games().isEmpty())
                .toList();
    }

    private static @Nullable Meeting meeting(JsonNode event) {
        JsonNode away = competitor(event, "away");
        JsonNode home = competitor(event, "home");
        String id = text(event.path("id"));
        String date = text(event.path("date"));
        String awayId = teamId(away);
        String homeId = teamId(home);
        if (id == null || date == null || awayId == null || homeId == null) {
            return null;
        }
        JsonNode type = event.path("statusType");
        String fromType = text(type.path("state"));
        String state = fromType != null ? fromType : Objects.requireNonNullElse(text(event.path("status")), "pre");
        boolean played = !state.equals("pre"); // ESPN has games not yet played at 0-0
        return new Meeting(
                id,
                date,
                state,
                orEmpty(text(type, "shortDetail", "description")),
                awayId,
                homeId,
                played ? whole(away.path("score")) : null,
                played ? whole(home.path("score")) : null,
                Stream.of(away, home)
                        .filter(team -> isTrue(team.path("winner")))
                        .findFirst()
                        .map(SummaryMapper::teamId)
                        .orElse(null));
    }

    private static JsonNode competitor(JsonNode event, String side) {
        return objects(event.path("competitors"))
                .filter(competitor -> side.equals(text(competitor.path("homeAway"))))
                .reduce((first, second) -> second)
                .orElse(MissingNode.getInstance());
    }
}
