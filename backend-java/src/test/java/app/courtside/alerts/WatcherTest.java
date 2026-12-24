package app.courtside.alerts;

import static app.courtside.alerts.Games.before;
import static app.courtside.alerts.Games.halftime;
import static app.courtside.alerts.Games.over;
import static app.courtside.alerts.Games.playing;
import static org.assertj.core.api.Assertions.assertThat;

import app.courtside.alerts.Alert.Kind;
import app.courtside.cache.Cached;
import app.courtside.cache.Cached.Status;
import app.courtside.model.GameSummary;
import app.courtside.model.Scoreboard;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.stream.LongStream;
import org.junit.jupiter.api.Test;

class WatcherTest {

    private static final Duration LIVE = Duration.ofSeconds(30);
    private static final Duration UPCOMING = Duration.ofMinutes(10);

    private final List<Kind> sent = new ArrayList<>();
    private List<GameSummary> games = List.of();
    private Duration ttl = LIVE;
    private boolean firebaseIsDown;

    private final Watcher watcher = new Watcher(this::scoreboard, this::send, LIVE, UPCOMING);

    private Cached<Scoreboard> scoreboard() {
        return new Cached<>(new Scoreboard("20261225", games), Status.MISS, ttl);
    }

    private void send(GameSummary game, Alert alert) {
        if (firebaseIsDown) {
            throw new AlertsException("down");
        }
        sent.add(alert.kind());
    }

    private void see(GameSummary... readings) {
        for (GameSummary reading : readings) {
            games = List.of(reading);
            watcher.check();
        }
    }

    @Test
    void eachAlertGoesOutOnce() {
        var close = playing(4, "2:41", 104, 102);
        var apart = playing(4, "1:30", 110, 102);
        see(before(), playing(1, "12:00", 0, 0), playing(1, "9:00", 8, 5), halftime(), halftime(), close, apart, close);
        see(over(), playing(4, "0.0", 112, 108), over()); // a correction
        assertThat(sent).containsExactly(Kind.START, Kind.HALFTIME, Kind.CLOSE, Kind.FINAL);
    }

    @Test
    void aRestartRepeatsNothing() {
        see(halftime(), halftime(), over());
        assertThat(sent).containsExactly(Kind.FINAL);
    }

    @Test
    void anOutageBringsNoOldNews() {
        see(before(), playing(3, "6:00", 70, 71));
        assertThat(sent).isEmpty();
    }

    @Test
    void anAlertThatFailedIsTriedAgain() {
        var tipOff = playing(1, "12:00", 0, 0);
        see(before());
        firebaseIsDown = true;
        see(tipOff);
        firebaseIsDown = false;
        see(tipOff, tipOff);
        assertThat(sent).containsExactly(Kind.START);
    }

    /** A day: every game is over, but tomorrow's start sooner. Nothing: ESPN is down, and this is an old answer. */
    @Test
    void itLooksAgainWhenTheScoreboardExpiresAndNeverMuchLater() {
        assertThat(LongStream.of(12, 300, 86_400, 0).mapToObj(seconds -> {
            ttl = Duration.ofSeconds(seconds);
            return watcher.check().toSeconds();
        })).containsExactly(12L, 300L, 600L, 30L);
    }

    @Test
    void theWatchGoesOnAfterAnErrorUntilTheServerStops() throws InterruptedException {
        var looks = new CountDownLatch(3);
        var failing = new Watcher(
                () -> {
                    looks.countDown();
                    throw new IllegalStateException("ESPN is down");
                },
                this::send,
                Duration.ofMillis(1),
                UPCOMING);
        Thread thread = failing.start();
        assertThat(looks.await(10, TimeUnit.SECONDS)).isTrue();
        failing.stop();
        assertThat(thread.join(Duration.ofSeconds(10))).isTrue();
    }
}
