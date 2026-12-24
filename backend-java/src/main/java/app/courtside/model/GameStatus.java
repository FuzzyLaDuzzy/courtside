package app.courtside.model;

import org.jspecify.annotations.Nullable;

public record GameStatus(
        GameState state,
        @Nullable GamePhase phase,
        int period,
        @Nullable String clock,
        @Nullable String detail,
        boolean completed) {

    /** Being played, or over. */
    public boolean started() {
        return state == GameState.IN || state == GameState.POST;
    }

    public GameStatus withPeriod(int newPeriod) {
        return new GameStatus(state, phase, newPeriod, clock, detail, completed);
    }
}
