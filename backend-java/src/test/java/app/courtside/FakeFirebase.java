package app.courtside;

import static com.github.tomakehurst.wiremock.client.WireMock.any;
import static com.github.tomakehurst.wiremock.client.WireMock.okJson;
import static com.github.tomakehurst.wiremock.client.WireMock.post;
import static com.github.tomakehurst.wiremock.client.WireMock.urlEqualTo;
import static com.github.tomakehurst.wiremock.client.WireMock.urlPathMatching;

import com.github.tomakehurst.wiremock.WireMockServer;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.NoSuchAlgorithmException;
import java.util.Base64;
import java.util.Map;
import tools.jackson.databind.json.JsonMapper;

/** Google's sign-in and Firebase, played by WireMock, for a project called "hoops". */
public final class FakeFirebase {

    public static final String MESSAGES = "/v1/projects/hoops/messages:send";
    public static final String DEVICES = "/v1/projects/hoops/registrations/";

    public static final KeyPair KEYS = keys();

    private FakeFirebase() {}

    /** The JSON file Firebase gives for a service account, but it signs in at this server. */
    public static String serviceAccount(WireMockServer server) {
        return JsonMapper.shared().writeValueAsString(Map.of(
                "type", "service_account",
                "project_id", "hoops",
                "private_key_id", "key-1",
                "private_key", privateKey(),
                "client_email", "server@hoops.example",
                "token_uri", server.baseUrl() + "/token"));
    }

    public static String privateKey() {
        String base64 = Base64.getMimeEncoder(64, new byte[] {'\n'}).encodeToString(KEYS.getPrivate().getEncoded());
        return "-----BEGIN PRIVATE KEY-----\n" + base64 + "\n-----END PRIVATE KEY-----\n";
    }

    public static void answerOn(WireMockServer server) {
        server.stubFor(post(urlEqualTo("/token")).willReturn(okJson("""
                {"access_token": "ya29.token", "expires_in": 3599, "token_type": "Bearer"}""")));
        server.stubFor(post(urlEqualTo(MESSAGES)).willReturn(okJson("{\"name\": \"projects/hoops/messages/1\"}")));
        server.stubFor(any(urlPathMatching(DEVICES + ".*")).willReturn(okJson("{}")));
    }

    private static KeyPair keys() {
        try {
            KeyPairGenerator rsa = KeyPairGenerator.getInstance("RSA");
            rsa.initialize(2_048);
            return rsa.generateKeyPair();
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
