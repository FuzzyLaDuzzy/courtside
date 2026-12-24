package app.courtside.api;

import static com.github.tomakehurst.wiremock.client.WireMock.aResponse;
import static com.github.tomakehurst.wiremock.client.WireMock.anyUrl;
import static com.github.tomakehurst.wiremock.client.WireMock.equalTo;
import static com.github.tomakehurst.wiremock.client.WireMock.getRequestedFor;
import static com.github.tomakehurst.wiremock.client.WireMock.okJson;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class PlayerApiTest extends ApiTest {

    private static final String BRUNSON = "3934672";

    @Test
    void aPlayerHasTheirBioAveragesAndGames() {
        get("/api/players/" + BRUNSON)
                .expectStatus().isOk()
                .expectHeader().valueEquals("Cache-Control", "public, max-age=1800") // the shorter of its two parts
                .expectBody()
                .jsonPath("$.profile.name").isEqualTo("Jalen Brunson")
                .jsonPath("$.averages.points").isEqualTo(26.2)
                .jsonPath("$.averages.fgPct").isEqualTo(42.7)
                .jsonPath("$.games.length()").isEqualTo(19)
                .jsonPath("$.games[0].opponentScore").isEqualTo(108);
        get("/api/players/" + BRUNSON).expectHeader().valueEquals("X-Cache", "HIT");
    }

    @Test
    void aPlayerWhoHasNotPlayedStillHasABio() {
        ESPN.answer("/overview", aResponse().withStatus(404));
        ESPN.answer("/gamelog", aResponse().withStatus(404));
        get("/api/players/" + BRUNSON)
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.profile.name").isEqualTo("Jalen Brunson")
                .jsonPath("$.averages").isEmpty()
                .jsonPath("$.games.length()").isEqualTo(0);
    }

    @Test
    void anUnknownPlayerIsNotFoundButHasAnEmptyCareer() {
        get("/api/players/1").expectStatus().isNotFound();
        get("/api/players/1/seasons")
                .expectStatus().isOk()
                .expectBody().json("""
                        {"regular": {"seasons": [], "career": null}, "playoffs": {"seasons": [], "career": null}}""");
    }

    @Test
    void aCareerHasSeasonsAndPlayoffs() {
        get("/api/players/" + BRUNSON + "/seasons")
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.regular.seasons[0].label").isEqualTo("2026-27")
                .jsonPath("$.regular.career.games").isEqualTo(580)
                .jsonPath("$.playoffs.seasons.length()").isNumber();
    }

    @Test
    void leaders() {
        get("/api/leaders")
                .expectStatus().isOk()
                .expectBody().jsonPath("$.categories[0].leaders[0].displayValue").isEqualTo("36.3");
        ESPN.answer("/leaders", okJson("{}"));
        get("/api/leaders").expectHeader().valueEquals("X-Cache", "HIT");
    }

    @Test
    void searchesIgnoreCaseAndExtraSpaces() {
        get("/api/search?q={q}", "  LE  bron ")
                .expectStatus().isOk()
                .expectBody()
                .jsonPath("$.query").isEqualTo("le bron")
                .jsonPath("$.players[0].name").isEqualTo("LeBron James");
        get("/api/search?q={q}", "le\u00a0bron").expectHeader().valueEquals("X-Cache", "HIT");
        assertEspnWasAsked(1);
        ESPN.server().verify(getRequestedFor(anyUrl())
                .withQueryParam("query", equalTo("le bron"))
                .withQueryParam("limit", equalTo("12"))
                .withQueryParam("type", equalTo("player")));
    }

    @Test
    void aSearchCannotAddParametersToEspnsAddress() {
        get("/api/search?q={q}", "a&limit=999+{x}").expectStatus().isOk();
        ESPN.server().verify(getRequestedFor(anyUrl())
                .withQueryParam("query", equalTo("a&limit=999+{x}"))
                .withQueryParam("limit", equalTo("12")));
    }

    @Test
    void theLengthOfASearchCountsCharactersNotUtf16Units() {
        get("/api/search?q={q}", "🏀")
                .expectStatus().isEqualTo(422)
                .expectBody().json("""
                        {"detail": [{"type": "string_too_short", "loc": ["query", "q"], "input": "🏀",
                          "msg": "String should have at least 2 characters", "ctx": {"min_length": 2}}]}""");
        get("/api/search?q={q}", "🏀".repeat(50)).expectStatus().isOk();
        get("/api/search?q={q}", "x".repeat(51))
                .expectStatus().isEqualTo(422)
                .expectBody()
                .jsonPath("$.detail[0].type").isEqualTo("string_too_long")
                .jsonPath("$.detail[0].msg").isEqualTo("String should have at most 50 characters")
                .jsonPath("$.detail[0].ctx.max_length").isEqualTo(50);
    }

    @ParameterizedTest
    @ValueSource(strings = {"  ", " a ", "\u00a0\u00a0"})
    void spacesDoNotCount(String query) {
        get("/api/search?q={q}", query)
                .expectStatus().isEqualTo(422)
                .expectBody().json("{\"detail\": \"q must have at least 2 non-space characters\"}");
        assertEspnWasAsked(0);
    }

    @Test
    void aMissingQuerySaysSoLikeFastApi() {
        get("/api/search")
                .expectStatus().isEqualTo(422)
                .expectBody().json("""
                        {"detail": [{"type": "missing", "loc": ["query", "q"], "msg": "Field required", "input": null}]}""");
    }
}
