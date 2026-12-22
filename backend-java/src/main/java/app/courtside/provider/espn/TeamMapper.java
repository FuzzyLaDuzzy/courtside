package app.courtside.provider.espn;

import static app.courtside.provider.espn.Json.objects;
import static app.courtside.provider.espn.Json.text;

import app.courtside.model.TeamRef;
import java.util.Comparator;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.jspecify.annotations.Nullable;
import tools.jackson.databind.JsonNode;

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

    /** ESPN lists many versions of a logo: prefer the plain one for the background. */
    private static @Nullable String bestLogo(JsonNode logos, boolean dark) {
        return objects(logos)
                .filter(logo -> text(logo.path("href")) != null)
                .max(Comparator.comparingInt(logo -> logoScore(logo, dark)))
                .map(logo -> text(logo.path("href")))
                .orElse(null);
    }

    private static int logoScore(JsonNode logo, boolean dark) {
        Set<String> kinds = logo.path("rel").valueStream().map(JsonNode::asString).collect(Collectors.toSet());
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
