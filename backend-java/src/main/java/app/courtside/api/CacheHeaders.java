package app.courtside.api;

import app.courtside.cache.Cached;
import app.courtside.cache.Cached.Status;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;

final class CacheHeaders {

    /** Browsers and the service worker may reuse a response at most this long, in seconds. */
    private static final long MAX_BROWSER_AGE = 3_600;

    private CacheHeaders() {}

    /** The value, with how it was found and how long the browser may keep it. */
    static <T> ResponseEntity<T> respond(Cached<T> cached) {
        return ResponseEntity.ok()
                .header("X-Cache", cached.status().name())
                .header(HttpHeaders.CACHE_CONTROL, cached.status() == Status.STALE
                        ? "no-cache"
                        : "public, max-age=" + Math.min(cached.maxAgeSeconds(), MAX_BROWSER_AGE))
                .body(cached.value());
    }
}
