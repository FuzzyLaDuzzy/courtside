package app.courtside.api;

import static com.github.tomakehurst.wiremock.client.WireMock.aResponse;
import static com.github.tomakehurst.wiremock.client.WireMock.postRequestedFor;
import static com.github.tomakehurst.wiremock.client.WireMock.urlEqualTo;
import static org.assertj.core.api.Assertions.assertThat;

import app.courtside.FakeAi;
import app.courtside.FakeEspn;
import java.io.IOException;
import java.nio.file.Files;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.client.RestTestClient.ResponseSpec;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** The server with a model set up. WireMock plays the model too. */
@TestPropertySource(properties = {
    "courtside.ai.provider=custom",
    "courtside.ai.model=test-model",
    "courtside.ai.timeout=5",
    "courtside.ai.ask-per-minute=3",
    "courtside.ai.story-per-minute=3",
    "courtside.client-ip-header=CF-Connecting-IP",
})
class AiApiTest extends ApiTest {

    private static final String FINISHED = "/api/games/401909326/story";
    private static final String LIVE = "/api/games/401910046/story";
    private static final String UPCOMING = "/api/games/" + FakeEspn.GAME_BEFORE_TIP_OFF + "/story";

    /** Each test is another visitor, so that none uses up another's questions. */
    private static int visitors;

    private String visitor;

    @DynamicPropertySource
    static void ai(DynamicPropertyRegistry registry) {
        registry.add("courtside.ai.base-url", () -> ESPN.server().baseUrl() + "/ai/v1");
    }

    @BeforeEach
    void startTheModel() {
        FakeAi.answerOn(ESPN.server());
        visitor = "visitor-" + ++visitors;
    }

    private ResponseSpec story(String path) {
        return client.get().uri(path).header("CF-Connecting-IP", visitor).exchange();
    }

    private ResponseSpec ask(String body) {
        return client.post().uri("/api/ask")
                .header("CF-Connecting-IP", visitor)
                .contentType(MediaType.APPLICATION_JSON)
                .body(body)
                .exchange();
    }

    private static String question(String text) {
        return "{\"question\": \"" + text + "\"}";
    }

    /** What the model was sent, oldest first. */
    private static List<JsonNode> prompts() {
        return ESPN.server().findAll(postRequestedFor(urlEqualTo("/ai/v1/chat/completions"))).stream()
                .map(request -> JsonMapper.shared().readTree(request.getBodyAsString()))
                .toList();
    }

    private static String facts() {
        assertThat(prompts()).hasSize(1);
        return prompts().getFirst().at("/messages/1/content").asString();
    }

    @Test
    void saysWhichModelAnswers() {
        get("/api/ai").expectStatus().isOk().expectBody()
                .json("{\"enabled\": true, \"provider\": \"custom\", \"model\": \"test-model\"}");
    }

    // ------------------------------------------------------------- game stories

    @Test
    void aFinishedGameHasARecap() {
        story(FINISHED)
                .expectStatus().isOk()
                .expectHeader().valueEquals("Cache-Control", "public, max-age=3600")
                .expectHeader().valueEquals("X-Cache", "MISS")
                .expectBody().json("""
                        {"gameId": "401909326", "kind": "recap", "text": "%s", "model": "test-model",
                         "generatedAt": "2026-11-28T17:00:00Z"}""".formatted(FakeAi.ANSWER));
        story(FINISHED).expectHeader().valueEquals("X-Cache", "HIT");

        assertThat(facts()).startsWith("""
                Game: Miami Heat (MIA, 11-7) at New York Knicks (NY, 12-7). Status: Final.
                Score: MIA 108, NY 105.
                By quarter: MIA [31, 29, 26, 22]; NY [""").contains("- Bam Adebayo (MIA): 25 pts");
        JsonNode prompt = prompts().getFirst();
        assertThat(prompt.at("/messages/0/content").asString()).contains("recap of this finished game", "Never invent");
        assertThat(prompt.path("max_tokens").asInt()).isEqualTo(450);
        assertThat(prompt.path("temperature").asDouble()).isEqualTo(0.6);
    }

    @Test
    void aLiveGameHasATakeThatSoonExpires() {
        story(LIVE)
                .expectStatus().isOk()
                .expectHeader().valueEquals("Cache-Control", "public, max-age=180")
                .expectBody().jsonPath("$.kind").isEqualTo("live");
        assertThat(facts()).contains("In progress, Q1 11:03");
        assertThat(prompts().getFirst().at("/messages/0/content").asString()).contains("this game in progress");
    }

    @Test
    void anUpcomingGameHasAPreview() {
        story(UPCOMING).expectStatus().isOk().expectBody().jsonPath("$.kind").isEqualTo("preview");
        assertThat(facts()).contains("Scheduled, tip-off Sat Nov 28, 5:00 PM ET", "season averages: 107.4 pts");
        assertThat(prompts().getFirst().at("/messages/0/content").asString()).contains("this upcoming game");
    }

    @ParameterizedTest
    @CsvSource({"STATUS_POSTPONED", "STATUS_CANCELED"})
    void aGameThatIsNotPlayedHasNoStory(String status) throws IOException {
        String summary = Files.readString(FakeEspn.FIXTURES.resolve("summary_pre.json"));
        ESPN.answer("/summary", aResponse().withBody(summary.replace("STATUS_SCHEDULED", status)));
        story(UPCOMING).expectStatus().isNotFound().expectBody().json("{\"detail\": \"Not found\"}");
        assertThat(prompts()).isEmpty();
    }

    @Test
    void anUnknownGameHasNoStory() {
        story("/api/games/1/story").expectStatus().isNotFound();
        story("/api/games/abc/story").expectStatus().isEqualTo(422);
    }

    // ---------------------------------------------------------------- questions

    @Test
    void aQuestionIsAnsweredFromThePageItWasAskedOn() {
        ask("{\"question\": \"  Who \\u00a0 won? \", \"gameId\": \"401909326\", \"teamId\": \"18\"}")
                .expectStatus().isOk()
                .expectHeader().valueEquals("Cache-Control", "no-store")
                .expectHeader().doesNotExist("X-Cache")
                .expectBody().json("""
                        {"question": "Who won?", "answer": "%s", "model": "test-model", "sources": ["this game",
                         "this team", "standings", "league leaders", "today's games", "yesterday's games"]}"""
                        .formatted(FakeAi.ANSWER));

        assertThat(facts())
                .startsWith("Game: Miami Heat")
                .contains(
                        "\n\nTeam: New York Knicks. Record 12-7",
                        "\n\nStandings (seed. team W-L, games behind, streak):\nEastern Conference: 1. Philadelphia 76ers 16-4",
                        "\n\nLeague leaders:\nPoints per game: 1. Luka Doncic (LAL) 36.3",
                        "\n\nGames today (20261128): ",
                        "\n\nGames yesterday (20261127): ")
                .endsWith("\n\nQuestion: Who won?");
        JsonNode prompt = prompts().getFirst();
        assertThat(prompt.at("/messages/0/content").asString()).contains("using ONLY the data provided below");
        assertThat(prompt.path("max_tokens").asInt()).isEqualTo(400);
        assertThat(prompt.path("temperature").asDouble()).isEqualTo(0.3);
    }

    @Test
    void aPlayersPageAddsThePlayer() {
        ask("{\"question\": \"How is he doing?\", \"playerId\": \"3934672\"}")
                .expectBody().jsonPath("$.sources[0]").isEqualTo("this player");
        assertThat(facts()).startsWith("Player: Jalen Brunson").contains("This season averages (19 games): 26.2 pts");
    }

    @Test
    void whatEspnDoesNotHaveIsLeftOut() {
        ESPN.answer("/standings", aResponse().withStatus(500));
        ask("{\"question\": \"Who leads the East?\", \"gameId\": \"1\"}")
                .expectStatus().isOk()
                .expectBody().json("{\"sources\": [\"league leaders\", \"today's games\", \"yesterday's games\"]}");
        assertThat(facts()).startsWith("League leaders:");
    }

    @Test
    void theSameQuestionAgainIsFree() {
        for (int i = 0; i < 5; i++) {
            ask(question(i % 2 == 0 ? "Who leads the East?" : " who leads  the EAST? ")).expectStatus().isOk();
        }
        assertThat(prompts()).hasSize(1);
        ask("{\"question\": \"Who leads the East?\", \"teamId\": \"18\"}").expectStatus().isOk(); // on another page
        assertThat(prompts()).hasSize(2);
    }

    @Test
    void aVisitorCanAskThreeAMinute() {
        for (int i = 0; i < 3; i++) {
            ask(question("Question number " + i)).expectStatus().isOk();
        }
        ask(question("One more?"))
                .expectStatus().isEqualTo(429)
                .expectHeader().value("Retry-After", wait -> assertThat(Integer.parseInt(wait)).isBetween(30, 60))
                .expectBody().jsonPath("$.detail").value(String.class, detail ->
                        assertThat(detail).matches("Too many questions; try again in \\d+s"));
        story(FINISHED).expectStatus().isOk(); // stories have their own limit
        visitor = "someone else";
        ask(question("One more?")).expectStatus().isOk();
    }

    @Test
    void writingStoriesIsLimitedToo() {
        ask(question("Fail: quota")); // questions don't count
        story(FINISHED).expectStatus().isOk();
        story(LIVE).expectStatus().isOk();
        story(UPCOMING).expectStatus().isOk();
        story(FINISHED).expectStatus().isOk(); // already written
        ESPN.answer("/summary", FakeEspn.recorded("summary_final"));
        story("/api/games/7/story").expectStatus().isEqualTo(429);
    }

    /** Whoever asks can write anything at the start of X-Forwarded-For; the proxy adds who they are at the end. */
    @Test
    void aMadeUpAddressDoesNotMakeANewVisitor() {
        for (int i = 0; i < 4; i++) {
            client.post().uri("/api/ask")
                    .header("X-Forwarded-For", "203.0.113." + i + ", 198.51.100.7")
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(question("Question number " + i))
                    .exchange()
                    .expectStatus().isEqualTo(i < 3 ? 200 : 429);
        }
    }

    @ParameterizedTest
    @CsvSource({
        "Fail: quota, The AI provider's free quota is used up for now",
        "Fail: key, The AI provider rejected the API key",
        "Fail: server, The AI provider returned 503",
    })
    void whenTheModelFailsItSaysWhy(String question, String detail) {
        ask(question(question))
                .expectStatus().isEqualTo(502)
                .expectBody().json("{\"detail\": \"" + detail.replace("'", "\\u0027") + "\"}");
        ask(question(question)).expectStatus().isEqualTo(502);
        assertThat(prompts()).hasSize(2); // a failure isn't remembered
    }

    // --------------------------------------------------------- invalid questions

    @ParameterizedTest
    @CsvSource(delimiter = '|', quoteCharacter = '`', value = {
        "{}                                   | question | missing                 | Field required",
        "{'question': 'hi'}                   | question | string_too_short        | String should have at least 3 characters",
        "{'question': '\\ud83c\\udfc0\\ud83c\\udfc0'} | question | string_too_short | String should have at least 3 characters",
        "{'question': 5}                      | question | string_type             | Input should be a valid string",
        "{'question': true}                   | question | string_type             | Input should be a valid string",
        "{'question': ['a']}                  | question | string_type             | Input should be a valid string",
        "{'question': {'a': 1}}               | question | string_type             | Input should be a valid string",
        "{'question': 'Who?', 'playerId': 18} | playerId | string_type             | Input should be a valid string",
        "{'question': 'Who?', 'gameId': ''}   | gameId   | string_pattern_mismatch | String should match pattern '^\\d{1,12}$'",
    })
    void aProblemWithAFieldSaysWhich(String body, String field, String type, String message) {
        ask(body.replace('\'', '"'))
                .expectStatus().isEqualTo(422)
                .expectBody()
                .jsonPath("$.detail.length()").isEqualTo(1)
                .jsonPath("$.detail[0].type").isEqualTo(type)
                .jsonPath("$.detail[0].loc").isEqualTo(List.of("body", field))
                .jsonPath("$.detail[0].msg").isEqualTo(message);
        assertThat(prompts()).isEmpty();
    }

    @Test
    void allProblemsAreListedInTheFieldsOrder() {
        ask("{\"teamId\": \"x\", \"playerId\": \"12a\", \"gameId\": \"1234567890123\", \"question\": \"" + "x".repeat(301) + "\"}")
                .expectStatus().isEqualTo(422)
                .expectBody()
                .jsonPath("$.detail[*].loc[1]").isEqualTo(List.of("question", "gameId", "playerId", "teamId"))
                .jsonPath("$.detail[0].type").isEqualTo("string_too_long")
                .jsonPath("$.detail[0].ctx.max_length").isEqualTo(300)
                .jsonPath("$.detail[2].input").isEqualTo("12a");
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', quoteCharacter = '`', value = {
        "[]                      | model_attributes_type",
        "`\"Who leads?\"`        | model_attributes_type",
        "{bad                    | json_invalid",
        "{\"question\": \"Who?\"} x | json_invalid",
        "``                      | missing",
    })
    void aBodyThatIsNotAQuestionIsInvalid(String body, String type) {
        ask(body)
                .expectStatus().isEqualTo(422)
                .expectBody()
                .jsonPath("$.detail[0].type").isEqualTo(type)
                .jsonPath("$.detail[0].loc[0]").isEqualTo("body");
    }

    @Test
    void onlyJsonIsAccepted() {
        client.post().uri("/api/ask").contentType(MediaType.TEXT_PLAIN).body(question("Who leads?")).exchange()
                .expectStatus().isEqualTo(422)
                .expectBody().jsonPath("$.detail[0].type").isEqualTo("model_attributes_type");
        get("/api/ask").expectStatus().isEqualTo(405);
    }

    @Test
    void halfACharacterIsNotAServerError() {
        ask("{\"question\": \"\\ud83c who leads?\"}").expectStatus().value(status -> assertThat(status).isLessThan(500));
    }
}
