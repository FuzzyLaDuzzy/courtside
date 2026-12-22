package app.courtside.provider.espn;

import static app.courtside.provider.espn.Json.decimal;
import static app.courtside.provider.espn.Json.isTrue;
import static app.courtside.provider.espn.Json.objects;
import static app.courtside.provider.espn.Json.orEmpty;
import static app.courtside.provider.espn.Json.text;
import static app.courtside.provider.espn.Json.whole;

import app.courtside.model.Play;
import app.courtside.model.Shot;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.regex.Pattern;
import org.jspecify.annotations.Nullable;
import tools.jackson.databind.JsonNode;

/** The play-by-play in words, and the shots in it with their spot on the court. */
final class PlayMapper {

    /**
     * ESPN puts a shot on a half court in feet: x across it (0-50, the basket at 25), y from the basket's
     * end with the rim near y = 1. The rim is 5.25 ft from the baseline, which puts that at y = -4.25.
     */
    private static final double BASELINE_Y = -4.25;

    private static final double COURT_WIDTH = 50;
    private static final double HALF_COURT = 47;

    /**
     * The shooter, when the box score doesn't have them: "Karl-Anthony Towns misses 26-foot three point
     * jumper" or, blocked, "Bam Adebayo blocks Tyler Kolek 's 8-foot driving floating jump shot".
     */
    private static final Pattern SHOOTER =
            Pattern.compile("^(?:.+? blocks (?<blocked>.+?) ?'s |(?<shooter>.+?) (?:makes|misses) )");

    private static final Pattern SPACES = Pattern.compile("\\s+", Pattern.UNICODE_CHARACTER_CLASS);

    private PlayMapper() {}

    /** In game order. A play without words has nothing to show and is left out. */
    static List<Play> plays(JsonNode summary) {
        var plays = new ArrayList<Play>();
        int away = 0;
        int home = 0;
        for (JsonNode play : objects(summary.path("plays")).toList()) {
            away = whole(play.path("awayScore"), away);
            home = whole(play.path("homeScore"), home);
            String id = text(play.path("id"));
            String words = text(play.path("text"));
            if (id != null && words != null) {
                var clock = GameClock.of(play);
                plays.add(new Play(
                        id,
                        clock.period(),
                        orEmpty(clock.display()),
                        text(play.path("team").path("id")),
                        SPACES.matcher(words).replaceAll(" "), // ESPN writes "bad pass\nturnover"
                        isTrue(play.path("scoringPlay")),
                        away,
                        home));
            }
        }
        return plays;
    }

    /** Field-goal attempts in game order. Free throws have no spot on the court and are left out. */
    static List<Shot> shots(JsonNode summary) {
        Map<String, String> names = playerNames(summary);
        return objects(summary.path("plays"))
                .filter(play -> isTrue(play.path("shootingPlay")))
                .map(play -> shot(play, names))
                .filter(Objects::nonNull)
                .toList();
    }

    private static @Nullable Shot shot(JsonNode play, Map<String, String> names) {
        int attempted = whole(play.path("pointsAttempted"), 0);
        int points = attempted != 0 ? attempted : whole(play.path("scoreValue"), 0);
        Double x = decimal(play.path("coordinate").path("x"));
        Double y = decimal(play.path("coordinate").path("y"));
        String id = text(play.path("id"));
        String teamId = text(play.path("team").path("id"));
        if ((points != 2 && points != 3) || x == null || y == null || id == null || teamId == null) {
            return null;
        }
        double depth = y - BASELINE_Y;
        // Missing spots come as huge numbers. A heave can come from past half court.
        if (x < -2 || x > COURT_WIDTH + 2 || depth < -1 || depth > 2 * HALF_COURT) {
            return null;
        }
        String shooter = objects(play.path("participants"))
                .findFirst()
                .map(participant -> text(participant.path("athlete").path("id")))
                .orElse(null);
        String description = text(play.path("text"));
        var clock = GameClock.of(play);
        return new Shot(
                id,
                teamId,
                shooter,
                names.containsKey(shooter) ? names.get(shooter) : nameIn(orEmpty(description)),
                Math.clamp(x, 0, COURT_WIDTH),
                Math.max(depth, 0),
                isTrue(play.path("scoringPlay")),
                points,
                clock.period(),
                orEmpty(clock.display()),
                description);
    }

    private static @Nullable String nameIn(String description) {
        var named = SHOOTER.matcher(description);
        if (!named.find()) {
            return null;
        }
        return named.group("blocked") != null ? named.group("blocked") : named.group("shooter");
    }

    private static Map<String, String> playerNames(JsonNode summary) {
        var names = new HashMap<String, String>();
        objects(summary.path("boxscore").path("players"))
                .flatMap(team -> objects(team.path("statistics")))
                .flatMap(block -> objects(block.path("athletes")))
                .map(row -> row.path("athlete"))
                .forEach(athlete -> {
                    String id = text(athlete.path("id"));
                    String name = text(athlete, "shortName", "displayName");
                    if (id != null && name != null) {
                        names.put(id, name);
                    }
                });
        return names;
    }
}
