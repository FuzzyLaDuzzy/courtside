package app.courtside.api;

import static com.github.tomakehurst.wiremock.client.WireMock.anyUrl;
import static com.github.tomakehurst.wiremock.client.WireMock.getRequestedFor;

import app.courtside.FakeEspn;
import app.courtside.cache.ResponseCache;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureRestTestClient;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.convention.TestBean;
import org.springframework.test.web.servlet.client.RestTestClient;
import org.springframework.test.web.servlet.client.RestTestClient.ResponseSpec;

/**
 * The whole server over HTTP, with WireMock as ESPN, on the day after most of its responses were recorded.
 * The subclasses share one running server.
 */
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
@AutoConfigureRestTestClient
abstract class ApiTest {

    private static final Clock CLOCK = Clock.fixed(Instant.parse("2026-11-28T17:00:00Z"), ZoneOffset.UTC);

    static final FakeEspn ESPN = new FakeEspn(0, CLOCK).start();

    @TestBean
    private Clock clock;

    static Clock clock() {
        return CLOCK;
    }

    @Autowired
    RestTestClient client;

    @Autowired
    private ResponseCache cache;

    @DynamicPropertySource
    static void espn(DynamicPropertyRegistry registry) {
        registry.add("courtside.espn.site-base", ESPN::siteBase);
        registry.add("courtside.espn.web-base", ESPN::webBase);
        registry.add("courtside.espn.core-base", ESPN::coreBase);
        registry.add("courtside.http-timeout", () -> "0.5");
    }

    @BeforeEach
    void startFresh() {
        ESPN.start();
        cache.clear();
    }

    ResponseSpec get(String path, Object... variables) {
        return client.get().uri(path, variables).exchange();
    }

    static void assertEspnWasAsked(int times) {
        ESPN.server().verify(times, getRequestedFor(anyUrl()));
    }
}
