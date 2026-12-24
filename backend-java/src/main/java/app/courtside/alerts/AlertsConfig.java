package app.courtside.alerts;

import app.courtside.config.CourtsideProperties;
import app.courtside.model.FirebaseWeb;
import app.courtside.model.LeagueDay;
import app.courtside.service.GameService;
import app.courtside.support.RateLimiter;
import com.github.benmanes.caffeine.cache.Ticker;
import java.time.Clock;
import java.time.Duration;
import org.jspecify.annotations.Nullable;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestClient;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;

/** Without a key there is no Firebase and nothing to watch for. */
@Configuration(proxyBeanMethods = false)
class AlertsConfig {

    private static final String KEY = "courtside.firebase.key";

    // Bells turned on or off: per visitor, and for the whole server (one visitor: a fifth of it).
    private static final int CHANGES_PER_MINUTE = 60;
    private static final int CHANGES_PER_DAY = 10_000;

    @Bean
    @ConditionalOnProperty(KEY)
    Firebase firebase(CourtsideProperties properties, RestClient.Builder http, Clock clock) {
        var settings = properties.firebase();
        var timeout = Duration.ofMillis((long) (properties.httpTimeout() * 1_000));
        return Firebase.create(settings.key(), settings.baseUrl(), timeout, http, clock);
    }

    @Bean(initMethod = "start", destroyMethod = "stop")
    @ConditionalOnProperty(KEY)
    Watcher watcher(GameService games, Firebase firebase, CourtsideProperties properties, Clock clock) {
        var ttl = properties.ttl();
        return new Watcher(() -> games.scoreboard(LeagueDay.today(clock)), firebase::send, ttl.live(), ttl.upcoming());
    }

    @Bean
    AlertService alertService(@Nullable Firebase firebase, CourtsideProperties properties, Clock clock) {
        var changes = new RateLimiter("changes", CHANGES_PER_MINUTE, CHANGES_PER_DAY, clock, Ticker.systemTicker());
        return new AlertService(firebase, web(properties.firebase().web()), changes);
    }

    private static @Nullable FirebaseWeb web(@Nullable String json) {
        if (!StringUtils.hasText(json)) {
            return null;
        }
        try {
            return JsonMapper.builder()
                    .enable(DeserializationFeature.FAIL_ON_NULL_CREATOR_PROPERTIES)
                    .build()
                    .readValue(json, FirebaseWeb.class);
        } catch (JacksonException e) {
            throw new IllegalStateException(
                    "COURTSIDE_FIREBASE_WEB has to be JSON with apiKey, projectId, messagingSenderId, appId and vapidKey", e);
        }
    }
}
