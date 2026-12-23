package app.courtside.provider.espn;

import static app.courtside.provider.espn.Json.objects;
import static app.courtside.provider.espn.Json.orEmpty;
import static app.courtside.provider.espn.Json.text;
import static app.courtside.provider.espn.Json.whole;

import app.courtside.model.Calendar;
import app.courtside.model.GamePhase;
import app.courtside.model.GameState;
import app.courtside.model.GameStatus;
import app.courtside.model.GameSummary;
import app.courtside.model.GameTeam;
import app.courtside.model.Leader;
import app.courtside.model.Scoreboard;
import app.courtside.model.TeamRef;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.TreeSet;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.jspecify.annotations.Nullable;
import tools.jackson.databind.JsonNode;

/** Games as the scoreboard lists them; the header of a game summary has the same shape. */
final class GameMapper {

    private static final Map<String, String> LEADER_LABELS = Map.of(
            "points", "PTS",
            "rebounds", "REB",
            "assists", "AST",
            "pointsPerGame", "PPG",
            "reboundsPerGame", "RPG",
            "assistsPerGame", "APG");

    static final Comparator<GameSummary> BY_DATE =
            Comparator.comparing(GameSummary::date, Comparator.nullsLast(Comparator.naturalOrder()));

    private GameMapper() {}

    static Scoreboard scoreboard(JsonNode raw, LocalDate day) {
        List<GameSummary> games = objects(raw.path("events"))
                .map(GameMapper::game)
                .filter(Objects::nonNull)
                .sorted(BY_DATE)
                .toList();
        return new Scoreboard(day.format(DateTimeFormatter.BASIC_ISO_DATE), games);
    }

    static Calendar calendar(JsonNode raw) {
        JsonNode league = raw.path("leagues").path(0);
        var days = new TreeSet<String>();
        for (JsonNode entry : league.path("calendar")) {
            String date = orEmpty(text(entry.isObject() ? entry.path("startDate") : entry));
            if (date.matches("\\d{4}-\\d{2}-\\d{2}.*")) {
                days.add(date.substring(0, 10).replace("-", ""));
            }
        }
        return new Calendar(text(league.path("season"), "displayName", "year"), List.copyOf(days));
    }

    /** Null when ESPN's event lacks an id or one of its teams. */
    static @Nullable GameSummary game(JsonNode event) {
        String id = text(event.path("id"));
        JsonNode competition = event.path("competitions").path(0);
        if (id == null || competition.isEmpty()) {
            return null;
        }
        GameStatus status = status(event.path("status").isEmpty() ? competition.path("status") : event.path("status"));
        Sides sides = Sides.of(objects(competition.path("competitors")).toList());
        GameTeam home = competitor(sides.home(), GameTeam.Side.HOME, status);
        GameTeam away = competitor(sides.away(), GameTeam.Side.AWAY, status);
        if (home == null || away == null) {
            return null;
        }
        if (status.period() == 0 && status.started()) {
            // A final game's summary has no period; its line score still tells how many were played.
            status = status.withPeriod(Math.max(home.linescores().size(), away.linescores().size()));
        }
        JsonNode dated = text(event.path("date")) != null ? event : competition;
        String note = text(competition.path("notes").path(0).path("headline"));
        return new GameSummary(
                id,
                Json.instant(dated.path("date")),
                status,
                home,
                away,
                text(competition.path("venue").path("fullName")),
                broadcast(competition),
                note != null ? note : text(event.path("gameNote")));
    }

    private static GameStatus status(JsonNode raw) {
        JsonNode type = raw.path("type");
        String name = orEmpty(text(type.path("name"))).toUpperCase(Locale.ROOT);
        GameState state = state(name, orEmpty(text(type.path("state"))).toLowerCase(Locale.ROOT));
        GamePhase phase = switch (name) {
            case "STATUS_HALFTIME" -> GamePhase.HALFTIME;
            case "STATUS_END_PERIOD" -> GamePhase.END_PERIOD;
            default -> null;
        };
        return new GameStatus(
                state,
                phase,
                whole(raw.path("period"), 0),
                state == GameState.IN ? text(raw.path("displayClock")) : null,
                text(type, "shortDetail", "detail"),
                Json.isTrue(type.path("completed")));
    }

    private static GameState state(String name, String state) {
        if (name.contains("POSTPONED")) {
            return GameState.POSTPONED;
        }
        if (name.contains("CANCELED") || name.contains("CANCELLED")) {
            return GameState.CANCELED;
        }
        return switch (state) {
            case "in" -> GameState.IN;
            case "post" -> GameState.POST;
            default -> GameState.PRE;
        };
    }

    private record Sides(@Nullable JsonNode home, @Nullable JsonNode away) {

        static Sides of(List<JsonNode> competitors) {
            var named = new Sides(find(competitors, "home"), find(competitors, "away"));
            if (named.home == null && named.away == null && competitors.size() == 2) {
                return new Sides(competitors.getFirst(), competitors.getLast()); // ESPN lists the home team first
            }
            return named;
        }

        private static @Nullable JsonNode find(List<JsonNode> competitors, String side) {
            return competitors.stream()
                    .filter(competitor -> side.equals(text(competitor.path("homeAway"))))
                    .findFirst()
                    .orElse(null);
        }
    }

    private static @Nullable GameTeam competitor(@Nullable JsonNode raw, GameTeam.Side side, GameStatus status) {
        TeamRef team = raw == null ? null : TeamMapper.team(raw.path("team"));
        if (team == null) {
            return null;
        }
        return new GameTeam(
                team,
                side,
                status.started() ? whole(raw.path("score")) : null,
                status.state() == GameState.POST ? Json.bool(raw.path("winner")) : null,
                record(raw),
                status.started() ? linescores(raw) : List.of(),
                pointsLeader(raw));
    }

    /** The overall record. The scoreboard says "records", a game summary "record". */
    private static @Nullable String record(JsonNode competitor) {
        List<JsonNode> records = Stream.of("records", "record")
                .map(field -> objects(competitor.path(field)).toList())
                .filter(found -> !found.isEmpty())
                .findFirst()
                .orElse(List.of());
        return records.stream()
                .filter(record -> "total".equals(text(record.path("type"))) || "overall".equals(text(record.path("name"))))
                .findFirst()
                .map(record -> text(record, "summary", "displayValue"))
                .orElseGet(() -> records.isEmpty() ? null : text(records.getFirst().path("summary")));
    }

    private static List<Integer> linescores(JsonNode competitor) {
        return objects(competitor.path("linescores"))
                .sorted(Comparator.comparingInt(line -> whole(line.path("period"), 0)))
                .map(line -> whole(line.path("value"), whole(line.path("displayValue"), 0)))
                .toList();
    }

    private static @Nullable Leader pointsLeader(JsonNode competitor) {
        return objects(competitor.path("leaders"))
                .filter(category -> List.of("points", "pointsPerGame").contains(orEmpty(text(category.path("name")))))
                .map(GameMapper::leader)
                .filter(Objects::nonNull)
                .findFirst()
                .orElse(null);
    }

    /** The first athlete of a category: {"name": "points", "leaders": [...]}. */
    static @Nullable Leader leader(JsonNode category) {
        String stat = text(category.path("name"));
        JsonNode top = category.path("leaders").path(0);
        JsonNode athlete = top.path("athlete");
        String id = text(athlete.path("id"));
        if (stat == null || id == null) {
            return null;
        }
        String label = stat.toUpperCase(Locale.ROOT);
        return new Leader(
                id,
                orEmpty(text(athlete, "displayName", "fullName")),
                orEmpty(text(athlete, "shortName", "displayName")),
                Images.headshot(athlete),
                orEmpty(text(top.path("displayValue"))),
                LEADER_LABELS.getOrDefault(stat, label.substring(0, Math.min(4, label.length()))));
    }

    /** National channels if there are any, else the local ones; two at most. */
    private static @Nullable String broadcast(JsonNode competition) {
        String direct = text(competition.path("broadcast"));
        if (direct != null) {
            return direct;
        }
        List<JsonNode> all = objects(competition.path("broadcasts")).toList();
        List<JsonNode> national =
                all.stream().filter(item -> "national".equals(text(item.path("market")))).toList();
        String names = (national.isEmpty() ? all : national)
                .stream()
                        // Scoreboard: {"names": [...]}; game summary: {"media": {"shortName": ...}}
                        .flatMap(item -> item.path("names").isEmpty()
                                ? Stream.of(item.path("media").path("shortName"))
                                : item.path("names").valueStream())
                        .map(Json::text)
                        .filter(Objects::nonNull)
                        .distinct()
                        .limit(2)
                        .collect(Collectors.joining(" · "));
        return names.isEmpty() ? null : names;
    }
}
