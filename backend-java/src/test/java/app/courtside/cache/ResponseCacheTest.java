package app.courtside.cache;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import app.courtside.cache.Cached.Status;
import app.courtside.provider.NotFoundException;
import app.courtside.provider.UpstreamUnavailableException;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.Supplier;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;

class ResponseCacheTest {

    private final AtomicLong nanos = new AtomicLong();
    private final ResponseCache cache = cache(2048, Duration.ofDays(1));

    private ResponseCache cache(int maxEntries, Duration staleGrace) {
        return new ResponseCache(maxEntries, staleGrace, nanos::get);
    }

    private void pass(long seconds) {
        nanos.addAndGet(Duration.ofSeconds(seconds).toNanos());
    }

    private static Supplier<Fresh<String>> value(String value, long ttlSeconds) {
        return () -> new Fresh<>(value, Duration.ofSeconds(ttlSeconds));
    }

    private static Supplier<Fresh<String>> failure(RuntimeException failure) {
        return () -> {
            throw failure;
        };
    }

    private static Cached<String> cached(String value, Status status, long ttlSeconds) {
        return new Cached<>(value, status, Duration.ofSeconds(ttlSeconds));
    }

    @Test
    void missesThenHitsUntilTheEntryExpires() {
        assertThat(cache.get("k", value("v1", 30))).isEqualTo(cached("v1", Status.MISS, 30));
        pass(10);
        assertThat(cache.get("k", value("v2", 30))).isEqualTo(cached("v1", Status.HIT, 20));
        pass(25);
        assertThat(cache.get("k", value("v2", 30))).isEqualTo(cached("v2", Status.MISS, 30));
    }

    @Test
    void remainingLifetimeRoundsUpToAWholeSecond() {
        cache.get("k", value("v", 30));
        nanos.addAndGet(Duration.ofMillis(10_400).toNanos());
        assertThat(cache.get("k", value("v", 30)).maxAgeSeconds()).isEqualTo(20);
    }

    @Test
    void concurrentRequestsShareOneLoad() throws Exception {
        var loads = new AtomicInteger();
        var arrived = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        Supplier<Fresh<String>> slow = () -> {
            loads.incrementAndGet();
            arrived.countDown();
            await(release);
            return new Fresh<>("shared", Duration.ofSeconds(30));
        };
        List<Future<Cached<String>>> requests;
        try (var threads = Executors.newVirtualThreadPerTaskExecutor()) {
            requests = IntStream.range(0, 20).mapToObj(i -> threads.submit(() -> cache.get("k", slow))).toList();
            arrived.await();
            release.countDown();
        }
        assertThat(loads).hasValue(1);
        assertThat(requests).allSatisfy(request -> assertThat(request.resultNow().value()).isEqualTo("shared"));
    }

    @Test
    void requestsSharingAFailedLoadAllSeeTheOriginalFailure() throws Exception {
        var arrived = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        Supplier<Fresh<String>> failing = () -> {
            arrived.countDown();
            await(release);
            throw new UpstreamUnavailableException("down");
        };
        List<Future<Cached<String>>> requests;
        try (var threads = Executors.newVirtualThreadPerTaskExecutor()) {
            requests = IntStream.range(0, 5).mapToObj(i -> threads.submit(() -> cache.get("k", failing))).toList();
            arrived.await();
            release.countDown();
        }
        assertThat(requests)
                .allSatisfy(request ->
                        assertThat(request.exceptionNow()).isInstanceOf(UpstreamUnavailableException.class));
    }

    @Test
    void aLoadCanUseTheCacheItself() {
        Supplier<Fresh<String>> outer = () -> value("outer+" + cache.get("inner", value("inner", 30)).value(), 30).get();
        assertThat(cache.get("outer", outer).value()).isEqualTo("outer+inner");
    }

    @Test
    void servesTheExpiredValueWhenTheRefreshFails() {
        var cache = cache(2048, Duration.ofSeconds(600));
        cache.get("k", value("old", 30));
        pass(60);
        assertThat(cache.get("k", failure(new UpstreamUnavailableException("down"))))
                .isEqualTo(cached("old", Status.STALE, 0));
    }

    @Test
    void failsWhenThereIsNothingRecentEnoughToServe() {
        var cache = cache(2048, Duration.ofSeconds(60));
        var down = new UpstreamUnavailableException("down");
        assertThatThrownBy(() -> cache.get("cold", failure(down))).isSameAs(down);
        cache.get("k", value("old", 30));
        pass(30 + 61);
        assertThatThrownBy(() -> cache.get("k", failure(down))).isSameAs(down);
    }

    @Test
    void neverHidesNotFoundBehindAnExpiredValue() {
        cache.get("k", value("old", 1));
        pass(5);
        assertThatThrownBy(() -> cache.get("k", failure(new NotFoundException("gone"))))
                .isInstanceOf(NotFoundException.class);
        assertThat(cache.size()).isZero();
    }

    @Test
    void keepsNoMoreThanTheMaximum() {
        var cache = cache(2, Duration.ofDays(1));
        IntStream.range(0, 10).forEach(i -> cache.get("k" + i, value("v", 100)));
        assertThat(cache.size()).isEqualTo(2);
    }

    @Test
    void dropsEntriesTooOldToServeEvenStale() {
        var cache = cache(2048, Duration.ofSeconds(60));
        cache.get("old", value("v", 30));
        pass(30 + 60 + 2);
        cache.get("new", value("v", 30));
        assertThat(cache.size()).isEqualTo(1);
    }

    @Test
    void aMergedResponseIsAsOldAsItsWorstPart() {
        var fresh = cached("a", Status.HIT, 500);
        assertThat(Cached.merge("ab", List.of(fresh, cached("b", Status.MISS, 30)))).isEqualTo(cached("ab", Status.MISS, 30));
        assertThat(Cached.merge("ab", List.of(fresh, cached("b", Status.STALE, 0), cached("c", Status.MISS, 30))))
                .isEqualTo(cached("ab", Status.STALE, 0));
    }

    private static void await(CountDownLatch latch) {
        try {
            latch.await();
        } catch (InterruptedException e) {
            throw new IllegalStateException(e);
        }
    }
}
