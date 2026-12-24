package app.courtside;

import static com.github.tomakehurst.wiremock.client.WireMock.aResponse;
import static com.github.tomakehurst.wiremock.client.WireMock.any;
import static com.github.tomakehurst.wiremock.client.WireMock.equalTo;
import static com.github.tomakehurst.wiremock.client.WireMock.get;
import static com.github.tomakehurst.wiremock.client.WireMock.urlPathEqualTo;

import app.courtside.service.LeagueDay;
import com.github.tomakehurst.wiremock.WireMockServer;
import com.github.tomakehurst.wiremock.client.ResponseDefinitionBuilder;
import com.github.tomakehurst.wiremock.core.WireMockConfiguration;
import com.github.tomakehurst.wiremock.matching.UrlPathPattern;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.format.DateTimeFormatter;

/**
 * ESPN, played by WireMock with the responses recorded in {@code backend/tests/fixtures}: the same
 * answers the Python backend gives itself in fixture mode. The tests start one, and
 * {@code contract/compare.py} points both backends at another. Whatever isn't stubbed is a 404.
 */
public final class FakeEspn {

    public static final Path FIXTURES = Path.of("..", "backend", "tests", "fixtures");

    /** The live game again, as recorded before tip-off (its own id is the live one's). */
    public static final String GAME_BEFORE_TIP_OFF = "900000001";

    /** A day whose games haven't started. */
    public static final String DAY_BEFORE_TIP_OFF = "20270101";

    /** A game ESPN always fails on. */
    public static final String GAME_THAT_FAILS = "900000002";

    private static final String SITE = "/apis/site/v2/sports/basketball/nba";

    private final WireMockServer server;

    public FakeEspn(int port) {
        server = new WireMockServer(WireMockConfiguration.options().port(port).http2PlainDisabled(true));
    }

    public WireMockServer server() {
        return server;
    }

    public String siteBase() {
        return server.baseUrl() + SITE;
    }

    /** Start, or go back to the recorded answers after a test stubbed its own. */
    public FakeEspn start() {
        if (!server.isRunning()) {
            server.start();
        }
        server.resetAll();
        scoreboards();
        summaries();
        return this;
    }

    /** Make one site endpoint ("/scoreboard") answer in some other way. */
    public void answer(String path, ResponseDefinitionBuilder response) {
        server.stubFor(any(site(path)).atPriority(1).willReturn(response));
    }

    /** Today's slate has a live game; any other day shows finished games. */
    private void scoreboards() {
        String today = LeagueDay.today(Clock.systemUTC()).format(DateTimeFormatter.BASIC_ISO_DATE);
        server.stubFor(get(site("/scoreboard")).atPriority(5).willReturn(recorded("scoreboard_final")));
        scoreboard(today, "scoreboard_live");
        scoreboard(DAY_BEFORE_TIP_OFF, "scoreboard_pre");
    }

    private void scoreboard(String day, String fixture) {
        server.stubFor(get(site("/scoreboard"))
                .atPriority(4)
                .withQueryParam("dates", equalTo(day))
                .willReturn(recorded(fixture)));
    }

    private void summaries() {
        summary("401909326", "summary_final");
        summary("401910046", "summary_live");
        summary(GAME_BEFORE_TIP_OFF, "summary_pre");
        server.stubFor(get(site("/summary"))
                .withQueryParam("event", equalTo(GAME_THAT_FAILS))
                .willReturn(aResponse().withStatus(500)));
    }

    private void summary(String gameId, String fixture) {
        server.stubFor(get(site("/summary")).withQueryParam("event", equalTo(gameId)).willReturn(recorded(fixture)));
    }

    private static UrlPathPattern site(String path) {
        return urlPathEqualTo(SITE + path);
    }

    public static ResponseDefinitionBuilder recorded(String fixture) {
        try {
            return aResponse()
                    .withHeader("Content-Type", "application/json;charset=UTF-8")
                    .withBody(Files.readAllBytes(FIXTURES.resolve(fixture + ".json")));
        } catch (IOException e) {
            throw new IllegalArgumentException("No fixture " + fixture, e);
        }
    }

    /** {@code java @build/fake-espn.args 8790} (see build.gradle.kts). */
    public static void main(String[] args) {
        var espn = new FakeEspn(Integer.parseInt(args[0])).start();
        System.out.println("Recorded ESPN at " + espn.server().baseUrl());
    }
}
