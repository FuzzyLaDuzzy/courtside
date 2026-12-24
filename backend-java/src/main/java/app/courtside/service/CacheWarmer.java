package app.courtside.service;

import app.courtside.model.LeagueDay;
import java.time.Clock;
import java.time.Duration;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/**
 * Loads the slow data that everyone shares when the server starts, so the first visitor doesn't wait for it: one
 * thing at a time, to keep memory low. The server already answers while it does.
 */
@Component
@ConditionalOnProperty("courtside.warm-cache")
class CacheWarmer {

    private static final Logger log = LoggerFactory.getLogger(CacheWarmer.class);

    private final SimService sims;
    private final PlayerService players;
    private final TeamService teams;
    private final Clock clock;

    CacheWarmer(SimService sims, PlayerService players, TeamService teams, Clock clock) {
        this.sims = sims;
        this.players = players;
        this.teams = teams;
        this.clock = clock;
    }

    @EventListener(ApplicationReadyEvent.class)
    void warm() {
        load("season schedule", sims::season);
        load("player stats", () -> players.byTeam(LeagueDay.season(clock)));
        load("team list", teams::teams);
        load("standings", teams::standings);
    }

    private static void load(String name, Supplier<?> data) {
        long start = System.nanoTime();
        try {
            data.get();
            log.info("Cache warm-up: {} ready in {} ms", name, Duration.ofNanos(System.nanoTime() - start).toMillis());
        } catch (RuntimeException e) { // the first visitor waits, that's all
            log.warn("Cache warm-up: {} failed ({})", name, e.getClass().getSimpleName());
        }
    }
}
