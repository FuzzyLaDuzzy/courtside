package app.courtside.config;

import app.courtside.cache.ResponseCache;
import com.github.benmanes.caffeine.cache.Ticker;
import java.time.Clock;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration(proxyBeanMethods = false)
class AppConfig {

    @Bean
    Clock clock() {
        return Clock.systemUTC();
    }

    @Bean
    ResponseCache responseCache(CourtsideProperties properties) {
        return new ResponseCache(properties.cacheMaxEntries(), properties.staleGrace(), Ticker.systemTicker());
    }
}
