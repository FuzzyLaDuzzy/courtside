package app.courtside.alerts;

import app.courtside.model.GamePhase;
import app.courtside.model.GameState;
import app.courtside.model.GameStatus;
import app.courtside.model.GameSummary;
import app.courtside.model.GameTeam;
import app.courtside.model.GameTeam.Side;
import app.courtside.model.TeamRef;
import java.util.List;
import org.jspecify.annotations.Nullable;

/** Lakers at Celtics, at any moment. */
final class Games {

    private Games() {}

    static GameSummary game(
            GameState state, @Nullable GamePhase phase, int period, @Nullable String clock,
            @Nullable Integer away, @Nullable Integer home) {
        return new GameSummary(
                "401",
                null,
                new GameStatus(state, phase, period, clock, null, state == GameState.POST),
                team("2", "BOS", Side.HOME, home),
                team("13", "LAL", Side.AWAY, away),
                null,
                null,
                null);
    }

    static GameSummary playing(int period, String clock, int away, int home) {
        return game(GameState.IN, null, period, clock, away, home);
    }

    static GameSummary before() {
        return game(GameState.PRE, null, 0, null, null, null);
    }

    static GameSummary halftime() {
        return game(GameState.IN, GamePhase.HALFTIME, 2, "0.0", 54, 60);
    }

    static GameSummary over() {
        return game(GameState.POST, null, 4, null, 112, 108);
    }

    private static GameTeam team(String id, String abbreviation, Side side, @Nullable Integer score) {
        var team = new TeamRef(id, abbreviation, abbreviation, abbreviation, null, null, null, null, null);
        return new GameTeam(team, side, score, null, null, List.of(), null);
    }
}
