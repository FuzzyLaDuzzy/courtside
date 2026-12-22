package app.courtside.provider.espn;

import static app.courtside.provider.espn.Json.text;
import static app.courtside.provider.espn.Json.whole;

import org.jspecify.annotations.Nullable;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.StringNode;

/**
 * When a play happened.
 *
 * @param period 1-4, then 5 and up in overtime; 0 when ESPN doesn't say
 * @param display "11:44" or, in the last minute, "45.2"
 */
record GameClock(int period, @Nullable String display) {

    static final int REGULATION_PERIODS = 4;

    private static final int REGULATION_SECONDS = 12 * 60;
    private static final int OVERTIME_SECONDS = 5 * 60;

    static GameClock of(JsonNode play) {
        return new GameClock(whole(play.path("period").path("number"), 0), text(play.path("clock").path("displayValue")));
    }

    /** Seconds left in the period. */
    @Nullable Double remaining() {
        if (display == null) {
            return null;
        }
        int colon = display.indexOf(':');
        Double seconds = Json.decimal(StringNode.valueOf(display.substring(colon + 1)));
        if (colon < 0 || seconds == null) {
            return seconds;
        }
        Double minutes = Json.decimal(StringNode.valueOf(display.substring(0, colon)));
        return minutes == null ? null : minutes * 60 + seconds;
    }

    /** Seconds of game time played, or null when the clock can't be read. */
    @Nullable Integer elapsed() {
        Double remaining = remaining();
        if (period < 1 || remaining == null) {
            return null;
        }
        int before = Math.min(period - 1, REGULATION_PERIODS) * REGULATION_SECONDS
                + Math.max(period - REGULATION_PERIODS - 1, 0) * OVERTIME_SECONDS;
        int length = period <= REGULATION_PERIODS ? REGULATION_SECONDS : OVERTIME_SECONDS;
        return (int) Math.rint(before + Math.max(0, length - remaining));
    }
}
