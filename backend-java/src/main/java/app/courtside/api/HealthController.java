package app.courtside.api;

import app.courtside.cache.ResponseCache;
import app.courtside.provider.StatsProvider;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
class HealthController {

    /** @param fixtures whether the answers are recordings, for the browser tests; not yet here */
    record Health(String status, String provider, boolean fixtures, long cacheEntries) {}

    private final StatsProvider provider;
    private final ResponseCache cache;

    HealthController(StatsProvider provider, ResponseCache cache) {
        this.provider = provider;
        this.cache = cache;
    }

    @GetMapping("/api/health")
    Health health() {
        return new Health("ok", provider.name(), false, cache.size());
    }
}
