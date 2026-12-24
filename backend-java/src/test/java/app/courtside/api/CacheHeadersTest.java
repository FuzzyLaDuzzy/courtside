package app.courtside.api;

import static org.assertj.core.api.Assertions.assertThat;

import app.courtside.cache.Cached;
import app.courtside.cache.Cached.Status;
import java.time.Duration;
import org.junit.jupiter.api.Test;

class CacheHeadersTest {

    private static String cacheControl(Status status, Duration ttl) {
        return CacheHeaders.respond(new Cached<>("body", status, ttl)).getHeaders().getCacheControl();
    }

    @Test
    void browsersKeepAResponseForAnHourAtMost() {
        assertThat(cacheControl(Status.MISS, Duration.ofSeconds(30))).isEqualTo("public, max-age=30");
        assertThat(cacheControl(Status.HIT, Duration.ofDays(1))).isEqualTo("public, max-age=3600");
    }

    @Test
    void browsersAskAgainAfterAStaleOne() {
        assertThat(cacheControl(Status.STALE, Duration.ZERO)).isEqualTo("no-cache");
    }
}
