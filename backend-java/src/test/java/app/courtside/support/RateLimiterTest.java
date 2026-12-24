package app.courtside.support;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import java.time.Instant;
import java.util.Collections;
import java.util.concurrent.Callable;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class RateLimiterTest {

    private Instant now = Instant.parse("2026-11-29T12:00:00Z");
    private final Instant start = now;

    private RateLimiter limiter(int perMinute, int perDay) {
        return new RateLimiter("questions", perMinute, perDay, () -> now, () -> Duration.between(start, now).toNanos());
    }

    private void pass(Duration time) {
        now = now.plus(time);
    }

    private static void assertRefused(RateLimiter limiter, String visitor, int retryAfter) {
        assertThatThrownBy(() -> limiter.check(visitor))
                .isInstanceOfSatisfying(RateLimitedException.class, refused ->
                        assertThat(refused.retryAfterSeconds()).isEqualTo(retryAfter))
                .hasMessage("Too many questions; try again in " + retryAfter + "s");
    }

    @Test
    void theMinuteSlides() {
        var limiter = limiter(2, 100);
        limiter.check("a");
        pass(Duration.ofSeconds(20));
        limiter.check("a");
        pass(Duration.ofMillis(9_500));
        assertRefused(limiter, "a", 31); // 30.5 seconds until the first one is a minute old
        limiter.check("b"); // other visitors aren't affected

        pass(Duration.ofMillis(30_500));
        limiter.check("a"); // the first one no longer counts, and neither does the refused one
        assertRefused(limiter, "a", 20);
    }

    @Test
    void theWaitIsAtLeastASecond() {
        var limiter = limiter(1, 100);
        limiter.check("a");
        pass(Duration.ofSeconds(60).minusNanos(1));
        assertRefused(limiter, "a", 1);
    }

    @Test
    void theServerHasADailyLimitThatStartsAgainAtMidnightUtc() {
        var limiter = limiter(100, 2);
        limiter.check("a");
        limiter.check("b");
        assertRefused(limiter, "c", 3_600);
        pass(Duration.ofHours(12).minusSeconds(1));
        assertRefused(limiter, "c", 3_600);
        pass(Duration.ofSeconds(1));
        limiter.check("c");
        limiter.check("a");
        assertRefused(limiter, "b", 3_600);
    }

    @Test
    void oneVisitorGetsAFifthOfTheDayRoundedUp() {
        var limiter = limiter(100, 6);
        limiter.check("a");
        limiter.check("a");
        assertRefused(limiter, "a", 3_600);
        limiter.check("b"); // the rest of the day is still there for everyone else
    }

    @ParameterizedTest
    @CsvSource({
        "2001:db8:1:2::1, 2001:DB8:1:2:ffff::9, true",
        "2001:db8:1:2::1, 2001:db8:1:3::1, false",
        "198.51.100.7, 198.51.100.8, false",
        "::ffff:198.51.100.7, ::ffff:198.51.100.8, false", // IPv4, written as IPv6
        "::ffff:198.51.100.7, 198.51.100.7, true",
        "unknown, somebody, false", // not addresses
    })
    void anIpv6ConnectionIsOneVisitor(String one, String other, boolean same) {
        var limiter = limiter(1, 100);
        limiter.check(one);
        if (same) {
            assertRefused(limiter, other, 60);
        } else {
            limiter.check(other);
        }
    }

    @Test
    void midnightDoesNotShortenTheMinute() {
        var limiter = limiter(1, 100);
        pass(Duration.ofHours(12).minusSeconds(10));
        limiter.check("a");
        pass(Duration.ofSeconds(20));
        assertRefused(limiter, "a", 40);
    }

    /** Every request has its own thread here; in the Python backend they take turns on one. */
    @Test
    void countsRequestsThatArriveTogether() throws Exception {
        int visitorsAtOnce = 8;
        var together = new CyclicBarrier(visitorsAtOnce);
        try (var threads = Executors.newFixedThreadPool(visitorsAtOnce)) {
            for (int round = 0; round < 1_000; round++) { // it takes a few tries for two to collide
                var limiter = limiter(1, 100);
                Callable<Boolean> request = () -> {
                    together.await();
                    try {
                        limiter.check("a");
                        return true;
                    } catch (RateLimitedException refused) {
                        return false;
                    }
                };
                int allowed = 0;
                for (var answer : threads.invokeAll(Collections.nCopies(visitorsAtOnce, request))) {
                    allowed += answer.get() ? 1 : 0;
                }
                assertThat(allowed).isEqualTo(1);
            }
        }
    }
}
