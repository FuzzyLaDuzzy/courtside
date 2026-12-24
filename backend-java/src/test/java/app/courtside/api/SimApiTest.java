package app.courtside.api;

import static com.github.tomakehurst.wiremock.client.WireMock.aResponse;
import static com.github.tomakehurst.wiremock.client.WireMock.equalTo;
import static com.github.tomakehurst.wiremock.client.WireMock.getRequestedFor;
import static com.github.tomakehurst.wiremock.client.WireMock.okJson;
import static com.github.tomakehurst.wiremock.client.WireMock.urlPathMatching;
import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

class SimApiTest extends ApiTest {

    @Test
    void theSeasonHasEveryTeamAndGameStillToPlay() {
        get("/api/sim/season")
                .expectStatus().isOk()
                .expectHeader().valueEquals("Cache-Control", "public, max-age=3600")
                .expectBody()
                .jsonPath("$.season").isEqualTo("2026-27")
                .jsonPath("$.updated").isEqualTo("2026-11-28T17:00:00Z")
                .jsonPath("$.teams.length()").isEqualTo(30)
                .jsonPath("$.teams[?(@.division == null)]").isEmpty()
                .jsonPath("$.headToHead.length()").isEqualTo(30)
                .jsonPath("$.remaining.length()").value(Integer.class, games -> assertThat(games).isGreaterThan(900));
        get("/api/sim/season").expectHeader().valueEquals("X-Cache", "HIT");
        ESPN.server().verify(1, getRequestedFor(urlPathMatching(".*/scoreboard"))
                .withQueryParam("dates", equalTo("202612"))
                .withQueryParam("limit", equalTo("1000")));
    }

    /** They only sharpen the ratings and the tiebreakers. */
    @Test
    void theSeasonDoesWithoutLastSeasonAndDivisions() {
        ESPN.answerStandings("season", aResponse().withStatus(500));
        ESPN.answerStandings("level", aResponse().withStatus(500));
        get("/api/sim/season")
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.teams.length()").isEqualTo(30)
                .jsonPath("$.teams[0].division").isEmpty();
    }

    @Test
    void aMonthThatFailsFailsTheSeason() {
        ESPN.answerMonth("202612", aResponse().withStatus(500));
        get("/api/sim/season").expectStatus().isEqualTo(502);
    }

    /** Which happens when ESPN moves a game between two of our requests. */
    @Test
    void ofAGameInTwoMonthsTheLaterOneCounts() {
        String game = """
                {"events": [{"id": "1", "season": {"type": 2}, "status": {"type": {"state": "%s"}},
                  "competitions": [{"competitors": [
                    {"homeAway": "home", "score": "100", "team": {"id": "18"}},
                    {"homeAway": "away", "score": "90", "team": {"id": "14"}}]}]}]}""";
        ESPN.answerMonth("[0-9]{6}", okJson(game.formatted("pre")));
        ESPN.answerMonth("202704", okJson(game.formatted("post")));
        get("/api/sim/season").expectBody()
                .jsonPath("$.remaining").isEmpty()
                .jsonPath("$.teams[?(@.wins == 1)].team.id").isEqualTo("18");
    }

    @Test
    void aSeasonWithoutGamesIsAFailureOfEspn() {
        ESPN.answerMonth("[0-9]{6}", okJson("{}"));
        get("/api/sim/season").expectStatus().isEqualTo(502);
        get("/api/sim/backtest").expectStatus().isNotFound();
    }

    @Test
    void lastSeasonIsReplayedOnceAWeek() {
        get("/api/sim/backtest")
                .expectStatus().isOk()
                .expectHeader().valueEquals("Cache-Control", "public, max-age=3600")
                .expectBody()
                .jsonPath("$.season").isEqualTo("2025-26")
                .jsonPath("$.games.games").isEqualTo(1230)
                .jsonPath("$.checkpoints.length()").isEqualTo(4)
                .jsonPath("$.checkpoints[0].date").isEqualTo("2025-12-01")
                .jsonPath("$.outcome.champion").isEqualTo("18")
                .jsonPath("$.outcome.playoffs.length()").isEqualTo(16);
    }

    @Test
    void aMatchupHasBothTeamsAndTheirRotations() {
        get("/api/sim/matchup?away=14&home=18")
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.away.team.abbreviation").isEqualTo("MIA")
                .jsonPath("$.away.players.length()").value(Integer.class, players -> assertThat(players).isPositive())
                .jsonPath("$.home.record").isEqualTo("12-7")
                .jsonPath("$.home.players[0].name").isEqualTo("Jalen Brunson")
                .jsonPath("$.home.players[?(@.injury)]").isNotEmpty()
                .jsonPath("$.homeCourt").isEqualTo(2.5);
    }

    @ParameterizedTest
    @CsvSource({"away=99&home=18, 404", "away=18&home=18, 422", "away=18x&home=14, 422", "away=18, 422"})
    void matchupsNeedTwoTeams(String query, int status) {
        get("/api/sim/matchup?" + query).expectStatus().isEqualTo(status);
    }

    @Test
    void theSameTeamTwiceSaysSoLikeFastApi() {
        get("/api/sim/matchup?away=18&home=18").expectBody().json("{\"detail\": \"Pick two different teams\"}");
    }

    /** Spring stops at the first missing parameter by itself. */
    @ParameterizedTest
    @ValueSource(strings = {"", "?home=knicks"})
    void everyProblemIsListedAtOnce(String query) {
        get("/api/sim/matchup" + query)
                .expectStatus().isEqualTo(422)
                .expectBody()
                .jsonPath("$.detail.length()").isEqualTo(2)
                .jsonPath("$.detail[0].type").isEqualTo("missing")
                .jsonPath("$.detail[0].loc[1]").isEqualTo("away")
                .jsonPath("$.detail[0].input").isEmpty()
                .jsonPath("$.detail[1].loc[1]").isEqualTo("home");
    }
}
