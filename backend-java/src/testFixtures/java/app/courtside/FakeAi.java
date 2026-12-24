package app.courtside;

import static com.github.tomakehurst.wiremock.client.WireMock.aResponse;
import static com.github.tomakehurst.wiremock.client.WireMock.containing;
import static com.github.tomakehurst.wiremock.client.WireMock.matchingJsonPath;
import static com.github.tomakehurst.wiremock.client.WireMock.okJson;
import static com.github.tomakehurst.wiremock.client.WireMock.post;
import static com.github.tomakehurst.wiremock.client.WireMock.urlPathMatching;

import com.github.tomakehurst.wiremock.WireMockServer;
import com.github.tomakehurst.wiremock.client.MappingBuilder;
import com.github.tomakehurst.wiremock.client.ResponseDefinitionBuilder;

/**
 * An OpenAI-compatible model, played by WireMock. It says the same to everyone, at any address that ends in
 * /chat/completions, except to questions that ask for trouble: "Fail: quota".
 */
public final class FakeAi {

    public static final String ANSWER = "The Heat won it in the third quarter.";

    private FakeAi() {}

    public static void answerOn(WireMockServer server) {
        server.stubFor(completions().atPriority(9).willReturn(saying("\"  " + ANSWER + "\\n\"")));
        when(server, "Fail: quota", aResponse().withStatus(429));
        when(server, "Fail: key", aResponse().withStatus(401));
        when(server, "Fail: server", aResponse().withStatus(503).withBody("overloaded"));
        when(server, "Fail: page", okJson("<html>"));
        when(server, "Fail: silence", saying("\" \""));
        when(server, "In parts", saying("[{\"text\": \"The Heat \"}, {\"text\": \"won.\"}]"));
    }

    private static void when(WireMockServer server, String question, ResponseDefinitionBuilder response) {
        server.stubFor(completions()
                .withRequestBody(matchingJsonPath("$.messages[1].content", containing("Question: " + question)))
                .willReturn(response));
    }

    private static MappingBuilder completions() {
        return post(urlPathMatching(".*/chat/completions"));
    }

    private static ResponseDefinitionBuilder saying(String content) {
        return okJson("{\"choices\": [{\"message\": {\"role\": \"assistant\", \"content\": " + content + "}}]}");
    }
}
