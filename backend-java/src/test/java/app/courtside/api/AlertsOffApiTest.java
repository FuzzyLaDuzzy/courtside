package app.courtside.api;

import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;

/** Without a Firebase project, as the server is by default. */
class AlertsOffApiTest extends ApiTest {

    @Test
    void theAppLearnsToHideTheBell() {
        get("/api/alerts").expectStatus().isOk().expectBody()
                .jsonPath("$.enabled").isEqualTo(false)
                .jsonPath("$.web").hasJsonPath().jsonPath("$.web").isEmpty();
    }

    @Test
    void aBellIsUnavailable() {
        client.post().uri("/api/alerts")
                .contentType(MediaType.APPLICATION_JSON)
                .body("{\"device\": \"fid-0123456789\", \"topic\": \"team-13\", \"on\": true}")
                .exchange()
                .expectStatus().isEqualTo(503)
                .expectBody().json("{\"detail\": \"Alerts are not set up on this server\"}");
    }
}
