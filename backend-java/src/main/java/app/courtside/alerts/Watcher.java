package app.courtside.alerts;

import app.courtside.alerts.Alert.Kind;
import app.courtside.cache.Cached;
import app.courtside.model.GameSummary;
import app.courtside.model.Scoreboard;
import java.time.Duration;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.function.BiConsumer;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** Watches today's games and sends each alert once. */
class Watcher {

    private static final Logger log = LoggerFactory.getLogger(Watcher.class);

    private final Supplier<Cached<Scoreboard>> today;
    private final BiConsumer<GameSummary, Alert> send;
    private final Duration live;
    private final Duration upcoming;

    private final Thread thread = Thread.ofVirtual().name("game-alerts").unstarted(this::watch);

    /**
     * Today's games and what has been sent for each. Kept in memory: after a restart the first look at a game only
     * notes where it stands, so nothing is sent twice.
     */
    private Map<String, Set<Kind>> sent = Map.of();

    /**
     * @param live how long to wait when the scoreboard can't say
     * @param upcoming the longest wait: once every game is over the scoreboard is good for a day, but tomorrow's games
     *     start sooner than that
     */
    Watcher(
            Supplier<Cached<Scoreboard>> today, BiConsumer<GameSummary, Alert> send, Duration live, Duration upcoming) {
        this.today = today;
        this.send = send;
        this.live = live;
        this.upcoming = upcoming;
    }

    Thread start() {
        thread.start();
        return thread;
    }

    void stop() {
        thread.interrupt();
    }

    private void watch() {
        try {
            while (true) {
                Thread.sleep(look());
            }
        } catch (InterruptedException e) {
            log.debug("Game alerts: the server is stopping");
        }
    }

    private Duration look() {
        try {
            return check();
        } catch (RuntimeException e) { // ESPN is down, most likely: the next look may work
            log.warn("Game alerts: could not look at the games ({})", e.getClass().getSimpleName());
            return live;
        }
    }

    /** Look at today's games, send what's new, and say how long to wait. */
    Duration check() {
        Cached<Scoreboard> board = today.get();
        var now = new HashMap<String, Set<Kind>>();
        for (GameSummary game : board.value().games()) {
            Set<Kind> done = sent.getOrDefault(game.id(), EnumSet.noneOf(Kind.class));
            now.put(game.id(), done);
            Alert alert = Alert.of(game);
            if (alert != null && !done.contains(alert.kind()) && (!sent.containsKey(game.id()) || send(game, alert))) {
                done.add(alert.kind());
            }
        }
        sent = now;
        if (board.ttl().isZero()) {
            return live;
        }
        return board.ttl().compareTo(upcoming) < 0 ? board.ttl() : upcoming;
    }

    /** False when it failed. It's still true at the next look, and then it's tried again. */
    private boolean send(GameSummary game, Alert alert) {
        try {
            send.accept(game, alert);
            log.info("Game alerts: {} sent for game {}", alert.kind(), game.id());
            return true;
        } catch (AlertsException e) {
            log.warn("Game alerts: {} of game {} not sent ({})", alert.kind(), game.id(), e.getMessage());
            return false;
        }
    }
}
