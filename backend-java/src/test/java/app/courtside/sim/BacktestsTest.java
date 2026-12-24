package app.courtside.sim;

import static app.courtside.sim.SimData.finished;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import app.courtside.model.Backtest;
import app.courtside.model.Backtest.CalibrationBin;
import app.courtside.model.Backtest.Upset;
import app.courtside.model.PastSeason;
import app.courtside.model.SeasonGame;
import app.courtside.model.Standings;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.stream.IntStream;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

class BacktestsTest {

    private static final Standings TEAMS = SimData.standings("A", "B", "C", "D");

    private static Backtest replay(List<SeasonGame> regular, List<SeasonGame> postseason) {
        return Backtests.build(
                2026, new PastSeason(regular, postseason), TEAMS, Map.of(), Map.of(), SimData.OPENING_NIGHT);
    }

    /** A beats B by 40 every day, at home every other day. */
    private static List<SeasonGame> blowouts(int days) {
        return IntStream.range(0, days)
                .mapToObj(day -> day % 2 == 0
                        ? finished("" + day, day, "B", 90, "A", 130)
                        : finished("" + day, day, "A", 130, "B", 90))
                .toList();
    }

    /** The scores are what the Python backend gives for the same games. */
    @Test
    void aGameIsPredictedFromEarlierOnesOnly() {
        var games = replay(blowouts(20), List.of()).games();
        assertThat(games.games()).isEqualTo(20);
        assertThat(games.accuracy()).isEqualTo(0.9);
        assertThat(games.brier()).isCloseTo(0.11298903714382336, within(1e-12));
        assertThat(games.logLoss()).isCloseTo(0.3947758741142128, within(1e-12));
        assertThat(games.homeAccuracy()).isEqualTo(0.5);
        assertThat(games.calibration().stream().mapToInt(CalibrationBin::games).sum()).isEqualTo(20);
        assertThat(games.byMonth()).extracting(month -> month.month()).containsExactly("2025-10", "2025-11");
        assertThat(games.upsets()).extracting(Upset::gameId).containsExactly("0", "2");
        assertThat(games.upsets().getFirst()).satisfies(upset -> {
            assertThat(upset.favorite().id()).isEqualTo("B"); // home court was all there was to go by
            assertThat(upset.underdog().id()).isEqualTo("A");
            assertThat(upset.favoriteScore()).isEqualTo(90);
            assertThat(upset.underdogScore()).isEqualTo(130);
        });
    }

    @Test
    void aSecondGameOnTheSameDayDoesNotKnowAboutTheFirst() {
        var first = finished("1", 0, "B", 90, "A", 130);
        var second = finished("2", 0, "B", 90, "A", 130);
        assertThat(replay(List.of(first, second), List.of()).games().accuracy()).isZero();
    }

    @Test
    void checkpointsHideWhatHadNotHappenedYet() {
        var backtest = replay(blowouts(60), List.of()); // to December 20
        assertThat(backtest.season()).isEqualTo("2025-26");
        assertThat(backtest.checkpoints()).extracting(checkpoint -> checkpoint.label())
                .containsExactly("Dec 1", "Jan 1", "Feb 1", "Mar 1");
        assertThat(backtest.checkpoints().getFirst()).satisfies(checkpoint -> {
            assertThat(checkpoint.date()).isEqualTo(LocalDate.of(2025, 12, 1));
            assertThat(checkpoint.input().updated()).isEqualTo("2025-12-01T12:00:00Z");
            assertThat(checkpoint.input().teams().getFirst().wins()).isEqualTo(40); // October 22 to November 30
            assertThat(checkpoint.input().remaining()).hasSize(20);
        });
        assertThat(backtest.checkpoints().getLast().input().remaining()).isEmpty();
    }

    @Test
    void sixteenPlayoffWinsAreATitle() {
        var playoffs = Stream.concat(
                        IntStream.range(0, 16).mapToObj(i -> finished("a" + i, 200 + i, "A", 100, "C", 90)),
                        IntStream.range(0, 12).mapToObj(i -> finished("c" + i, 180 + i, "D", 90, "C", 100)))
                .toList();
        var outcome = replay(List.of(finished("1", 0, "A", 100, "B", 90), finished("2", 1, "B", 100, "A", 90)), playoffs)
                .outcome();
        assertThat(outcome.champion()).isEqualTo("A");
        assertThat(outcome.finalists()).containsExactly("A", "C");
        assertThat(outcome.playoffs()).containsExactly("A", "C", "D");
        assertThat(outcome.wins()).isEqualTo(Map.of("A", 1, "B", 1));
    }

    @Test
    void aSeasonWithoutResultsScoresNothing() {
        var backtest = replay(List.of(), List.of());
        assertThat(backtest.games().games()).isZero();
        assertThat(backtest.games().brier()).isZero();
        assertThat(backtest.outcome().champion()).isNull();
    }
}
