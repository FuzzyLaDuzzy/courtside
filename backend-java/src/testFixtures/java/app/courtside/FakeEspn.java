package app.courtside;

import static com.github.tomakehurst.wiremock.client.WireMock.aResponse;
import static com.github.tomakehurst.wiremock.client.WireMock.any;
import static com.github.tomakehurst.wiremock.client.WireMock.equalTo;
import static com.github.tomakehurst.wiremock.client.WireMock.get;
import static com.github.tomakehurst.wiremock.client.WireMock.matching;
import static com.github.tomakehurst.wiremock.client.WireMock.okJson;
import static com.github.tomakehurst.wiremock.client.WireMock.urlPathEqualTo;
import static com.github.tomakehurst.wiremock.client.WireMock.urlPathMatching;

import app.courtside.model.LeagueDay;
import com.github.tomakehurst.wiremock.WireMockServer;
import com.github.tomakehurst.wiremock.client.MappingBuilder;
import com.github.tomakehurst.wiremock.client.ResponseDefinitionBuilder;
import com.github.tomakehurst.wiremock.core.WireMockConfiguration;
import com.github.tomakehurst.wiremock.matching.StringValuePattern;
import com.github.tomakehurst.wiremock.matching.UrlPathPattern;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * ESPN, played by WireMock with the responses recorded in {@code backend/tests/fixtures}: the same
 * answers the Python backend gives itself in fixture mode. The tests start one, and
 * {@code contract/compare.py} points both backends at another. Whatever isn't stubbed is a 404.
 */
public final class FakeEspn {

    public static final Path FIXTURES = Path.of("..", "backend", "tests", "fixtures");

    /** The live game again, as recorded before tip-off (its own id is the live one's). */
    public static final String GAME_BEFORE_TIP_OFF = "900000001";

    /** A day whose games haven't started. Long past, so it's never the browser tests' today or yesterday. */
    public static final String DAY_BEFORE_TIP_OFF = "20261001";

    /** A game ESPN always fails on. */
    public static final String GAME_THAT_FAILS = "900000002";

    private static final String SITE = "/apis/site/v2/sports/basketball/nba";
    private static final String LEADERS = "/apis/site/v3/sports/basketball/nba/leaders";
    private static final String WEB = "/apis";
    private static final String CORE = "/v2/sports/basketball/leagues/nba";
    private static final String ATHLETE = WEB + "/common/v3/sports/basketball/nba/athletes/3934672";
    private static final String PLAYER_STATS = WEB + "/common/v3/sports/basketball/nba/statistics/byathlete";

    private static final Map<String, List<JsonNode>> MONTHS = months();

    private static final String STANDINGS = WEB + "/v2/sports/basketball/nba/standings";
    private static final String TEAM_STATS = WEB + "/common/v3/sports/basketball/nba/statistics/byteam";

    private final WireMockServer server;
    private final Clock clock;

    /** @param clock decides which day has the live game */
    public FakeEspn(int port, Clock clock) {
        this.clock = clock;
        server = new WireMockServer(WireMockConfiguration.options().port(port).http2PlainDisabled(true));
    }

    public WireMockServer server() {
        return server;
    }

    public String siteBase() {
        return server.baseUrl() + SITE;
    }

    public String webBase() {
        return server.baseUrl() + WEB;
    }

    public String coreBase() {
        return server.baseUrl() + CORE;
    }

    /** Start, or go back to the recorded answers after a test stubbed its own. */
    public FakeEspn start() {
        if (!server.isRunning()) {
            server.start();
        }
        server.resetAll();
        scoreboards();
        summaries();
        teams();
        players();
        seasons();
        return this;
    }

    /** Make every address that ends like this ("/scoreboard") answer in some other way. */
    public void answer(String path, ResponseDefinitionBuilder response) {
        server.stubFor(any(urlPathMatching(".*" + path)).atPriority(1).willReturn(response));
    }

    public void answerPlayoffSchedule(String teamId, ResponseDefinitionBuilder response) {
        server.stubFor(playoffs(site("/teams/" + teamId + "/schedule")).atPriority(1).willReturn(response));
    }

    /** @param month YYYYMM, or a pattern of them */
    public void answerMonth(String month, ResponseDefinitionBuilder response) {
        month(matching(month), response, 1);
    }

    /** @param parameter which standings: those asked for with "season", or with "level" (the divisions) */
    public void answerStandings(String parameter, ResponseDefinitionBuilder response) {
        standings(parameter, matching(".*"), response, 1);
    }

    /** Today's slate has a live game; any other day shows finished games. */
    private void scoreboards() {
        String today = LeagueDay.today(clock).format(DateTimeFormatter.BASIC_ISO_DATE);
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

    /** The Knicks are the one recorded team. */
    private void teams() {
        server.stubFor(get(site("/teams")).willReturn(recorded("teams")));
        server.stubFor(get(site("/teams/18")).willReturn(recorded("team")));
        server.stubFor(get(site("/teams/18/roster")).willReturn(recorded("team_roster")));
        server.stubFor(get(site("/teams/18/schedule")).willReturn(recorded("team_schedule")));
        server.stubFor(playoffs(site("/teams/18/schedule")).atPriority(4).willReturn(okJson("{\"events\": []}")));
        server.stubFor(get(urlPathEqualTo(CORE + "/seasons/2026/types/2/teams/18/record"))
                .willReturn(recorded("team_record_2026")));
        server.stubFor(get(urlPathEqualTo(TEAM_STATS)).willReturn(recorded("team_stats")));
    }

    /** Every game of this season and the last, a month at a time, and the standings of three. */
    private void seasons() {
        month(matching("[0-9]{6}"), okJson("{\"events\": []}"), 4);
        MONTHS.forEach((month, events) -> month(equalTo(month), okJson("{\"events\": " + events + "}"), 3));
        server.stubFor(get(urlPathEqualTo(STANDINGS)).willReturn(recorded("standings")));
        standings("season", equalTo("2026"), recorded("standings_2026"), 4);
        standings("season", equalTo("2025"), recorded("standings_2025"), 4);
        standings("level", equalTo("3"), recorded("standings_divisions"), 4);
    }

    private void month(StringValuePattern month, ResponseDefinitionBuilder response, int priority) {
        server.stubFor(get(site("/scoreboard"))
                .atPriority(priority)
                .withQueryParam("dates", month)
                .willReturn(response));
    }

    private void standings(
            String parameter, StringValuePattern value, ResponseDefinitionBuilder response, int priority) {
        server.stubFor(get(urlPathEqualTo(STANDINGS))
                .atPriority(priority)
                .withQueryParam(parameter, value)
                .willReturn(response));
    }

    /** The recorded games by the month (YYYYMM) of their date in UTC. */
    private static Map<String, List<JsonNode>> months() {
        var json = JsonMapper.shared();
        return Stream.of("scoreboard_season", "scoreboard_season_2026")
                .flatMap(fixture -> json.readTree(FIXTURES.resolve(fixture + ".json").toFile()).path("events").valueStream())
                .collect(Collectors.groupingBy(event -> event.path("date").asString().substring(0, 7).replace("-", "")));
    }

    /** Jalen Brunson is the one recorded player; everyone's averages are for this season and 2026. */
    private void players() {
        server.stubFor(get(urlPathEqualTo(ATHLETE)).willReturn(recorded("athlete")));
        server.stubFor(get(urlPathEqualTo(ATHLETE + "/overview")).willReturn(recorded("athlete_overview")));
        server.stubFor(get(urlPathEqualTo(ATHLETE + "/gamelog")).willReturn(recorded("athlete_gamelog")));
        server.stubFor(get(urlPathEqualTo(ATHLETE + "/stats")).willReturn(recorded("athlete_stats")));
        server.stubFor(playoffs(urlPathEqualTo(ATHLETE + "/stats"))
                .atPriority(4)
                .willReturn(recorded("athlete_stats_playoffs")));
        server.stubFor(get(urlPathEqualTo(PLAYER_STATS)).willReturn(recorded("player_stats")));
        playerStats(matching(".*"), okJson("{\"athletes\": [], \"categories\": []}"), 4);
        playerStats(equalTo("2026"), recorded("player_stats_2026"), 3);
        server.stubFor(get(urlPathEqualTo(WEB + "/common/v3/search")).willReturn(recorded("search_players")));
        server.stubFor(get(urlPathEqualTo(LEADERS)).willReturn(recorded("leaders")));
    }

    private void playerStats(StringValuePattern season, ResponseDefinitionBuilder response, int priority) {
        server.stubFor(get(urlPathEqualTo(PLAYER_STATS))
                .atPriority(priority)
                .withQueryParam("season", season)
                .willReturn(response));
    }

    private static MappingBuilder playoffs(UrlPathPattern address) {
        return get(address).withQueryParam("seasontype", equalTo("3"));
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
        var espn = new FakeEspn(Integer.parseInt(args[0]), Clock.systemUTC()).start();
        FakeAi.answerOn(espn.server());
        System.out.println("Recorded ESPN at " + espn.server().baseUrl());
    }
}
