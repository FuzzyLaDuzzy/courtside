package app.courtside.alerts;

import static app.courtside.alerts.Games.playing;
import static com.github.tomakehurst.wiremock.client.WireMock.aResponse;
import static com.github.tomakehurst.wiremock.client.WireMock.deleteRequestedFor;
import static com.github.tomakehurst.wiremock.client.WireMock.equalTo;
import static com.github.tomakehurst.wiremock.client.WireMock.equalToJson;
import static com.github.tomakehurst.wiremock.client.WireMock.jsonResponse;
import static com.github.tomakehurst.wiremock.client.WireMock.post;
import static com.github.tomakehurst.wiremock.client.WireMock.postRequestedFor;
import static com.github.tomakehurst.wiremock.client.WireMock.urlEqualTo;
import static com.github.tomakehurst.wiremock.core.WireMockConfiguration.options;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatExceptionOfType;
import static org.assertj.core.api.Assertions.assertThatIllegalStateException;

import app.courtside.FakeFirebase;
import com.github.tomakehurst.wiremock.WireMockServer;
import com.github.tomakehurst.wiremock.client.ResponseDefinitionBuilder;
import com.github.tomakehurst.wiremock.http.Fault;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.security.Signature;
import java.time.Duration;
import java.time.Instant;
import java.time.InstantSource;
import java.util.Base64;
import java.util.stream.IntStream;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

class FirebaseTest {

    private static final WireMockServer GOOGLE =
            new WireMockServer(options().dynamicPort().http2PlainDisabled(true));

    private Instant now = Instant.parse("2026-12-25T17:00:00Z");

    private Firebase firebase;

    @BeforeAll
    static void start() {
        GOOGLE.start();
    }

    @AfterAll
    static void stop() {
        GOOGLE.stop();
    }

    @BeforeEach
    void startFresh() {
        GOOGLE.resetAll();
        FakeFirebase.answerOn(GOOGLE);
        firebase = firebase(FakeFirebase.serviceAccount(GOOGLE));
    }

    private Firebase firebase(String key) {
        InstantSource clock = () -> now;
        return Firebase.create(key, GOOGLE.baseUrl(), Duration.ofSeconds(5), RestClient.builder(), clock);
    }

    private static void answer(String url, ResponseDefinitionBuilder response) {
        GOOGLE.stubFor(post(urlEqualTo(url)).atPriority(1).willReturn(response));
    }

    private static void assertSignedIn(int times) {
        GOOGLE.verify(times, postRequestedFor(urlEqualTo("/token")));
    }

    // ---------------------------------------------------------------- messages

    @Test
    void anAlertGoesToWhoeverFollowsEitherTeamOrTheGame() {
        firebase.send(playing(4, "2:41", 104, 102), new Alert(Alert.Kind.CLOSE, "LAL 104–102 BOS", "2:41 left in the 4th"));
        GOOGLE.verify(1, postRequestedFor(urlEqualTo(FakeFirebase.MESSAGES))
                .withHeader("Authorization", equalTo("Bearer ya29.token"))
                .withRequestBody(equalToJson("""
                        {"message": {
                          "condition": "'team-13' in topics || 'team-2' in topics || 'game-401' in topics",
                          "notification": {"title": "LAL 104–102 BOS", "body": "2:41 left in the 4th"},
                          "data": {"game": "401"},
                          "android": {"ttl": "300s", "priority": "high",
                                      "notification": {"tag": "game-401", "channel_id": "games"}},
                          "webpush": {"headers": {"TTL": "300", "Urgency": "high"},
                                      "notification": {"tag": "game-401"}}}}""")));
    }

    // ------------------------------------------------------------------ topics

    @Test
    void aDeviceJoinsAndLeavesATopic() {
        firebase.setTopic("abc:DEF", "team-13", true);
        firebase.setTopic("abc:DEF", "team-13", false);
        String topics = FakeFirebase.DEVICES + "abc%3ADEF/topicSubscriptions";
        GOOGLE.verify(1, postRequestedFor(urlEqualTo(topics + "?topicName=team-13")).withRequestBody(equalToJson("{}")));
        GOOGLE.verify(1, deleteRequestedFor(urlEqualTo(topics + "/team-13?allowMissing=true")));
    }

    @Test
    void joiningTwiceIsFine() {
        answer(FakeFirebase.DEVICES + "abc/topicSubscriptions?topicName=team-13",
                jsonResponse("{\"error\": {\"status\": \"ALREADY_EXISTS\"}}", 409));
        firebase.setTopic("abc", "team-13", true);
    }

    @Test
    void aDeviceIdCannotChangeTheAddress() {
        firebase.setTopic("../../other?x=1#", "team-13", true);
        GOOGLE.verify(1, postRequestedFor(urlEqualTo(
                FakeFirebase.DEVICES + "..%2F..%2Fother%3Fx%3D1%23/topicSubscriptions?topicName=team-13")));
    }

    // ---------------------------------------------------------------- failures

    @Test
    void failuresSayWhatHappenedAndNotWhoAsked() {
        String topics = FakeFirebase.DEVICES + "device-id-1234/topicSubscriptions?topicName=team-13";
        answer(topics, jsonResponse("{\"error\": {\"status\": \"PERMISSION_DENIED\"}}", 403));
        assertFails("Firebase answered 403 PERMISSION_DENIED");
        answer(topics, aResponse().withStatus(502).withBody("<html>"));
        assertFails("Firebase answered 502");
        answer(topics, aResponse().withFault(Fault.CONNECTION_RESET_BY_PEER));
        assertFails("Firebase could not be reached (SocketException)");
    }

    private void assertFails(String message) {
        assertThatExceptionOfType(AlertsException.class)
                .isThrownBy(() -> firebase.setTopic("device-id-1234", "team-13", true))
                .withMessage(message)
                .withNoCause(); // its message would have the address, and that has the device in it
    }

    // ----------------------------------------------------------------- sign-in

    @Test
    void signsInWithANoteOnlyTheKeyCanWrite() throws Exception {
        firebase.setTopic("abc", "team-13", true);
        String form = GOOGLE.findAll(postRequestedFor(urlEqualTo("/token"))
                .withHeader("Content-Type", equalTo("application/x-www-form-urlencoded"))).getFirst().getBodyAsString();
        String expected = "grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=";
        String sent = URLDecoder.decode(form, StandardCharsets.UTF_8);
        assertThat(sent).startsWith(expected);
        String note = sent.substring(expected.length());
        assertThat(note).doesNotContain("="); // Google refuses padding

        String[] parts = note.split("\\.");
        assertThat(json(parts[0])).isEqualTo(JsonMapper.shared().readTree("""
                {"alg": "RS256", "typ": "JWT", "kid": "key-1"}"""));
        assertThat(json(parts[1])).isEqualTo(JsonMapper.shared().readTree("""
                {"iss": "server@hoops.example", "scope": "https://www.googleapis.com/auth/firebase.messaging",
                 "aud": "%s/token", "iat": %d, "exp": %d}"""
                .formatted(GOOGLE.baseUrl(), now.getEpochSecond(), now.getEpochSecond() + 3_600)));
        Signature rsa = Signature.getInstance("SHA256withRSA");
        rsa.initVerify(FakeFirebase.KEYS.getPublic());
        rsa.update((parts[0] + "." + parts[1]).getBytes(StandardCharsets.US_ASCII));
        assertThat(rsa.verify(Base64.getUrlDecoder().decode(parts[2]))).isTrue();
    }

    private static JsonNode json(String part) {
        return JsonMapper.shared().readTree(Base64.getUrlDecoder().decode(part));
    }

    @Test
    void oneSignInLastsAlmostAnHour() {
        firebase.setTopic("abc", "team-13", true);
        now = now.plus(Duration.ofMinutes(54));
        firebase.setTopic("abc", "team-13", false);
        assertSignedIn(1);
        now = now.plus(Duration.ofMinutes(2)); // still good for a few minutes, but clocks differ
        firebase.setTopic("abc", "team-13", true);
        assertSignedIn(2);
    }

    /** The watcher and any number of visitors, each in its own thread. */
    @Test
    void requestsThatArriveTogetherShareASignIn() {
        IntStream.range(0, 16).mapToObj(i -> Thread.startVirtualThread(
                () -> firebase.setTopic("abc" + i, "team-13", true))).toList().forEach(FirebaseTest::join);
        assertSignedIn(1);
    }

    private static void join(Thread thread) {
        try {
            thread.join();
        } catch (InterruptedException e) {
            throw new IllegalStateException(e);
        }
    }

    @Test
    void aFailedSignInSaysSoAndIsTriedAgain() {
        answer("/token", jsonResponse("{\"error\": \"invalid_grant\", \"error_description\": \"TOP-SECRET\"}", 400));
        assertFails("Firebase sign-in failed (400 invalid_grant)");
        answer("/token", aResponse().withStatus(503).withBody("busy"));
        assertFails("Firebase sign-in failed (503)");
        answer("/token", aResponse().withStatus(200).withBody("{}"));
        assertFails("Firebase sign-in failed (200)");
        answer("/token", aResponse().withFault(Fault.CONNECTION_RESET_BY_PEER));
        assertFails("Firebase could not be reached (SocketException)");
        GOOGLE.resetMappings();
        FakeFirebase.answerOn(GOOGLE);
        firebase.setTopic("abc", "team-13", true);
    }

    @ParameterizedTest
    @ValueSource(strings = {
        "TOP-SECRET",
        "[]",
        "{\"project_id\": \"hoops\", \"private_key\": \"TOP-SECRET\"}",
        "{\"project_id\": \"hoops\", \"private_key\": \"TOP-SECRET\", \"private_key_id\": \"1\", \"client_email\": \"a@b\", \"token_uri\": \"https://a.example\"}",
    })
    void aKeyThatIsNotOneStopsTheServerWithoutShowingIt(String key) {
        assertThatIllegalStateException()
                .isThrownBy(() -> firebase(key))
                .withMessage("COURTSIDE_FIREBASE_KEY is not the JSON file of a service account")
                .withNoCause();
    }
}
