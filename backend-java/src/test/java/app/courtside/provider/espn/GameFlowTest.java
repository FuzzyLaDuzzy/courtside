package app.courtside.provider.espn;

import static org.assertj.core.api.Assertions.assertThat;

import app.courtside.model.GameRating;
import app.courtside.model.GameState;
import app.courtside.model.GameStatus;
import app.courtside.model.GameSummary;
import app.courtside.model.GameTeam;
import app.courtside.model.TeamRef;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

/** The same made-up games as backend/tests/test_flow.py: endings the recordings don't have. */
class GameFlowTest {

    private static GameTeam team(String id, GameTeam.Side side, int score, int periods) {
        var ref = new TeamRef(id, id, id, id, null, null, null, null, null);
        return new GameTeam(ref, side, score, null, null, Collections.nCopies(periods, 25), null);
    }

    private static GameSummary game(GameState state, int home, int away, int period, String clock) {
        var status = new GameStatus(state, null, period, clock, null, state == GameState.POST);
        return new GameSummary("1", null, status,
                team("h", GameTeam.Side.HOME, home, period), team("a", GameTeam.Side.AWAY, away, period), null, null, null);
    }

    /** Plays that leave the score at home-away, one every 30 seconds of the first quarter. */
    private static GameFlow flow(GameSummary game, List<Double> homeChances, int[]... scores) {
        var plays = new ArrayList<String>();
        for (int i = 0; i < scores.length; i++) {
            int left = 720 - 30 * (i + 1);
            plays.add("""
                    {"id": "%d", "homeScore": %d, "awayScore": %d, "period": {"number": %d},
                     "clock": {"displayValue": "%d:%02d"}}"""
                    .formatted(i, scores[i][0], scores[i][1], game.status().period(), left / 60, left % 60));
        }
        var chances = new ArrayList<String>();
        for (int i = 0; i < homeChances.size(); i++) {
            chances.add("{\"playId\": \"%d\", \"homeWinPercentage\": %s}".formatted(i, homeChances.get(i)));
        }
        var raw = JsonMapper.shared().readTree("{\"plays\": " + plays + ", \"winprobability\": " + chances + "}");
        return GameFlow.of(raw, game);
    }

    @Test
    void aBigUnansweredStretchIsARun() {
        var runs = flow(game(GameState.POST, 12, 2, 1, null), List.of(),
                new int[][] {{0, 2}, {3, 2}, {6, 2}, {9, 2}, {12, 2}}).runs();
        assertThat(runs).singleElement().satisfies(run -> {
            assertThat(run.teamId()).isEqualTo("h");
            assertThat(run.points()).isEqualTo(12);
            assertThat(run.allowed()).isZero();
            assertThat(run.homeBefore()).isZero();
            assertThat(run.awayAfter()).isEqualTo(2);
            assertThat(run.ongoing()).isFalse();
        });
    }

    @Test
    void aLiveRunIsStillGoingUntilTheOtherTeamScores() {
        int[][] run = {{3, 0}, {6, 0}, {9, 0}};
        assertThat(flow(game(GameState.IN, 9, 0, 1, "10:30"), List.of(), run).runs().getLast().ongoing()).isTrue();
        assertThat(flow(game(GameState.IN, 9, 0, 1, "10:30"), List.of(), run).rating().currentRun()).isNotNull();
        int[][] answered = {{3, 0}, {6, 0}, {9, 0}, {9, 2}};
        assertThat(flow(game(GameState.IN, 9, 2, 1, "10:00"), List.of(), answered).runs().getLast().ongoing()).isFalse();
    }

    @Test
    void aFlatGameIsABlowoutAndAComebackCounts() {
        GameRating flat = flow(game(GameState.POST, 120, 90, 4, null), List.of(0.9, 0.91, 0.92)).rating();
        assertThat(flat.label()).isEqualTo("Blowout");
        assertThat(flat.tags()).isEmpty();

        GameRating comeback = flow(game(GameState.POST, 101, 100, 5, null), List.of(0.5, 0.05, 0.95, 0.4, 0.99)).rating();
        assertThat(comeback.tags()).containsExactly("Overtime", "Comeback", "Down to the wire");
        assertThat(comeback.winnerLowest()).isEqualTo(0.05);
    }

    @Test
    void aLiveGameSaysWhetherItIsCloseLateAndHasNoScoreYet() {
        assertThat(flow(game(GameState.IN, 100, 98, 4, "4:59"), List.of()).rating().closeLate()).isTrue();
        assertThat(flow(game(GameState.IN, 100, 98, 4, "5:01"), List.of()).rating().closeLate()).isFalse();
        assertThat(flow(game(GameState.IN, 100, 90, 4, "1:00"), List.of()).rating().closeLate()).isFalse();
        assertThat(flow(game(GameState.IN, 100, 98, 5, "3:00"), List.of()).rating().score()).isNull();
    }

    @Test
    void aGameThatHasNotStartedHasNoFlow() {
        var flow = flow(game(GameState.PRE, 0, 0, 0, null), List.of());
        assertThat(flow.rating()).isNull();
        assertThat(flow.runs()).isEmpty();
    }
}
