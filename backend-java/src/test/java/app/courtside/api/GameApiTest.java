package app.courtside.api;

import static com.github.tomakehurst.wiremock.client.WireMock.aResponse;
import static com.github.tomakehurst.wiremock.client.WireMock.anyUrl;
import static com.github.tomakehurst.wiremock.client.WireMock.containing;
import static com.github.tomakehurst.wiremock.client.WireMock.getRequestedFor;
import static org.assertj.core.api.Assertions.assertThat;

import app.courtside.FakeEspn;
import app.courtside.cache.ResponseCache;
import com.github.tomakehurst.wiremock.http.Fault;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureRestTestClient;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.client.RestTestClient;
import org.springframework.test.web.servlet.client.RestTestClient.ResponseSpec;

/** The whole server over HTTP, with WireMock as ESPN. */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
@AutoConfigureRestTestClient
class GameApiTest {

    private static final FakeEspn ESPN = new FakeEspn(0).start();

    @Autowired
    private RestTestClient client;

    @Autowired
    private ResponseCache cache;

    @DynamicPropertySource
    static void espn(DynamicPropertyRegistry registry) {
        registry.add("courtside.espn.site-base", ESPN::siteBase);
        registry.add("courtside.http-timeout", () -> "0.5");
    }

    @BeforeEach
    void startFresh() {
        ESPN.start();
        cache.clear();
    }

    private ResponseSpec get(String path) {
        return client.get().uri(path).exchange();
    }

    private void assertEspnWasAsked(int times) {
        ESPN.server().verify(times, getRequestedFor(anyUrl()));
    }

    @Test
    void theScoreboardIsCached() {
        get("/api/scoreboard?date=20261127")
                .expectStatus().isOk()
                .expectHeader().valueEquals("X-Cache", "MISS")
                .expectHeader().valueEquals("Cache-Control", "public, max-age=3600")
                .expectBody()
                .jsonPath("$.date").isEqualTo("20261127")
                .jsonPath("$.games.length()").isEqualTo(4)
                .jsonPath("$.games[0].home.homeAway").isEqualTo("home")
                .jsonPath("$.games[0].status.state").isEqualTo("post");
        get("/api/scoreboard?date=20261127").expectHeader().valueEquals("X-Cache", "HIT");
        assertEspnWasAsked(1);
    }

    @Test
    void espnIsAskedForGzipByName() {
        get("/api/calendar").expectStatus().isOk();
        ESPN.server().verify(getRequestedFor(anyUrl())
                .withHeader("Accept-Encoding", containing("gzip"))
                .withHeader("User-Agent", containing("Courtside")));
    }

    @Test
    void withoutADateItIsTodayAndLiveGamesExpireFast() {
        get("/api/scoreboard")
                .expectHeader().valueEquals("Cache-Control", "public, max-age=30")
                .expectBody().jsonPath("$.games[0].status.state").isEqualTo("in");
    }

    @Test
    void aGameHasItsBoxScoreShotsAndPlays() {
        get("/api/games/401909326")
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.game.status.state").isEqualTo("post")
                .jsonPath("$.teams.length()").isEqualTo(2)
                .jsonPath("$.teams[0].stats.pointsInPaint").isNumber()
                .jsonPath("$.teams[0].stats.points").hasJsonPath()
                .jsonPath("$.rating.final").isEqualTo(true)
                .jsonPath("$.rating.currentRun").isEmpty();
    }

    @Test
    void ratingsLeaveOutGamesThatFail() {
        // Only one of the day's four games has a recorded summary; the others are 404s.
        get("/api/ratings?date=20261127")
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.games.length()").isEqualTo(1)
                .jsonPath("$.games[0].gameId").isEqualTo("401909326");
    }

    @Test
    void theCalendarListsTheDaysWithGames() {
        get("/api/calendar").expectStatus().isOk().expectBody().jsonPath("$.dates.length()").value(Integer.class, days -> assertThat(days).isGreaterThan(100));
    }

    @Test
    void healthCountsTheCache() {
        get("/api/calendar");
        get("/api/health")
                .expectStatus().isOk()
                .expectBody()
                .json("{\"status\": \"ok\", \"provider\": \"espn\", \"fixtures\": false, \"cacheEntries\": 1}");
    }

    @Test
    void anUnknownGameIsNotFoundWithoutRetrying() {
        get("/api/games/1").expectStatus().isNotFound().expectBody().json("{\"detail\": \"Not found\"}");
        assertEspnWasAsked(1);
    }

    @ParameterizedTest
    @ValueSource(ints = {429, 502, 503, 504})
    void aBusyEspnIsAskedTwice(int status) {
        ESPN.answer("/scoreboard", aResponse().withStatus(status));
        get("/api/scoreboard?date=20261127")
                .expectStatus().isEqualTo(502)
                .expectBody().json("{\"detail\": \"The data provider is unavailable right now\"}");
        assertEspnWasAsked(2);
    }

    @Test
    void aSlowEspnIsAskedTwice() {
        ESPN.answer("/scoreboard", aResponse().withFixedDelay(1_500));
        get("/api/scoreboard?date=20261127").expectStatus().isEqualTo(502);
        assertEspnWasAsked(2);
    }

    @Test
    void aDroppedConnectionIsAnUnavailableEspn() {
        ESPN.answer("/scoreboard", aResponse().withFault(Fault.CONNECTION_RESET_BY_PEER));
        get("/api/scoreboard?date=20261127").expectStatus().isEqualTo(502);
    }

    @ParameterizedTest
    @CsvSource(quoteCharacter = '`', value = {"500, `{}`", "200, `<html>`", "200, ``"})
    void otherFailuresAreNotRetried(int status, String body) {
        ESPN.answer("/scoreboard", aResponse().withStatus(status).withBody(body));
        get("/api/scoreboard?date=20261127").expectStatus().isEqualTo(502);
        assertEspnWasAsked(1);
    }

    @ParameterizedTest
    @ValueSource(strings = {"2026", "202611277", "2026-1-1", ""})
    void aMalformedDateSaysWhatIsWrongLikeFastApi(String date) {
        get("/api/scoreboard?date=" + date)
                .expectStatus().isEqualTo(422)
                .expectBody().json("""
                        {"detail": [{"type": "string_pattern_mismatch", "loc": ["query", "date"],
                          "msg": "String should match pattern '^\\\\d{8}$'", "input": "%s",
                          "ctx": {"pattern": "^\\\\d{8}$"}}]}""".formatted(date));
        assertEspnWasAsked(0);
    }

    @Test
    void anImpossibleDateIsRejected() {
        get("/api/ratings?date=20260231")
                .expectStatus().isEqualTo(422)
                .expectBody().json("{\"detail\": \"date must be a real calendar day (YYYYMMDD)\"}");
    }

    @Test
    void aRepeatedParameterCountsOnceLastOneWins() {
        get("/api/scoreboard?date=bad&date=20261127").expectStatus().isOk();
    }

    @Test
    void gameIdsAreNumbers() {
        get("/api/games/abc")
                .expectStatus().isEqualTo(422)
                .expectBody().jsonPath("$.detail[0].loc[1]").isEqualTo("game_id");
    }

    @Test
    void unknownPathsAndMethodsAnswerInJsonToo() {
        get("/api/nope").expectStatus().isNotFound().expectBody().json("{\"detail\": \"Not Found\"}");
        client.post().uri("/api/health").exchange()
                .expectStatus().isEqualTo(405)
                .expectHeader().valueEquals("Allow", "GET")
                .expectBody().json("{\"detail\": \"Method Not Allowed\"}");
    }

    @Test
    void anotherSitesOriginGetsNoCorsHeaderButStillAnAnswer() {
        client.get().uri("/api/health").header("Origin", "http://localhost:5173").exchange()
                .expectStatus().isOk()
                .expectHeader().valueEquals("Access-Control-Allow-Origin", "http://localhost:5173");
        client.get().uri("/api/health").header("Origin", "https://example.org").exchange()
                .expectStatus().isOk()
                .expectHeader().doesNotExist("Access-Control-Allow-Origin");
    }
}
