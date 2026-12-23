package app.courtside.api;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;

/** Without a model, as the server is by default. */
class AiOffApiTest extends ApiTest {

    private static final String OFF = "{\"detail\": \"AI is not set up on this server\"}";

    @Test
    void theAppLearnsToHideIt() {
        get("/api/ai").expectStatus().isOk().expectBody()
                .jsonPath("$.enabled").isEqualTo(false)
                .jsonPath("$.provider").hasJsonPath().jsonPath("$.provider").isEmpty()
                .jsonPath("$.model").hasJsonPath().jsonPath("$.model").isEmpty();
    }

    @Test
    void storiesAndQuestionsAreUnavailable() {
        get("/api/games/401909326/story").expectStatus().isEqualTo(503).expectBody().json(OFF);
        assertEspnWasAsked(0);
        client.post().uri("/api/ask")
                .contentType(MediaType.APPLICATION_JSON)
                .body("{\"question\": \"Who leads the East?\"}")
                .exchange()
                .expectStatus().isEqualTo(503)
                .expectBody().json(OFF);
    }
}
