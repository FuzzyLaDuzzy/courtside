package app.courtside.provider.espn;

import static app.courtside.provider.espn.Json.objects;
import static app.courtside.provider.espn.Json.text;
import static app.courtside.provider.espn.Json.whole;

import app.courtside.model.GameSummary;
import app.courtside.model.RosterPlayer;
import app.courtside.model.TeamOverview;
import app.courtside.model.TeamRecord;
import app.courtside.model.TeamRef;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.jspecify.annotations.Nullable;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.MissingNode;

final class TeamMapper {

    private TeamMapper() {}

    static @Nullable TeamRef team(JsonNode team) {
        String id = text(team.path("id"));
        if (id == null) {
            return null;
        }
        String location = text(team.path("location"));
        String abbreviation = Objects.requireNonNullElse(text(team, "abbreviation", "shortDisplayName"), "TBD");
        String name = Objects.requireNonNullElse(text(team, "name", "shortDisplayName"), abbreviation);
        String displayName = text(team.path("displayName"));
        if (displayName == null) {
            displayName = Stream.of(location, name).filter(Objects::nonNull).collect(Collectors.joining(" "));
        }
        String logo = text(team.path("logo"));
        String logoDark = text(team.path("logoDark"));
        return new TeamRef(
                id,
                abbreviation,
                name,
                displayName,
                location,
                Json.color(team.path("color")),
                Json.color(team.path("alternateColor")),
                Images.logo(logo != null ? logo : bestLogo(team.path("logos"), false)),
                Images.logo(logoDark != null ? logoDark : bestLogo(team.path("logos"), true)));
    }

    /** The league's teams by name, without the All-Star ones and those that no longer play. */
    static List<TeamRef> teams(JsonNode raw) {
        return objects(raw.path("sports").path(0).path("leagues"))
                .flatMap(league -> objects(league.path("teams")))
                .map(item -> item.path("team").isEmpty() ? item : item.path("team"))
                .filter(team -> !Json.isTrue(team.path("isAllStar")))
                .filter(team -> !Boolean.FALSE.equals(Json.bool(team.path("isActive"))))
                .map(TeamMapper::team)
                .filter(Objects::nonNull)
                .collect(Collectors.toMap(TeamRef::id, team -> team, (first, again) -> first))
                .values()
                .stream()
                .sorted(Comparator.comparing(TeamRef::displayName))
                .toList();
    }

    /** Null when ESPN's team has no id. */
    static @Nullable TeamOverview overview(JsonNode raw, JsonNode roster) {
        JsonNode info = raw.path("team").isEmpty() ? raw : raw.path("team");
        TeamRef team = team(info);
        if (team == null) {
            return null;
        }
        // The roster's line first: the team address gets some wrong ("5th in Eastern Conference Division").
        String standing = text(roster.path("team").path("standingSummary"));
        return new TeamOverview(
                team,
                record(info.path("record").path("items")),
                standing != null ? standing : text(info.path("standingSummary")),
                text(info.path("franchise").path("venue").path("fullName")),
                coach(roster.path("coach").path(0)),
                roster(roster.path("athletes")));
    }

    private static TeamRecord record(JsonNode items) {
        JsonNode total = last(items, "type", "total");
        JsonNode stats = total.path("stats");
        return new TeamRecord(
                text(total.path("summary")),
                text(last(items, "type", "home").path("summary")),
                text(last(items, "type", "road").path("summary")),
                whole(last(stats, "name", "wins").path("value")),
                whole(last(stats, "name", "losses").path("value")));
    }

    private static JsonNode last(JsonNode items, String field, String value) {
        return objects(items)
                .filter(item -> value.equals(text(item.path(field))))
                .reduce((first, second) -> second)
                .orElse(MissingNode.getInstance());
    }

    private static @Nullable String coach(JsonNode coach) {
        String name = Stream.of(text(coach.path("firstName")), text(coach.path("lastName")))
                .filter(Objects::nonNull)
                .collect(Collectors.joining(" "));
        return name.isEmpty() ? null : name;
    }

    /** By last name. ESPN sends a list of players, or (older responses) of positions with their players. */
    private static List<RosterPlayer> roster(JsonNode athletes) {
        boolean grouped = athletes.valueStream().allMatch(entry -> entry.has("items"));
        return (grouped ? objects(athletes).flatMap(group -> objects(group.path("items"))) : objects(athletes))
                .map(TeamMapper::rosterPlayer)
                .filter(Objects::nonNull)
                .sorted(Comparator.comparing((RosterPlayer player) -> player.name().substring(player.name().lastIndexOf(' ') + 1))
                        .thenComparing(RosterPlayer::name))
                .toList();
    }

    private static @Nullable RosterPlayer rosterPlayer(JsonNode player) {
        String id = text(player.path("id"));
        if (id == null) {
            return null;
        }
        return new RosterPlayer(
                id,
                Json.orEmpty(text(player, "displayName", "fullName")),
                text(player.path("jersey")),
                PlayerMapper.position(player),
                text(player.path("position").path("displayName")),
                Images.headshot(player),
                text(player.path("displayHeight")),
                text(player.path("displayWeight")),
                whole(player.path("age")),
                whole(player.path("experience").path("years")),
                text(player.path("injuries").path(0).path("status")));
    }

    /** The games of several schedule responses (regular season, playoffs) by date, each once. */
    static List<GameSummary> schedule(JsonNode... responses) {
        var games = new LinkedHashMap<String, GameSummary>();
        Stream.of(responses)
                .flatMap(response -> objects(response.path("events")))
                .map(GameMapper::game)
                .filter(Objects::nonNull)
                .forEach(game -> games.put(game.id(), game));
        return games.values().stream().sorted(GameMapper.BY_DATE).toList();
    }

    /** ESPN lists many versions of a logo: prefer the plain one for the background. */
    private static @Nullable String bestLogo(JsonNode logos, boolean dark) {
        return objects(logos)
                .filter(logo -> text(logo.path("href")) != null)
                .max(Comparator.comparingInt(logo -> logoScore(logo, dark)))
                .map(logo -> text(logo.path("href")))
                .orElse(null);
    }

    private static int logoScore(JsonNode logo, boolean dark) {
        Set<String> kinds = logo.path("rel").valueStream().map(kind -> Json.orEmpty(text(kind))).collect(Collectors.toSet());
        int score = kinds.contains("dark") == dark ? 4 : 0;
        long besidesDark = kinds.stream().filter(kind -> !kind.equals("dark")).count();
        if (kinds.contains("default") || (kinds.contains("full") && besidesDark <= 1)) {
            score += 2;
        }
        if (kinds.contains("scoreboard")) {
            score -= 1;
        }
        if (kinds.stream().anyMatch(kind -> kind.startsWith("primary_logo") || kind.startsWith("secondary_logo"))) {
            score -= 3;
        }
        return score;
    }
}
