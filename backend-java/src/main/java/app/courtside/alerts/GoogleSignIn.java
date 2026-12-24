package app.courtside.alerts;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.PrivateKey;
import java.security.Signature;
import java.security.spec.PKCS8EncodedKeySpec;
import java.time.Duration;
import java.time.Instant;
import java.time.InstantSource;
import java.util.Base64;
import java.util.Map;
import org.springframework.http.MediaType;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.PropertyNamingStrategies.SnakeCaseStrategy;
import tools.jackson.databind.annotation.JsonNaming;
import tools.jackson.databind.json.JsonMapper;

/**
 * Signs in to Google as a service account: a note signed with the account's key, exchanged for a token that is good
 * for an hour. Google's library does the same, but brings an HTTP client and a JSON parser of its own.
 *
 * @see <a href="https://developers.google.com/identity/protocols/oauth2/service-account">How Google describes it</a>
 */
final class GoogleSignIn {

    /** What's used of the JSON file Google gives for the account. */
    @JsonNaming(SnakeCaseStrategy.class)
    private record KeyFile(String projectId, String privateKeyId, String privateKey, String clientEmail, URI tokenUri) {}

    private static final String SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
    private static final Duration LIFETIME = Duration.ofHours(1); // the longest Google allows
    private static final Duration RENEW_BEFORE_THE_END = Duration.ofMinutes(5);

    private static final JsonMapper JSON =
            JsonMapper.builder().enable(DeserializationFeature.FAIL_ON_NULL_CREATOR_PROPERTIES).build();

    private final KeyFile account;
    private final PrivateKey key;
    private final RestClient http;
    private final InstantSource clock;

    private String token = "";
    private Instant renewAt = Instant.MIN;

    GoogleSignIn(String keyFile, RestClient http, InstantSource clock) {
        this.http = http;
        this.clock = clock;
        try {
            account = JSON.readValue(keyFile, KeyFile.class);
            byte[] der = Base64.getMimeDecoder().decode(account.privateKey().replaceAll("-----[A-Z ]+-----", ""));
            key = KeyFactory.getInstance("RSA").generatePrivate(new PKCS8EncodedKeySpec(der));
        } catch (JacksonException | GeneralSecurityException | IllegalArgumentException e) {
            // Without the cause: its message may quote the file, and this ends up in the log.
            throw new IllegalStateException("COURTSIDE_FIREBASE_KEY is not the JSON file of a service account");
        }
    }

    String project() {
        return account.projectId();
    }

    /** One at a time, so that requests that arrive together don't all sign in. */
    synchronized String token() {
        Instant now = clock.instant();
        if (!now.isBefore(renewAt)) {
            JsonNode answer = exchange(note(now));
            token = answer.path("access_token").asString();
            renewAt = now.plusSeconds(answer.path("expires_in").asLong(0)).minus(RENEW_BEFORE_THE_END);
        }
        return token;
    }

    /** A JSON Web Token (JWT). */
    private String note(Instant now) {
        String content = encode(Map.of("alg", "RS256", "typ", "JWT", "kid", account.privateKeyId()))
                + "."
                + encode(Map.of(
                        "iss", account.clientEmail(),
                        "scope", SCOPE,
                        "aud", account.tokenUri(),
                        "iat", now.getEpochSecond(),
                        "exp", now.plus(LIFETIME).getEpochSecond()));
        try {
            Signature rsa = Signature.getInstance("SHA256withRSA");
            rsa.initSign(key);
            rsa.update(content.getBytes(StandardCharsets.US_ASCII));
            return content + "." + encode(rsa.sign());
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("Could not sign in to Google", e);
        }
    }

    private static String encode(Map<String, Object> json) {
        return encode(JSON.writeValueAsBytes(json));
    }

    private static String encode(byte[] bytes) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private JsonNode exchange(String note) {
        var form = new LinkedMultiValueMap<String, String>();
        form.add("grant_type", "urn:ietf:params:oauth:grant-type:jwt-bearer");
        form.add("assertion", note);
        try {
            return http.post()
                    .uri(account.tokenUri())
                    .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                    .body(form)
                    .exchange((request, response) -> {
                        JsonNode answer = Firebase.json(response);
                        if (response.getStatusCode().isError() || !answer.path("access_token").isString()) {
                            throw Firebase.failure("Firebase sign-in failed (%s)",
                                    response, answer.path("error"));
                        }
                        return answer;
                    });
        } catch (ResourceAccessException e) {
            throw Firebase.unreachable(e);
        }
    }
}
