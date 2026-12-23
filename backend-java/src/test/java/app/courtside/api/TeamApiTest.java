package app.courtside.api;

import static com.github.tomakehurst.wiremock.client.WireMock.aResponse;
import static com.github.tomakehurst.wiremock.client.WireMock.okJson;
import static org.assertj.core.api.Assertions.assertThat;

import app.courtside.service.LeagueDay;
import java.time.Clock;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.boot.test.web.server.LocalServerPort;

class TeamApiTest extends ApiTest {

    @Test
    void thirtyTeams() {
        get("/api/teams")
                .expectStatus().isOk()
                .expectHeader().valueEquals("Cache-Control", "public, max-age=3600")
                .expectBody()
                .jsonPath("$.teams.length()").isEqualTo(30)
                .jsonPath("$.teams[0].displayName").isEqualTo("Atlanta Hawks");
    }

    @Test
    void aTeamHasItsRosterAndItsLastAndNextFiveGames() {
        get("/api/teams/18")
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.team.abbreviation").isEqualTo("NY")
                .jsonPath("$.record.overall").isEqualTo("12-7")
                .jsonPath("$.roster.length()").isEqualTo(6)
                .jsonPath("$.lastGames.length()").isEqualTo(5)
                .jsonPath("$.lastGames[0].away.team.abbreviation").isEqualTo("MIA") // the newest first
                .jsonPath("$.nextGames.length()").isEqualTo(5)
                .jsonPath("$.nextGames[0].status.state").isEqualTo("pre");
    }

    @Test
    void theScheduleSharesTheTeamPagesData() {
        get("/api/teams/18").expectHeader().valueEquals("X-Cache", "MISS");
        assertEspnWasAsked(4); // team, roster, and the schedule of the season and of the playoffs
        get("/api/teams/18/schedule")
                .expectHeader().valueEquals("X-Cache", "HIT")
                .expectBody().jsonPath("$.games.length()").isEqualTo(14);
        assertEspnWasAsked(4);
    }

    @Test
    void aFailingPlayoffScheduleOrRosterDoesNotHideTheTeam() {
        ESPN.answerPlayoffSchedule("18", aResponse().withStatus(500));
        ESPN.answer("/teams/18/roster", aResponse().withStatus(404));
        get("/api/teams/18")
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.lastGames.length()").isEqualTo(5)
                .jsonPath("$.roster.length()").isEqualTo(0);
    }

    @Test
    void theCalendarFeedLinksBackToTheAddressItWasAskedAt(@LocalServerPort int port) {
        String feed = client.get().uri("/api/teams/18/calendar.ics")
                .header("X-Forwarded-Proto", "https")
                .header("X-Forwarded-Host", "elsewhere.test") // anyone can send this one
                .exchange()
                .expectStatus().isOk()
                .expectHeader().contentType("text/calendar;charset=utf-8")
                .expectHeader().value("Cache-Control", value -> assertThat(value).startsWith("public, max-age="))
                .expectBody(String.class).returnResult().getResponseBody();
        assertThat(feed).containsOnlyOnce("X-WR-CALNAME:New York Knicks\r\n").doesNotContain("elsewhere.test");
        assertThat(feed.split("BEGIN:VEVENT")).hasSize(15);
        assertThat(feed).contains("URL:https://localhost:%d/game/401909326\r\n".formatted(port));
    }

    @Test
    void aPastSeasonHasItsRecordAndThePlayersWithTheMostMinutesFirst() {
        get("/api/teams/18/seasons/2026")
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.label").isEqualTo("2025-26")
                .jsonPath("$.record").isEqualTo("53-29")
                .jsonPath("$.team.abbreviation").isEqualTo("NY")
                .jsonPath("$.players[0].games").isNumber();
    }

    @Test
    void aTradedPlayerCountsOnlyTheirGamesWithTheTeam() {
        ESPN.answer("/statistics/byathlete", okJson("""
                {"categories": [{"name": "general", "names": ["gamesPlayed", "avgMinutes", "avgPoints", "avgSteals"]}],
                 "athletes": [
                   {"athlete": {"id": "1", "displayName": "Moved", "teamId": "17", "teams": [{"id": "18"}, {"id": "17"}]},
                    "categories": [{"name": "general", "values": [65, 37.2, 22.0, 1.5]}]},
                   {"athlete": {"id": "2", "displayName": "Stayed", "teamId": "18"},
                    "categories": [{"name": "general", "values": [50, 20.0, 9.0, 0.5]}]}]}"""));
        ESPN.answer("/athletes/1/stats", okJson("""
                {"teams": {"ny": {"id": "18"}, "bkn": {"id": "17"}},
                 "categories": [{"name": "averages", "names": ["gamesPlayed", "avgMinutes", "avgPoints"], "statistics": [
                   {"season": {"year": 2026, "displayName": "2025-26"}, "teamSlug": "ny", "stats": ["10", "30.0", "15.5"]},
                   {"season": {"year": 2026, "displayName": "2025-26"}, "teamSlug": "bkn", "stats": ["55", "38.5", "23.2"]}]}]}"""));
        get("/api/teams/18/seasons/2026")
                .expectBody()
                .jsonPath("$.players[0].name").isEqualTo("Stayed") // 50 x 20 minutes against 10 x 30
                .jsonPath("$.players[1].games").isEqualTo(10)
                .jsonPath("$.players[1].points").isEqualTo(15.5)
                .jsonPath("$.players[1].stl").isEqualTo(1.5) // not in the career row: the combined number stays
                .jsonPath("$.players[1].traded").isEqualTo(true)
                .jsonPath("$.players[1].left").isEqualTo(true);
    }

    @Test
    void thisSeasonsPlayersComeFromTheCurrentFeed() {
        int season = LeagueDay.season(Clock.systemUTC());
        get("/api/teams/18/seasons/" + season)
                .expectStatus().isOk()
                .expectHeader().valueEquals("Cache-Control", "public, max-age=3600")
                .expectBody()
                .jsonPath("$.players[?(@.name == 'Jalen Brunson')]").isNotEmpty()
                .jsonPath("$.record").isEmpty(); // not recorded
    }

    @ParameterizedTest
    @CsvSource({
        "/api/teams/99, 404",
        "/api/teams/99/schedule, 404",
        "/api/teams/99/calendar.ics, 404",
        "/api/teams/99/seasons/2026, 404",
        "/api/teams/18/seasons/2099, 404", // hasn't started
        "/api/teams/18/seasons/2016, 200", // no recording: nobody listed, not an error
        "/api/teams/knicks, 422",
    })
    void edges(String path, int status) {
        get(path).expectStatus().isEqualTo(status);
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
        "1990 | greater_than_equal | Input should be greater than or equal to 2002 | {\"ge\": 2002}",
        "2101 | less_than_equal | Input should be less than or equal to 2100 | {\"le\": 2100}",
    })
    void aSeasonOutsideTheRangeSaysSoLikeFastApi(String season, String type, String message, String context) {
        get("/api/teams/18/seasons/" + season)
                .expectStatus().isEqualTo(422)
                .expectBody().json("""
                        {"detail": [{"type": "%s", "loc": ["path", "season"], "msg": "%s", "input": "%s", "ctx": %s}]}"""
                        .formatted(type, message, season, context));
    }

    @Test
    void aSeasonThatIsNotANumberSaysSoLikeFastApi() {
        get("/api/teams/18/seasons/last")
                .expectStatus().isEqualTo(422)
                .expectBody().json("""
                        {"detail": [{"type": "int_parsing", "loc": ["path", "season"], "input": "last",
                          "msg": "Input should be a valid integer, unable to parse string as an integer"}]}""");
    }

    @Test
    void standings() {
        get("/api/standings")
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.conferences[0].shortName").isEqualTo("East")
                .jsonPath("$.conferences[1].entries[1].gamesBehind").isEqualTo(0.5);
    }

    @Test
    void emptyStandingsAreAFailureOfEspn() {
        ESPN.answer("/standings", okJson("{}"));
        get("/api/standings").expectStatus().isEqualTo(502);
    }
}
