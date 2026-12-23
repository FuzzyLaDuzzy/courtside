package app.courtside.provider.espn;

import static org.assertj.core.api.Assertions.assertThat;

import app.courtside.model.SeasonGame;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

class SeasonGamesTest {

    private static String event(String id, int year, int type, String note) {
        return """
                {"id": "%s", "date": "2020-10-10T01:00Z", "season": {"year": %d, "type": %d},
                 "status": {"type": {"state": "post"}},
                 "competitions": [{"notes": [{"headline": "%s"}], "competitors": [
                    {"homeAway": "home", "score": "100", "team": {"id": "1"}},
                    {"homeAway": "away", "score": "90", "team": {"id": "2"}}]}]}""".formatted(id, year, type, note);
    }

    private static JsonNode month(String... events) {
        return JsonMapper.shared().readTree("{\"events\": [" + String.join(",", events) + "]}");
    }

    /** The season that ended in October 2020 shares that month with the one after it. */
    @Test
    void aPastSeasonLeavesOutTheGamesOfAnother() {
        var season = SeasonGamesMapper.pastSeason(
                month(event("1", 2020, 3, ""), event("2", 2021, 2, ""), event("3", 2021, 3, "")), 2021);
        assertThat(season.regular()).extracting(SeasonGame::id).containsExactly("2");
        assertThat(season.postseason()).extracting(SeasonGame::id).containsExactly("3");
    }

    @Test
    void onlyTheCupFinalDoesNotCount() {
        var games = SeasonGamesMapper.regularSeason(month(
                event("1", 2027, 2, "NBA Cup - Championship"),
                event("2", 2027, 2, "NBA Cup - Semifinals"),
                event("3", 2027, 1, ""))); // preseason
        assertThat(games).extracting(SeasonGame::id).containsExactly("2");
    }
}
