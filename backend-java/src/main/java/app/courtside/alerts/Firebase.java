package app.courtside.alerts;

import app.courtside.model.GameSummary;
import java.io.IOException;
import java.time.Duration;
import java.time.InstantSource;
import java.util.Map;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.jspecify.annotations.Nullable;
import org.springframework.boot.http.client.ClientHttpRequestFactoryBuilder;
import org.springframework.boot.http.client.HttpClientSettings;
import org.springframework.core.NestedExceptionUtils;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.ClientHttpResponse;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.MissingNode;

/** Firebase Cloud Messaging over HTTP: the two requests alerts need. */
final class Firebase {

    private final GoogleSignIn google;
    private final RestClient http;

    private Firebase(GoogleSignIn google, RestClient http) {
        this.google = google;
        this.http = http;
    }

    /** @param key the service account's JSON file */
    static Firebase create(
            String key, String address, Duration timeout, RestClient.Builder builder, InstantSource clock) {
        RestClient http = builder
                .requestFactory(ClientHttpRequestFactoryBuilder.jdk()
                        .build(HttpClientSettings.defaults().withTimeouts(timeout, timeout)))
                .build();
        var google = new GoogleSignIn(key, http, clock);
        return new Firebase(google, http.mutate().baseUrl(address + "/v1/projects/" + google.project()).build());
    }

    /** One message for everyone with a bell on either team or on the game. */
    void send(GameSummary game, Alert alert) {
        String condition = Stream.of(
                        "team-" + game.away().team().id(), "team-" + game.home().team().id(), "game-" + game.id())
                .map(topic -> "'" + topic + "' in topics")
                .collect(Collectors.joining(" || "));
        String tag = "game-" + game.id(); // each alert replaces the game's last one
        long ttl = alert.kind().ttl().toSeconds();
        ask(HttpMethod.POST, "/messages:send", Map.of("message", Map.of(
                "condition", condition,
                "notification", Map.of("title", alert.title(), "body", alert.text()),
                "data", Map.of("game", game.id()),
                "android", Map.of(
                        "ttl", ttl + "s",
                        "priority", "high",
                        "notification", Map.of("tag", tag, "channel_id", "games")),
                "webpush", Map.of(
                        "headers", Map.of("TTL", String.valueOf(ttl), "Urgency", "high"),
                        "notification", Map.of("tag", tag)))));
    }

    void setTopic(String device, String topic, boolean on) {
        String topics = "/registrations/{device}/topicSubscriptions";
        if (on) {
            ask(HttpMethod.POST, topics + "?topicName={topic}", Map.of(), device, topic);
        } else {
            ask(HttpMethod.DELETE, topics + "/{topic}?allowMissing=true", null, device, topic);
        }
    }

    private void ask(HttpMethod method, String path, @Nullable Object body, Object... variables) {
        String token = google.token();
        RestClient.RequestBodySpec request =
                http.method(method).uri(path, variables).headers(headers -> headers.setBearerAuth(token));
        if (body != null) {
            request.contentType(MediaType.APPLICATION_JSON).body(body);
        }
        try {
            request.exchange((sent, response) -> {
                // A conflict: the device was in the topic already.
                if (response.getStatusCode().isError() && response.getStatusCode() != HttpStatus.CONFLICT) {
                    throw failure("Firebase answered %s", response, json(response).at("/error/status"));
                }
                return true;
            });
        } catch (ResourceAccessException e) {
            throw unreachable(e);
        }
    }

    /** The address has the device in it, so the original exception, which quotes it, isn't kept. */
    static AlertsException unreachable(ResourceAccessException e) {
        String reason = NestedExceptionUtils.getMostSpecificCause(e).getClass().getSimpleName();
        return new AlertsException("Firebase could not be reached (" + reason + ")");
    }

    static AlertsException failure(String message, ClientHttpResponse response, JsonNode reason) throws IOException {
        String status = response.getStatusCode().value() + " " + reason.asString("");
        return new AlertsException(message.formatted(status.strip()));
    }

    /** The answer, or nothing if it isn't JSON. */
    static JsonNode json(ClientHttpResponse response) throws IOException {
        try {
            return JsonMapper.shared().readTree(response.getBody().readAllBytes());
        } catch (JacksonException e) {
            return MissingNode.getInstance();
        }
    }
}
