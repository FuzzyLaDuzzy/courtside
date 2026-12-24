package app.courtside.ai;

import app.courtside.cache.ResponseCache;
import app.courtside.config.CourtsideProperties;
import app.courtside.service.GameService;
import app.courtside.service.PlayerService;
import app.courtside.service.TeamService;
import app.courtside.support.RateLimiter;
import com.github.benmanes.caffeine.cache.Ticker;
import java.time.Clock;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.client.RestClient;

@Configuration(proxyBeanMethods = false)
class AiConfig {

    @Bean
    AiService aiService(
            GameService games,
            TeamService teams,
            PlayerService players,
            ResponseCache cache,
            Clock clock,
            RestClient.Builder http,
            CourtsideProperties properties) {
        var ai = properties.ai();
        return new AiService(
                games,
                teams,
                players,
                cache,
                clock,
                OpenAiChat.create(ai, properties.userAgent(), http),
                new RateLimiter("questions", ai.askPerMinute(), ai.askPerDay(), clock, Ticker.systemTicker()),
                new RateLimiter("questions", ai.storyPerMinute(), ai.storyPerDay(), clock, Ticker.systemTicker()));
    }
}
