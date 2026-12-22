package app.courtside.provider.espn;

import app.courtside.config.CourtsideProperties;
import app.courtside.provider.NotFoundException;
import app.courtside.provider.UpstreamUnavailableException;
import java.io.IOException;
import java.net.URI;
import java.time.Duration;
import java.util.Set;
import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.http.client.ClientHttpRequestFactoryBuilder;
import org.springframework.boot.http.client.HttpClientSettings;
import org.springframework.core.retry.RetryPolicy;
import org.springframework.core.retry.RetryTemplate;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.ClientHttpResponse;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import tools.jackson.core.JacksonException;
import tools.jackson.core.exc.JacksonIOException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Reads ESPN's public (unofficial, keyless) JSON. */
@Component
class EspnClient {

    private static final Logger log = LoggerFactory.getLogger(EspnClient.class);

    private static final Set<Integer> BUSY = Set.of(429, 502, 503, 504);

    private final RestClient http;
    private final JsonMapper json;

    /** One more try, a moment later, but only when that could help. */
    private final RetryTemplate retry = new RetryTemplate(RetryPolicy.builder()
            .maxRetries(1)
            .delay(Duration.ofMillis(400))
            .includes(TransientFailure.class)
            .build());

    EspnClient(RestClient.Builder builder, JsonMapper json, CourtsideProperties properties) {
        var timeout = Duration.ofMillis((long) (properties.httpTimeout() * 1_000));
        this.http = builder.requestFactory(ClientHttpRequestFactoryBuilder.jdk()
                        // The JDK client doesn't ask for gzip by itself, and a month of games is several MB.
                        .withCustomizer((JdkClientHttpRequestFactory factory) -> factory.enableCompression(true))
                        .build(HttpClientSettings.defaults().withTimeouts(timeout, timeout)))
                .defaultHeader(HttpHeaders.USER_AGENT, properties.userAgent())
                .defaultHeader(HttpHeaders.ACCEPT, MediaType.APPLICATION_JSON_VALUE)
                .build();
        this.json = json;
    }

    JsonNode get(URI uri) {
        try {
            return retry.invoke(() -> fetch(uri));
        } catch (TransientFailure failure) {
            log.warn("ESPN request to {} failed: {}", uri, failure.getMessage());
            throw failure;
        }
    }

    private JsonNode fetch(URI uri) {
        try {
            return http.get().uri(uri).exchange((request, response) -> read(uri, response));
        } catch (ResourceAccessException | JacksonIOException e) { // no connection, or it dropped halfway
            throw new TransientFailure("ESPN request failed: " + e.getMessage(), e);
        } catch (JacksonException e) {
            throw new UpstreamUnavailableException("ESPN returned invalid JSON", e);
        }
    }

    private JsonNode read(URI uri, ClientHttpResponse response) throws IOException {
        int status = response.getStatusCode().value();
        if (status == 400 || status == 404) {
            throw new NotFoundException("ESPN has no data at " + uri.getPath());
        }
        if (BUSY.contains(status)) {
            throw new TransientFailure("ESPN returned " + status, null);
        }
        if (status >= 400) {
            throw new UpstreamUnavailableException("ESPN returned " + status);
        }
        JsonNode body = json.readTree(response.getBody());
        if (body.isMissingNode()) {
            throw new UpstreamUnavailableException("ESPN returned nothing");
        }
        return body;
    }

    /** A failure that may be gone in a moment. */
    private static class TransientFailure extends UpstreamUnavailableException {
        TransientFailure(String message, @Nullable Throwable cause) {
            super(message, cause);
        }
    }
}
