package app.courtside.api;

import static com.github.tomakehurst.wiremock.client.WireMock.any;
import static com.github.tomakehurst.wiremock.client.WireMock.get;
import static com.github.tomakehurst.wiremock.client.WireMock.okJson;
import static com.github.tomakehurst.wiremock.client.WireMock.postRequestedFor;
import static com.github.tomakehurst.wiremock.client.WireMock.serverError;
import static com.github.tomakehurst.wiremock.client.WireMock.urlEqualTo;
import static com.github.tomakehurst.wiremock.client.WireMock.urlPathMatching;
import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import app.courtside.FakeEspn;
import app.courtside.FakeFirebase;
import com.github.tomakehurst.wiremock.stubbing.Scenario;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureRestTestClient;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.convention.TestBean;
import org.springframework.test.json.JsonCompareMode;
import org.springframework.test.web.servlet.client.RestTestClient;
import org.springframework.test.web.servlet.client.RestTestClient.ResponseSpec;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

/**
 * The server with a Firebase project. It watches the games all the time, so it has an ESPN of its own: one where
 * a single game is played from tip-off to the end.
 */
@SpringBootTest(
        webEnvironment = WebEnvironment.RANDOM_PORT,
        properties = {
            "courtside.ttl.live=20ms",
            "courtside.ttl.upcoming=20ms",
            "courtside.client-ip-header=CF-Connecting-IP",
        })
@AutoConfigureRestTestClient
@ExtendWith(OutputCaptureExtension.class)
class AlertsApiTest {

    private static final Clock CLOCK = Clock.fixed(Instant.parse("2026-11-28T22:00:00Z"), ZoneOffset.UTC);
    private static final FakeEspn ESPN = new FakeEspn(0, CLOCK);
    private static final String WEB = """
            {"apiKey": "public", "projectId": "hoops", "messagingSenderId": "1", "appId": "1:1:web:1",
             "vapidKey": "BPublic"}""";

    /** Each test is another device and another visitor. */
    private static int devices;

    private String device;

    @TestBean
    private Clock clock;

    @Autowired
    private RestTestClient client;

    static Clock clock() {
        return CLOCK;
    }

    @DynamicPropertySource
    static void settings(DynamicPropertyRegistry registry) {
        ESPN.start();
        FakeFirebase.answerOn(ESPN.server());
        playAGame();
        registry.add("courtside.espn.site-base", ESPN::siteBase);
        registry.add("courtside.firebase.base-url", ESPN.server()::baseUrl);
        registry.add("courtside.firebase.key", () -> FakeFirebase.serviceAccount(ESPN.server()));
        registry.add("courtside.firebase.web", () -> WEB);
    }

    @BeforeEach
    void anotherDevice() {
        device = "fid-012345678-" + ++devices;
    }

    // ---------------------------------------------------------- a game, played

    private record Moment(String status, String state, int period, String clock, int away, int home) {}

    private static final List<Moment> GAME = List.of(
            new Moment("SCHEDULED", "pre", 0, "0.0", 0, 0),
            new Moment("IN_PROGRESS", "in", 1, "12:00", 0, 0),
            new Moment("HALFTIME", "in", 2, "0.0", 54, 60),
            new Moment("IN_PROGRESS", "in", 4, "2:41", 104, 102),
            new Moment("END_PERIOD", "in", 4, "0.0", 110, 110),
            new Moment("IN_PROGRESS", "in", 5, "1:07", 112, 116),
            new Moment("FINAL", "post", 5, "0.0", 114, 118));

    /** Every time the scoreboard is read, the recorded game (ORL @ WSH) has moved on. */
    private static void playAGame() {
        for (int i = 0; i < GAME.size(); i++) {
            boolean last = i == GAME.size() - 1;
            ESPN.server().stubFor(get(urlPathMatching(".*/scoreboard"))
                    .atPriority(1)
                    .inScenario("the game")
                    .whenScenarioStateIs(i == 0 ? Scenario.STARTED : "moment " + i)
                    .willSetStateTo("moment " + (last ? i : i + 1))
                    .willReturn(okJson(scoreboard(GAME.get(i)).toString())));
        }
    }

    private static JsonNode scoreboard(Moment moment) {
        var json = JsonMapper.shared();
        JsonNode board = json.readTree(FakeEspn.FIXTURES.resolve("scoreboard_pre.json").toFile());
        ArrayNode events = (ArrayNode) board.path("events");
        while (events.size() > 1) {
            events.remove(1);
        }
        ObjectNode match = (ObjectNode) events.path(0).path("competitions").path(0);
        ObjectNode status = json.createObjectNode().put("period", moment.period()).put("displayClock", moment.clock());
        status.putObject("type")
                .put("name", "STATUS_" + moment.status())
                .put("state", moment.state())
                .put("completed", moment.state().equals("post"));
        match.set("status", status);
        ((ObjectNode) events.path(0)).set("status", status);
        match.path("competitors").forEach(side -> ((ObjectNode) side).put("score", String.valueOf(
                side.path("homeAway").asString().equals("home") ? moment.home() : moment.away())));
        return board;
    }

    /** ESPN's own JSON in, Firebase's messages out: the watcher starts with the server. */
    @Test
    void everyoneWhoFollowsAGameHearsAboutIt() {
        await().until(() -> messages().size() >= 4);
        assertThat(messages()).extracting(message -> message.at("/notification/title").asString() + " | "
                        + message.at("/notification/body").asString())
                .containsExactly(
                        "ORL @ WSH | Tip-off",
                        "ORL 54–60 WSH | Halftime",
                        "ORL 104–102 WSH | 2:41 left in the 4th",
                        "ORL 114–118 WSH | Final, OT");
        assertThat(messages()).extracting(message -> message.path("condition").asString())
                .containsOnly("'team-19' in topics || 'team-27' in topics || 'game-401910046' in topics");
    }

    private static List<JsonNode> messages() {
        return ESPN.server().findAll(postRequestedFor(urlEqualTo(FakeFirebase.MESSAGES))).stream()
                .map(request -> JsonMapper.shared().readTree(request.getBodyAsString()).path("message"))
                .toList();
    }

    // ------------------------------------------------------------------- bells

    private ResponseSpec change(String body) {
        return client.post().uri("/api/alerts")
                .header("CF-Connecting-IP", device)
                .contentType(MediaType.APPLICATION_JSON)
                .body(body)
                .exchange();
    }

    private String bell(String topic, boolean on) {
        return "{\"device\": \"%s\", \"topic\": \"%s\", \"on\": %s}".formatted(device, topic, on);
    }

    /** What Firebase was asked about this test's device: "POST ...". */
    private List<String> asked() {
        return ESPN.server().getAllServeEvents().stream()
                .map(event -> event.getRequest())
                .filter(request -> request.getUrl().startsWith(FakeFirebase.DEVICES + device + "/"))
                .map(request -> request.getMethod() + " " + request.getUrl().substring(request.getUrl().lastIndexOf('/')))
                .toList()
                .reversed(); // the newest is first
    }

    @Test
    void theAppLearnsWhatABrowserNeedsAndNothingElse() {
        client.get().uri("/api/alerts").exchange()
                .expectStatus().isOk()
                .expectBody()
                .json("{\"enabled\": true, \"web\": " + WEB + "}", JsonCompareMode.STRICT);
    }

    @Test
    void aBellJoinsAndLeaves() {
        change(bell("game-401", true)).expectStatus().isEqualTo(HttpStatus.NO_CONTENT).expectBody().isEmpty();
        change(bell("game-401", false)).expectStatus().isEqualTo(HttpStatus.NO_CONTENT).expectBody().isEmpty();
        assertThat(asked()).containsExactly(
                "POST /topicSubscriptions?topicName=game-401", "DELETE /game-401?allowMissing=true");
    }

    static Stream<String> notBells() {
        Stream<String> notDevices = Stream.of("a/../../b-123456", "a b c d e f g", "too-short", "é".repeat(12), "x".repeat(4_097))
                .map(id -> "{\"device\": \"%s\", \"topic\": \"team-13\", \"on\": true}".formatted(id));
        Stream<String> notTopics = Stream.of("team-", "team-x", "news", "game-1234567890123", "team-13' in topics")
                .map(topic -> "{\"device\": \"DEVICE\", \"topic\": \"%s\", \"on\": true}".formatted(topic));
        Stream<String> notOnOrOff = Stream.of(
                "{\"device\": \"DEVICE\", \"topic\": \"team-13\", \"on\": null}",
                "{\"device\": \"DEVICE\", \"topic\": \"team-13\"}",
                "{}");
        return Stream.of(notDevices, notTopics, notOnOrOff).flatMap(bodies -> bodies);
    }

    @ParameterizedTest
    @MethodSource("notBells")
    void anythingElseIsRefusedBeforeFirebaseIsAsked(String body) {
        change(body.replace("DEVICE", device)).expectStatus().isEqualTo(422);
        assertThat(asked()).isEmpty();
    }

    @ParameterizedTest
    @ValueSource(strings = {"\"maybe\"", "[]"})
    void onHasToBeTrueOrFalse(String on) {
        change("{\"device\": \"%s\", \"topic\": \"team-13\", \"on\": %s}".formatted(device, on))
                .expectStatus().isEqualTo(422)
                .expectBody()
                .jsonPath("$.detail[0].loc").isEqualTo(List.of("body", "on"))
                .jsonPath("$.detail[0].type").isEqualTo("bool_type")
                .jsonPath("$.detail[0].msg").isEqualTo("Input should be a valid boolean");
    }

    @Test
    void firebaseFailingIsA502AndTheLogDoesNotSayWhoAsked(CapturedOutput log) {
        ESPN.server().stubFor(any(urlPathMatching(FakeFirebase.DEVICES + device + "/.*"))
                .atPriority(1)
                .willReturn(serverError()));
        change(bell("team-13", true))
                .expectStatus().isEqualTo(502)
                .expectBody().json("{\"detail\": \"Alerts are unavailable right now\"}");
        assertThat(log).contains("a bell was not changed (Firebase answered 500)").doesNotContain(device);
    }

    @Test
    void oneVisitorCannotFloodFirebase() {
        for (int i = 0; i < 60; i++) {
            change(bell("team-13", i % 2 == 0)).expectStatus().isEqualTo(HttpStatus.NO_CONTENT);
        }
        change(bell("team-13", true))
                .expectStatus().isEqualTo(429)
                .expectHeader().value("Retry-After", wait -> assertThat(Integer.parseInt(wait)).isBetween(1, 60))
                .expectBody().jsonPath("$.detail").value(String.class, detail ->
                        assertThat(detail).matches("Too many changes; try again in \\d+s"));
        assertThat(asked()).hasSize(60);
    }
}
