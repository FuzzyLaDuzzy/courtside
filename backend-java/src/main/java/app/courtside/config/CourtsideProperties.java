package app.courtside.config;

import java.time.Duration;
import java.time.temporal.ChronoUnit;
import java.util.List;
import org.jspecify.annotations.Nullable;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.Name;
import org.springframework.boot.convert.DurationUnit;

/** Settings, with their defaults in application.yaml. */
@ConfigurationProperties("courtside")
public record CourtsideProperties(
        Espn espn,
        double httpTimeout,
        String userAgent,
        List<String> corsOrigins,
        Ttl ttl,
        @DurationUnit(ChronoUnit.SECONDS) Duration staleGrace,
        int cacheMaxEntries,
        Ai ai,
        Firebase firebase,
        @Nullable String clientIpHeader) {

    public CourtsideProperties {
        // The Python backend takes a JSON list, ["http://a", "http://b"]; Spring splits it at the commas.
        corsOrigins = corsOrigins.stream().map(origin -> origin.replaceAll("[\\[\\]\"\\s]", "")).toList();
    }

    public record Espn(String siteBase, String webBase, String coreBase) {}

    public record Ttl(
            @DurationUnit(ChronoUnit.SECONDS) Duration live,
            @DurationUnit(ChronoUnit.SECONDS) Duration upcoming,
            @Name("final") @DurationUnit(ChronoUnit.SECONDS) Duration finished,
            @DurationUnit(ChronoUnit.SECONDS) Duration standings,
            @DurationUnit(ChronoUnit.SECONDS) Duration season,
            @DurationUnit(ChronoUnit.SECONDS) Duration roster,
            @DurationUnit(ChronoUnit.SECONDS) Duration schedule,
            @DurationUnit(ChronoUnit.SECONDS) Duration gamelog,
            @DurationUnit(ChronoUnit.SECONDS) Duration search,
            @DurationUnit(ChronoUnit.SECONDS) Duration calendar,
            @DurationUnit(ChronoUnit.SECONDS) Duration teams,
            @DurationUnit(ChronoUnit.SECONDS) Duration history,
            @DurationUnit(ChronoUnit.SECONDS) Duration sim) {}

    /** @param timeout in seconds */
    public record Ai(
            @Nullable String provider,
            @Nullable String apiKey,
            @Nullable String baseUrl,
            @Nullable String model,
            double timeout,
            int askPerMinute,
            int askPerDay,
            int storyPerMinute,
            int storyPerDay) {}

    /**
     * @param key the service account's JSON file, which is a secret
     * @param web the web app's public settings, as JSON
     */
    public record Firebase(String baseUrl, @Nullable String key, @Nullable String web) {}
}
