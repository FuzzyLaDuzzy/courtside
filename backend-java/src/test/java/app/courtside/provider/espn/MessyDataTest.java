package app.courtside.provider.espn;

import static org.assertj.core.api.Assertions.assertThat;

import app.courtside.model.GameState;
import app.courtside.model.GameSummary;
import java.time.LocalDate;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** What the recordings don't have: ESPN leaving things out, or sending something else instead. */
class MessyDataTest {

    private static final LocalDate DAY = LocalDate.of(2026, 11, 27);

    private static JsonNode json(String value) {
        return JsonMapper.shared().readTree(value);
    }

    private static List<GameSummary> games(String event) {
        return GameMapper.scoreboard(json("{\"events\": [" + event + "]}"), DAY).games();
    }

    private static String event(String status, String home, String away) {
        return """
                {"id": "1", "date": "2026-11-28T00:00Z", "status": %s,
                 "competitions": [{"competitors": [%s, %s]}]}"""
                .formatted(status, home, away);
    }

    @ParameterizedTest
    @ValueSource(strings = {"{}", "[]", "null", "\"oops\"", "{\"events\": null}", "{\"events\": [null, 3, {}, {\"id\": \"1\"}]}"})
    void anUnusableScoreboardIsAnEmptyDay(String raw) {
        assertThat(GameMapper.scoreboard(json(raw), DAY).games()).isEmpty();
        assertThat(GameMapper.calendar(json(raw)).dates()).isEmpty();
        assertThat(SummaryMapper.game(json(raw))).isNull();
    }

    @Test
    void aTeamWithoutAnIdDropsTheGame() {
        assertThat(games(event("{}", "{\"homeAway\": \"home\", \"team\": {}}", "{\"homeAway\": \"away\", \"team\": {\"id\": \"2\"}}")))
                .isEmpty();
    }

    @Test
    void teamsWithoutASideAreHomeThenAway() {
        var game = games(event("{}", "{\"team\": {\"id\": \"1\"}}", "{\"team\": {\"id\": \"2\"}}")).getFirst();
        assertThat(game.home().team().id()).isEqualTo("1");
        assertThat(game.away().team().id()).isEqualTo("2");
        assertThat(game.home().team().displayName()).isEqualTo("TBD");
        assertThat(game.status().state()).isEqualTo(GameState.PRE);
        assertThat(game.home().score()).isNull();
    }

    @Test
    void aFinalWithoutAPeriodCountsItsLineScore() {
        String home = "{\"team\": {\"id\": \"1\"}, \"score\": {\"value\": 110}, \"linescores\": [{\"displayValue\": \"30\"}, {\"value\": 20}, {}, {\"value\": 25}, {\"value\": 9}]}";
        var game = games(event("{\"type\": {\"state\": \"post\", \"completed\": true}}", home, "{\"team\": {\"id\": \"2\"}}"))
                .getFirst();
        assertThat(game.status().period()).isEqualTo(5);
        assertThat(game.home().score()).isEqualTo(110);
        assertThat(game.home().linescores()).containsExactly(30, 20, 0, 25, 9);
    }

    @Test
    void postponedAndCanceledGamesAreRecognisedByName() {
        String home = "{\"team\": {\"id\": \"1\"}}";
        String away = "{\"team\": {\"id\": \"2\"}}";
        assertThat(games(event("{\"type\": {\"name\": \"STATUS_POSTPONED\", \"state\": \"post\"}}", home, away)).getFirst().status().state())
                .isEqualTo(GameState.POSTPONED);
        assertThat(games(event("{\"type\": {\"name\": \"STATUS_CANCELED\", \"state\": \"post\"}}", home, away)).getFirst().status().state())
                .isEqualTo(GameState.CANCELED);
    }

    @Test
    void onlyEspnImagesAreResized() {
        assertThat(Images.logo("https://a.espncdn.com/i/teamlogos/nba/500/ny.png"))
                .isEqualTo("https://a.espncdn.com/combiner/i?img=/i/teamlogos/nba/500/ny.png&w=128&h=128");
        assertThat(Images.logo("https://example.org/ny.png")).isEqualTo("https://example.org/ny.png");
        assertThat(Images.logo(null)).isNull();
    }
}
