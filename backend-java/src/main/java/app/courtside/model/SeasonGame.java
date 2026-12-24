package app.courtside.model;

import java.time.Instant;
import org.jspecify.annotations.Nullable;

/**
 * One game as the simulations see it.
 *
 * @param home the id of the home team
 */
public record SeasonGame(
        String id,
        @Nullable Instant date,
        String home,
        String away,
        GameState state,
        @Nullable Integer homeScore,
        @Nullable Integer awayScore) {

    /** Finished, with a score. */
    public boolean over() {
        return state == GameState.POST && homeScore != null && awayScore != null;
    }

    /** By how much the home team won; negative when it lost. Only for a game that is {@link #over()}. */
    public int homeMargin() {
        if (homeScore == null || awayScore == null) {
            throw new IllegalStateException("Game " + id + " has no score");
        }
        return homeScore - awayScore;
    }

    public String winner() {
        return homeMargin() > 0 ? home : away;
    }

    public String loser() {
        return homeMargin() > 0 ? away : home;
    }

    /** The same game before it was played. */
    public SeasonGame unplayed() {
        return new SeasonGame(id, date, home, away, GameState.PRE, null, null);
    }
}
