package app.courtside.alerts;

import app.courtside.model.GamePhase;
import app.courtside.model.GameState;
import app.courtside.model.GameStatus;
import app.courtside.model.GameSummary;
import app.courtside.model.GameTeam;
import java.time.Duration;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.jspecify.annotations.Nullable;

/** A notification about a game. */
record Alert(Kind kind, String title, String text) {

    enum Kind {
        START(Duration.ofMinutes(10)),
        HALFTIME(Duration.ofMinutes(15)),
        CLOSE(Duration.ofMinutes(5)),
        FINAL(Duration.ofHours(12));

        private final Duration ttl;

        Kind(Duration ttl) {
            this.ttl = ttl;
        }

        /** How long it's still worth delivering to a phone that was off. */
        Duration ttl() {
            return ttl;
        }
    }

    private static final int CLOSE_SECONDS = 5 * 60;
    private static final int CLOSE_POINTS = 5;

    /** "2:41" or, in the last minute, "45.2". */
    private static final Pattern CLOCK = Pattern.compile("(?:(\\d{1,2}):)?(\\d{1,2})(?:\\.\\d+)?");

    /**
     * The alert a game is in right now, if any. One reading is enough: news that has passed stops being true, so
     * after an ESPN outage nobody gets "Tip-off" in the 3rd quarter. Sending each once is the {@link Watcher}'s job.
     */
    static @Nullable Alert of(GameSummary game) {
        GameStatus status = game.status();
        String awayTeam = game.away().team().abbreviation();
        String homeTeam = game.home().team().abbreviation();
        int away = score(game.away());
        int home = score(game.home());
        String score = awayTeam + " " + away + "–" + home + " " + homeTeam;
        if (status.state() == GameState.POST) {
            return new Alert(Kind.FINAL, score, status.period() > 4 ? "Final, " + overtime(status.period()) : "Final");
        }
        if (status.state() != GameState.IN) {
            return null;
        }
        if (status.phase() == GamePhase.HALFTIME) {
            return new Alert(Kind.HALFTIME, score, "Halftime");
        }
        if (status.period() <= 1) {
            return new Alert(Kind.START, awayTeam + " @ " + homeTeam, "Tip-off");
        }
        if (status.period() < 4 || Math.abs(away - home) > CLOSE_POINTS) {
            return null;
        }
        boolean tied = away == home;
        String text = tied && status.phase() == GamePhase.END_PERIOD ? "Heading to overtime" : timeLeft(status);
        return text == null ? null : new Alert(Kind.CLOSE, score, text);
    }

    /** "2:41 left in the 4th", once there's little enough left. */
    private static @Nullable String timeLeft(GameStatus status) {
        Matcher clock = CLOCK.matcher(status.clock() == null ? "" : status.clock());
        if (!clock.matches()) {
            return null;
        }
        int minutes = clock.group(1) == null ? 0 : Integer.parseInt(clock.group(1));
        int seconds = minutes * 60 + Integer.parseInt(clock.group(2));
        if (seconds == 0 || seconds > CLOSE_SECONDS) {
            return null;
        }
        String period = switch (status.period()) {
            case 4 -> "the 4th";
            case 5 -> "overtime";
            default -> overtime(status.period());
        };
        return "%d:%02d left in %s".formatted(seconds / 60, seconds % 60, period);
    }

    private static String overtime(int period) {
        return period == 5 ? "OT" : (period - 4) + "OT";
    }

    private static int score(GameTeam team) {
        return team.score() == null ? 0 : team.score();
    }
}
