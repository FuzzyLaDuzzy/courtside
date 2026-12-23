package app.courtside.provider.espn;

import static app.courtside.provider.espn.Json.objects;
import static app.courtside.provider.espn.Json.orEmpty;
import static app.courtside.provider.espn.Json.text;
import static app.courtside.provider.espn.Json.whole;

import app.courtside.model.GameStatus;
import app.courtside.model.PastSeason;
import app.courtside.model.SeasonGame;
import app.courtside.provider.espn.EspnUrls.SeasonPart;
import java.util.List;
import java.util.Objects;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.jspecify.annotations.Nullable;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.MissingNode;

/** A month's scoreboard, for the simulations: only who played whom, when, and the score. */
final class SeasonGamesMapper {

    /** The one game of the regular season that doesn't count in the standings. */
    private static final Pattern CUP_FINAL =
            Pattern.compile("\\bcup\\b.*\\b(championship|final)\\b", Pattern.CASE_INSENSITIVE);

    private SeasonGamesMapper() {}

    static List<SeasonGame> regularSeason(JsonNode raw) {
        return games(objects(raw.path("events")).toList(), SeasonPart.REGULAR);
    }

    /** @param season the year it ends: a month may have games of two (October 2020 did) */
    static PastSeason pastSeason(JsonNode raw, int season) {
        List<JsonNode> events = objects(raw.path("events"))
                .filter(event -> whole(event.path("season").path("year"), 0) == season)
                .toList();
        return new PastSeason(games(events, SeasonPart.REGULAR), games(events, SeasonPart.PLAYOFFS));
    }

    private static List<SeasonGame> games(List<JsonNode> events, SeasonPart part) {
        return events.stream()
                .filter(event -> whole(event.path("season").path("type"), 0) == part.code())
                .map(SeasonGamesMapper::game)
                .filter(Objects::nonNull)
                .toList();
    }

    private static @Nullable SeasonGame game(JsonNode event) {
        JsonNode competition = event.path("competitions").path(0);
        String notes = objects(competition.path("notes"))
                .map(note -> orEmpty(text(note.path("headline"))))
                .collect(Collectors.joining(" "));
        JsonNode home = side(competition, "home");
        JsonNode away = side(competition, "away");
        String id = text(event.path("id"));
        String homeId = text(home.path("team").path("id"));
        String awayId = text(away.path("team").path("id"));
        if (id == null || homeId == null || awayId == null || CUP_FINAL.matcher(notes).find()) {
            return null;
        }
        GameStatus status = GameMapper.status(event.path("status"));
        return new SeasonGame(
                id,
                Json.instant(event.path("date")),
                homeId,
                awayId,
                status.state(),
                status.started() ? whole(home.path("score")) : null,
                status.started() ? whole(away.path("score")) : null);
    }

    private static JsonNode side(JsonNode competition, String side) {
        return objects(competition.path("competitors"))
                .filter(competitor -> side.equals(text(competitor.path("homeAway"))))
                .findFirst()
                .orElse(MissingNode.getInstance());
    }
}
