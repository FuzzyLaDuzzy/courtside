package app.courtside.cache;

import java.time.Duration;
import java.util.Collection;
import java.util.Comparator;

/** @param ttl how much longer the value may be reused */
public record Cached<T>(T value, Status status, Duration ttl) {

    /** From best to worst. */
    public enum Status {
        HIT,
        MISS,
        STALE
    }

    /** A value made of several cached parts: the worst status and the shortest lifetime among them. */
    public static <T> Cached<T> merge(T value, Collection<? extends Cached<?>> parts) {
        return new Cached<>(
                value,
                parts.stream().map(Cached::status).max(Comparator.naturalOrder()).orElseThrow(),
                parts.stream().map(Cached::ttl).min(Comparator.naturalOrder()).orElseThrow());
    }

    /** The lifetime in whole seconds, rounded up. */
    public long maxAgeSeconds() {
        return Math.ceilDiv(ttl.toMillis(), 1_000);
    }
}
