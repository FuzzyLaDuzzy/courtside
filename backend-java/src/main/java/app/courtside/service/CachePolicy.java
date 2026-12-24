package app.courtside.service;

import app.courtside.config.CourtsideProperties;
import app.courtside.model.GameState;
import app.courtside.model.GameStatus;
import app.courtside.model.GameSummary;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.stream.Stream;
import org.jspecify.annotations.Nullable;

/** How long a game may be reused: seconds while it's live, a day once it's over. */
class CachePolicy {

    /** Poll at live speed from this long before tip-off. */
    private static final Duration TIP_OFF_WINDOW = Duration.ofMinutes(15);

    private final CourtsideProperties.Ttl ttl;
    private final Clock clock;

    CachePolicy(CourtsideProperties.Ttl ttl, Clock clock) {
        this.ttl = ttl;
        this.clock = clock;
    }

    Duration game(GameStatus status, @Nullable Instant tipOff) {
        return switch (status.state()) {
            case IN -> ttl.live();
            case POST, CANCELED -> ttl.finished();
            case POSTPONED -> ttl.upcoming();
            case PRE -> tipOff == null ? ttl.upcoming() : untilTheWindowOpens(tipOff);
        };
    }

    /** The most urgent of the games. */
    Duration games(Collection<GameSummary> games) {
        return games.stream()
                .map(game -> game(game.status(), game.date()))
                .min(Comparator.naturalOrder())
                .orElse(ttl.upcoming());
    }

    /** A team's season: as urgent as its live or next game, but never kept longer than schedules are. */
    Duration schedule(List<GameSummary> games) {
        Stream<GameSummary> live = games.stream().filter(game -> game.status().state() == GameState.IN);
        Stream<GameSummary> next = games.stream().filter(game -> game.status().state() == GameState.PRE).limit(1);
        return Stream.concat(live, next)
                .map(game -> game(game.status(), game.date()))
                .reduce(ttl.schedule(), (one, other) -> one.compareTo(other) <= 0 ? one : other);
    }

    /** Expire right as the tip-off window opens: no sooner than a live game, no later than an upcoming one. */
    private Duration untilTheWindowOpens(Instant tipOff) {
        Duration left = Duration.between(clock.instant(), tipOff).minus(TIP_OFF_WINDOW).truncatedTo(ChronoUnit.SECONDS);
        if (left.compareTo(ttl.live()) < 0) {
            return ttl.live();
        }
        return left.compareTo(ttl.upcoming()) < 0 ? left : ttl.upcoming();
    }
}
