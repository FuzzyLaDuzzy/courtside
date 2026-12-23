package app.courtside.ai;

import app.courtside.config.CourtsideProperties;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.stream.Collectors;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.http.client.ClientHttpRequestFactoryBuilder;
import org.springframework.boot.http.client.HttpClientSettings;
import org.springframework.core.NestedExceptionUtils;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.ClientHttpResponse;
import org.springframework.util.StringUtils;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.PropertyNamingStrategies.SnakeCaseStrategy;
import tools.jackson.databind.annotation.JsonNaming;
import tools.jackson.databind.json.JsonMapper;

/**
 * Any provider with OpenAI's chat completions API. Gemini, Groq, OpenRouter and Ollama all have it, so changing
 * provider is a matter of settings.
 */
class OpenAiChat implements Chat {

    private static final Logger log = LoggerFactory.getLogger(OpenAiChat.class);

    /** What a provider needs besides the key. COURTSIDE_AI_BASE_URL and COURTSIDE_AI_MODEL go before these. */
    private record Preset(@Nullable String baseUrl, @Nullable String model, boolean needsKey) {}

    private static final Preset CUSTOM = new Preset(null, null, false);

    private static final Map<String, Preset> PRESETS = Map.of(
            "gemini",
            new Preset("https://generativelanguage.googleapis.com/v1beta/openai", "gemini-3.5-flash-lite", true),
            "groq", new Preset("https://api.groq.com/openai/v1", "llama-3.3-70b-versatile", true),
            "openrouter", new Preset("https://openrouter.ai/api/v1", null, true),
            "ollama", new Preset("http://localhost:11434/v1", null, false));

    @JsonNaming(SnakeCaseStrategy.class)
    private record Request(String model, List<Message> messages, int maxTokens, double temperature) {}

    private record Message(String role, String content) {}

    private final RestClient http;
    private final String provider;
    private final String model;

    private OpenAiChat(RestClient http, String provider, String model) {
        this.http = http;
        this.provider = provider;
        this.model = model;
    }

    /** The model in the settings, or null if there is none or something is missing. */
    static @Nullable Chat create(CourtsideProperties.Ai settings, String userAgent, RestClient.Builder builder) {
        if (!StringUtils.hasText(settings.provider())) {
            return null;
        }
        String provider = settings.provider().strip().toLowerCase(Locale.ROOT);
        if (provider.equals("fake")) {
            return new DemoChat();
        }
        Preset preset = PRESETS.getOrDefault(provider, CUSTOM);
        String baseUrl = StringUtils.hasText(settings.baseUrl()) ? settings.baseUrl() : preset.baseUrl();
        String model = StringUtils.hasText(settings.model()) ? settings.model() : preset.model();
        if (baseUrl == null || model == null) {
            log.warn("AI is off: provider {} needs COURTSIDE_AI_BASE_URL and COURTSIDE_AI_MODEL", provider);
            return null;
        }
        boolean hasKey = StringUtils.hasText(settings.apiKey());
        if (preset.needsKey() && !hasKey) {
            log.warn("AI is off: provider {} needs COURTSIDE_AI_API_KEY", provider);
            return null;
        }

        var timeout = Duration.ofMillis((long) (settings.timeout() * 1_000));
        var http = builder.baseUrl(URI.create(StringUtils.trimTrailingCharacter(baseUrl, '/') + "/chat/completions"))
                .requestFactory(ClientHttpRequestFactoryBuilder.jdk()
                        // By default it offers http:// servers to switch to HTTP/2, and some lose the request's body.
                        .withHttpClientCustomizer(client -> client.version(HttpClient.Version.HTTP_1_1))
                        .build(HttpClientSettings.defaults().withTimeouts(timeout, timeout)))
                .defaultHeader(HttpHeaders.USER_AGENT, userAgent)
                .defaultHeader(HttpHeaders.ACCEPT, MediaType.APPLICATION_JSON_VALUE)
                .defaultHeaders(headers -> {
                    if (hasKey) {
                        headers.setBearerAuth(settings.apiKey());
                    }
                })
                .build();
        log.info("AI is on: {} / {}", provider, model);
        return new OpenAiChat(http, provider, model);
    }

    @Override
    public String provider() {
        return provider;
    }

    @Override
    public String model() {
        return model;
    }

    @Override
    public String complete(String system, String user, int maxTokens, double temperature) {
        var messages = List.of(new Message("system", system), new Message("user", user));
        try {
            return http.post()
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(new Request(model, messages, maxTokens, temperature))
                    .exchange((request, response) -> read(response));
        } catch (ResourceAccessException | IllegalArgumentException e) { // no answer, or an address or key that can't be
            String reason = NestedExceptionUtils.getMostSpecificCause(e).getClass().getSimpleName();
            throw new AiException("AI request failed: " + reason, e);
        }
    }

    private static String read(ClientHttpResponse response) throws IOException {
        int status = response.getStatusCode().value();
        String body = new String(response.getBody().readAllBytes(), StandardCharsets.UTF_8);
        if (status == 429) {
            throw new AiException("The AI provider's free quota is used up for now");
        }
        if (status == 401 || status == 403) {
            throw new AiException("The AI provider rejected the API key");
        }
        if (status >= 400) {
            log.warn("The AI provider returned {}: {}", status, body.substring(0, Math.min(body.length(), 300)));
            throw new AiException("The AI provider returned " + status);
        }
        String text = text(json(body).at("/choices/0/message/content")).strip();
        if (text.isEmpty()) {
            throw new AiException("The AI provider sent an empty answer");
        }
        return text;
    }

    private static JsonNode json(String body) {
        try {
            JsonNode json = JsonMapper.shared().readTree(body);
            if (!json.isMissingNode()) {
                return json;
            }
        } catch (JacksonException e) {
            throw new AiException("The AI provider sent an unreadable response", e);
        }
        throw new AiException("The AI provider sent an unreadable response");
    }

    /** Some providers send the text in parts. They already have their spaces. */
    private static String text(JsonNode content) {
        return content.isArray()
                ? content.valueStream().map(part -> part.path("text").stringValue("")).collect(Collectors.joining())
                : content.stringValue("");
    }
}
