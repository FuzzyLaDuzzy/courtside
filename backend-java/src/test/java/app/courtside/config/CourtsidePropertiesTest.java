package app.courtside.config;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.context.ConfigDataApplicationContextInitializer;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.SystemEnvironmentPropertySource;

/** The environment variables are the Python backend's: one .env works for either server. */
class CourtsidePropertiesTest {

    @Configuration
    @EnableConfigurationProperties(CourtsideProperties.class)
    static class Config {}

    private static CourtsideProperties load(Map<String, Object> environment) {
        var loaded = new CourtsideProperties[1];
        new ApplicationContextRunner()
                .withInitializer(new ConfigDataApplicationContextInitializer())
                .withInitializer(context -> context.getEnvironment()
                        .getPropertySources()
                        .addFirst(new SystemEnvironmentPropertySource("test-systemEnvironment", environment)))
                .withUserConfiguration(Config.class)
                .run(context -> loaded[0] = context.getBean(CourtsideProperties.class));
        return loaded[0];
    }

    @Test
    void hasTheSameDefaults() {
        var properties = load(Map.of());
        assertThat(properties.ttl().live()).isEqualTo(Duration.ofSeconds(30));
        assertThat(properties.ttl().finished()).isEqualTo(Duration.ofDays(1));
        assertThat(properties.ttl().gamelog()).isEqualTo(Duration.ofMinutes(30));
        assertThat(properties.ttl().sim()).isEqualTo(Duration.ofHours(1));
        assertThat(properties.ttl().history()).isEqualTo(Duration.ofDays(7));
        assertThat(properties.staleGrace()).isEqualTo(Duration.ofDays(1));
        assertThat(properties.corsOrigins())
                .containsExactly("http://localhost:5173", "http://127.0.0.1:5173", "http://localhost");
        assertThat(properties.ai()).isEqualTo(new CourtsideProperties.Ai(null, null, null, null, 30, 6, 200, 10, 500));
        assertThat(properties.clientIpHeader()).isNull();
    }

    @Test
    void readsTheSameEnvironmentVariables() {
        var properties = load(Map.of(
                "COURTSIDE_TTL_LIVE", "7",
                "COURTSIDE_TTL_FINAL", "8",
                "COURTSIDE_ESPN_SITE_BASE", "http://espn.test/site",
                "COURTSIDE_ESPN_CORE_BASE", "http://espn.test/core",
                "COURTSIDE_HTTP_TIMEOUT", "2.5",
                "COURTSIDE_STALE_GRACE", "9",
                "COURTSIDE_CACHE_MAX_ENTRIES", "10",
                "COURTSIDE_CORS_ORIGINS", "[\"http://localhost:8080\", \"https://example.org\"]"));
        assertThat(properties.ttl().live()).isEqualTo(Duration.ofSeconds(7));
        assertThat(properties.ttl().finished()).isEqualTo(Duration.ofSeconds(8));
        assertThat(properties.espn().siteBase()).isEqualTo("http://espn.test/site");
        assertThat(properties.espn().coreBase()).isEqualTo("http://espn.test/core");
        assertThat(properties.httpTimeout()).isEqualTo(2.5);
        assertThat(properties.staleGrace()).isEqualTo(Duration.ofSeconds(9));
        assertThat(properties.cacheMaxEntries()).isEqualTo(10);
        assertThat(properties.corsOrigins()).containsExactly("http://localhost:8080", "https://example.org");
    }

    @Test
    void readsTheSameEnvironmentVariablesForTheAi() {
        var properties = load(Map.of(
                "COURTSIDE_AI_PROVIDER", "gemini",
                "COURTSIDE_AI_API_KEY", "made-up-key",
                "COURTSIDE_AI_BASE_URL", "http://ai.test/v1",
                "COURTSIDE_AI_MODEL", "some-model",
                "COURTSIDE_AI_TIMEOUT", "2.5",
                "COURTSIDE_AI_ASK_PER_MINUTE", "1",
                "COURTSIDE_AI_ASK_PER_DAY", "2",
                "COURTSIDE_AI_STORY_PER_MINUTE", "3",
                "COURTSIDE_AI_STORY_PER_DAY", "4",
                "COURTSIDE_CLIENT_IP_HEADER", "CF-Connecting-IP"));
        assertThat(properties.ai()).isEqualTo(new CourtsideProperties.Ai(
                "gemini", "made-up-key", "http://ai.test/v1", "some-model", 2.5, 1, 2, 3, 4));
        assertThat(properties.clientIpHeader()).isEqualTo("CF-Connecting-IP");
    }
}
