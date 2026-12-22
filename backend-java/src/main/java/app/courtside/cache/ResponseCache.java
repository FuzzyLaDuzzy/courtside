package app.courtside.cache;

import app.courtside.cache.Cached.Status;
import app.courtside.provider.NotFoundException;
import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import com.github.benmanes.caffeine.cache.Expiry;
import com.github.benmanes.caffeine.cache.Ticker;
import java.time.Duration;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import java.util.function.Supplier;

/**
 * Caffeine keeps the entries; this adds the three things it doesn't do together:
 *
 * <ul>
 *   <li>an expired entry stays for a grace period and is served when refreshing it fails;
 *   <li>the caller learns whether it got a hit, a miss or a stale value, and for how long it's good;
 *   <li>requests for the same key share one load, and a load may use the cache itself (Caffeine's own
 *       {@code get(key, loader)} forbids that).
 * </ul>
 */
public class ResponseCache {

    private record Entry(Object value, Duration ttl, long expiresAt) {
        boolean freshAt(long now) {
            return expiresAt - now > 0;
        }
    }

    private final Cache<String, Entry> entries;
    private final ConcurrentMap<String, CompletableFuture<Entry>> loading = new ConcurrentHashMap<>();
    private final Duration staleGrace;
    private final Ticker ticker;

    public ResponseCache(int maxEntries, Duration staleGrace, Ticker ticker) {
        this.staleGrace = staleGrace;
        this.ticker = ticker;
        this.entries = Caffeine.newBuilder()
                .maximumSize(maxEntries)
                .expireAfter(Expiry.<String, Entry>writing((key, entry) -> entry.ttl().plus(staleGrace)))
                .ticker(ticker)
                .build();
    }

    public <T> Cached<T> get(String key, Supplier<Fresh<T>> loader) {
        long now = ticker.read();
        Entry entry = entries.getIfPresent(key);
        if (entry != null && entry.freshAt(now)) {
            return cached(entry, Status.HIT, Duration.ofNanos(entry.expiresAt() - now));
        }
        try {
            Entry loaded = loadOnce(key, loader);
            return cached(loaded, Status.MISS, loaded.ttl());
        } catch (NotFoundException gone) {
            entries.invalidate(key);
            throw gone;
        } catch (RuntimeException failure) {
            if (entry != null && now - entry.expiresAt() <= staleGrace.toNanos()) {
                return cached(entry, Status.STALE, Duration.ZERO);
            }
            throw failure;
        }
    }

    /** The first request for a key loads it, in its own thread; the others wait for that result. */
    private Entry loadOnce(String key, Supplier<? extends Fresh<?>> loader) {
        var mine = new CompletableFuture<Entry>();
        CompletableFuture<Entry> running = loading.putIfAbsent(key, mine);
        if (running != null) {
            return join(running);
        }
        try {
            // Another request may have finished loading it between our look at the entry and now.
            Entry entry = entries.getIfPresent(key);
            if (entry == null || !entry.freshAt(ticker.read())) {
                Fresh<?> fresh = loader.get();
                entry = new Entry(fresh.value(), fresh.ttl(), ticker.read() + fresh.ttl().toNanos());
                entries.put(key, entry);
            }
            mine.complete(entry);
            return entry;
        } catch (Throwable failure) {
            mine.completeExceptionally(failure);
            throw failure;
        } finally {
            loading.remove(key, mine);
        }
    }

    private static Entry join(CompletableFuture<Entry> running) {
        try {
            return running.join();
        } catch (CompletionException e) {
            if (e.getCause() instanceof RuntimeException cause) {
                throw cause;
            }
            throw e;
        }
    }

    @SuppressWarnings("unchecked") // a key always holds the same type: each belongs to one service method
    private static <T> Cached<T> cached(Entry entry, Status status, Duration ttl) {
        return new Cached<>((T) entry.value(), status, ttl);
    }

    public long size() {
        entries.cleanUp(); // drop what has expired, so the count is exact
        return entries.estimatedSize();
    }

    public void clear() {
        entries.invalidateAll();
    }
}
