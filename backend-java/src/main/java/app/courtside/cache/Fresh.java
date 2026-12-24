package app.courtside.cache;

import java.time.Duration;

/** What a loader brings back. It sets the lifetime because only the data tells: a live game, or a final one. */
public record Fresh<T>(T value, Duration ttl) {}
