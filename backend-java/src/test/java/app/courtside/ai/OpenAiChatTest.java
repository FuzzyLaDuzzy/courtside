package app.courtside.ai;

import static com.github.tomakehurst.wiremock.client.WireMock.aResponse;
import static com.github.tomakehurst.wiremock.client.WireMock.absent;
import static com.github.tomakehurst.wiremock.client.WireMock.equalTo;
import static com.github.tomakehurst.wiremock.client.WireMock.equalToJson;
import static com.github.tomakehurst.wiremock.client.WireMock.okJson;
import static com.github.tomakehurst.wiremock.client.WireMock.post;
import static com.github.tomakehurst.wiremock.client.WireMock.postRequestedFor;
import static com.github.tomakehurst.wiremock.client.WireMock.urlEqualTo;
import static com.github.tomakehurst.wiremock.core.WireMockConfiguration.options;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.junit.jupiter.params.provider.Arguments.arguments;

import app.courtside.config.CourtsideProperties.Ai;
import com.github.tomakehurst.wiremock.client.ResponseDefinitionBuilder;
import com.github.tomakehurst.wiremock.http.Fault;
import com.github.tomakehurst.wiremock.junit5.WireMockExtension;
import java.util.stream.Stream;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.RegisterExtension;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.web.client.RestClient;

class OpenAiChatTest {

    @RegisterExtension
    static final WireMockExtension AI = WireMockExtension.newInstance()
            .options(options().dynamicPort())
            .build();

    private static @Nullable Chat chat(
            @Nullable String provider, @Nullable String key, @Nullable String baseUrl, @Nullable String model) {
        return chat(provider, key, baseUrl, model, 10);
    }

    private static @Nullable Chat chat(
            @Nullable String provider, @Nullable String key, @Nullable String baseUrl, @Nullable String model,
            double timeout) {
        var settings = new Ai(provider, key, baseUrl, model, timeout, 6, 200, 10, 500);
        return OpenAiChat.create(settings, "Courtside/test", RestClient.builder());
    }

    private static String ask(@Nullable String key) {
        return chat("custom", key, AI.baseUrl() + "/v1/", "test-model").complete("system text", "user text", 400, 0.3);
    }

    private static void answer(ResponseDefinitionBuilder response) {
        AI.stubFor(post(urlEqualTo("/v1/chat/completions")).willReturn(response));
    }

    private static ResponseDefinitionBuilder saying(String content) {
        return okJson("{\"choices\": [{\"message\": {\"content\": " + content + "}}]}");
    }

    @Test
    void sendsAnOpenAiStyleRequest() {
        answer(saying("\"  Hello.\\n\""));
        assertThat(ask("made-up-key")).isEqualTo("Hello.");
        AI.verify(postRequestedFor(urlEqualTo("/v1/chat/completions"))
                .withHeader("Authorization", equalTo("Bearer made-up-key"))
                .withHeader("Content-Type", equalTo("application/json"))
                .withHeader("User-Agent", equalTo("Courtside/test"))
                // The JDK client offers to switch to HTTP/2, and some local model servers then lose the body.
                .withHeader("Upgrade", absent())
                .withRequestBody(equalToJson("""
                        {"model": "test-model", "max_tokens": 400, "temperature": 0.3, "messages": [
                          {"role": "system", "content": "system text"}, {"role": "user", "content": "user text"}]}""")));
    }

    @Test
    void aModelOnThisComputerNeedsNoKey() {
        answer(saying("\"Hello.\""));
        assertThat(ask(null)).isEqualTo("Hello.");
        AI.verify(postRequestedFor(urlEqualTo("/v1/chat/completions")).withHeader("Authorization", absent()));
    }

    @Test
    void joinsAnAnswerInParts() {
        answer(saying("[{\"text\": \"A \"}, {\"type\": \"image\"}, {\"text\": 5}, {\"text\": \"B\"}]"));
        assertThat(ask("k")).isEqualTo("A B");
    }

    static Stream<Arguments> failures() {
        return Stream.of(
                arguments(aResponse().withStatus(429), "The AI provider's free quota is used up for now"),
                arguments(aResponse().withStatus(401), "The AI provider rejected the API key"),
                arguments(aResponse().withStatus(403), "The AI provider rejected the API key"),
                arguments(aResponse().withStatus(500).withBody("boom"), "The AI provider returned 500"),
                arguments(aResponse().withStatus(404), "The AI provider returned 404"),
                arguments(okJson("<html>"), "The AI provider sent an unreadable response"),
                arguments(okJson(""), "The AI provider sent an unreadable response"),
                arguments(okJson("[]"), "The AI provider sent an empty answer"),
                arguments(okJson("{\"choices\": []}"), "The AI provider sent an empty answer"),
                arguments(saying("null"), "The AI provider sent an empty answer"),
                arguments(saying("\"  \""), "The AI provider sent an empty answer"),
                arguments(saying("{\"text\": \"x\"}"), "The AI provider sent an empty answer"),
                arguments(aResponse().withFault(Fault.CONNECTION_RESET_BY_PEER), "AI request failed: SocketException"));
    }

    @ParameterizedTest
    @MethodSource("failures")
    void saysWhatWentWrong(ResponseDefinitionBuilder response, String message) {
        answer(response);
        assertThatThrownBy(() -> ask("made-up-key")).isInstanceOf(AiException.class).hasMessage(message);
    }

    @Test
    void doesNotWaitForever() {
        answer(saying("\"late\"").withFixedDelay(2_000));
        var impatient = chat("custom", null, AI.baseUrl() + "/v1", "m", 0.2);
        assertThatThrownBy(() -> impatient.complete("", "", 1, 0))
                .isInstanceOf(AiException.class)
                .hasMessage("AI request failed: HttpTimeoutException");
    }

    /** A key pasted with its line break, or an address without http://. */
    @Test
    void settingsThatCannotBeSentAreAFailedRequest() {
        assertThatThrownBy(() -> ask("made-up-key\n"))
                .isInstanceOf(AiException.class)
                .hasMessage("AI request failed: IllegalArgumentException");
        assertThatThrownBy(() -> chat("custom", null, "localhost:11434/v1", "m").complete("", "", 1, 0))
                .isInstanceOf(AiException.class)
                .hasMessage("AI request failed: IllegalArgumentException");
    }

    // ------------------------------------------------------------- settings

    @ParameterizedTest
    @CsvSource({
        ",,,", // not set up
        "'',k,,",
        "gemini,,,", // no key
        "gemini,'',,",
        "openrouter,k,,", // no model
        "ollama,,,",
        "custom,,http://x,",
        "custom,,,m", // no address
        "unheard-of,k,,m",
    })
    void staysOffUntilTheSettingsAreComplete(String provider, String key, String baseUrl, String model) {
        assertThat(chat(provider, key, baseUrl, model)).isNull();
    }

    @ParameterizedTest
    @CsvSource({
        "gemini,k,,,gemini,gemini-3.5-flash-lite",
        "' Gemini ',k,,'',gemini,gemini-3.5-flash-lite",
        "groq,k,,,groq,llama-3.3-70b-versatile",
        "groq,k,,openai/gpt-oss-20b,groq,openai/gpt-oss-20b",
        "openrouter,k,,some/model,openrouter,some/model",
        "ollama,,,llama3.2,ollama,llama3.2",
        "mistral,,http://x,m,mistral,m",
        "fake,,,,fake,courtside-demo",
    })
    void knownProvidersNeedLittleMoreThanAKey(
            String provider, String key, String baseUrl, String model, String expectedProvider, String expectedModel) {
        Chat chat = chat(provider, key, baseUrl, model);
        assertThat(chat.provider()).isEqualTo(expectedProvider);
        assertThat(chat.model()).isEqualTo(expectedModel);
    }

    @Test
    void theDemoRepeatsTheFirstFact() {
        Chat demo = chat("fake", null, null, null);
        assertThat(demo.complete("", "\nGame: MIA at NY.\nScore: 1-0.", 450, 0.6))
                .isEqualTo("Demo story. A real model would write this from the data: Game: MIA at NY.");
        assertThat(demo.complete("", "Game: MIA at NY.\n\nQuestion: Who won?", 450, 0.6))
                .isEqualTo("Demo answer to “Who won?”. A real model would answer from: Game: MIA at NY.");
    }
}
