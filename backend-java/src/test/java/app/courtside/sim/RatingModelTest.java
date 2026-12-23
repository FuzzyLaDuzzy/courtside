package app.courtside.sim;

import static app.courtside.sim.SimData.finished;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import app.courtside.model.SeasonGame;
import java.util.List;
import java.util.Map;
import java.util.stream.IntStream;
import org.assertj.core.data.Offset;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** The numbers are what the Python backend gives for the same games. */
class RatingModelTest {

    private static final Offset<Double> EXACT = within(1e-13);

    private static final List<SeasonGame> ROUND_ROBIN = List.of(
            finished("1", 0, "A", 110, "B", 100),
            finished("2", 1, "B", 100, "A", 104),
            finished("3", 2, "B", 108, "C", 100),
            finished("4", 3, "C", 102, "B", 100),
            finished("5", 4, "A", 120, "C", 100),
            finished("6", 5, "C", 101, "A", 105));

    private static RatingModel fitted(Map<String, Double> priors, List<SeasonGame> games) {
        var model = new RatingModel(List.of("A", "B", "C"), priors);
        games.forEach(model::add);
        model.refit(100);
        return model;
    }

    @Test
    void ratesMarginsAdjustedForOpponentsAndHomeCourt() {
        var model = fitted(Map.of(), ROUND_ROBIN);
        assertThat(model.rating("A")).isCloseTo(1.809523809523809, EXACT);
        assertThat(model.rating("B")).isCloseTo(-0.38095238095238093, EXACT);
        assertThat(model.rating("C")).isCloseTo(-1.4285714285714284, EXACT);
        assertThat(model.homeCourt()).isCloseTo(2.660377358490566, EXACT);
    }

    @Test
    void lastSeasonCountsAsAFewGames() {
        var model = fitted(Map.of("A", 4.0, "B", -4.0), ROUND_ROBIN);
        assertThat(model.rating("A")).isCloseTo(4.666666666666666, EXACT);
        assertThat(model.rating("B")).isCloseTo(-3.238095238095238, EXACT);
    }

    @Test
    void beforeAnyGameLastSeasonIsAllThereIs() {
        var model = fitted(Map.of("A", 4.0, "B", -4.0), List.of());
        assertThat(List.of(model.rating("A"), model.rating("B"), model.rating("C"))).containsExactly(4.0, -4.0, 0.0);
        assertThat(model.homeCourt()).isEqualTo(2.5);
    }

    @Test
    void enoughGamesOutweighLastSeason() {
        var blowouts = IntStream.range(0, 30).mapToObj(i -> finished("" + i, i, "B", 120, "A", 100)).toList();
        var model = fitted(Map.of("A", 4.0, "B", -4.0), blowouts);
        assertThat(model.rating("B")).isGreaterThan(model.rating("A"));
    }

    @Test
    void theMoreGamesTheSurerTheRating() {
        assertThat(fitted(Map.of(), List.of()).uncertainty("A")).isCloseTo(3.924283374069717, EXACT);
        assertThat(fitted(Map.of(), ROUND_ROBIN).uncertainty("A")).isCloseTo(3.359421718944242, EXACT);
    }

    /** The backtest adds a day at a time and goes on from the last ratings: that must end where a full fit does. */
    @Test
    void refittingALittleAtATimeEndsAtTheSameRatings() {
        var model = new RatingModel(List.of("A", "B", "C"), Map.of());
        ROUND_ROBIN.forEach(game -> {
            model.add(game);
            model.refit(12);
        });
        model.refit(12);
        assertThat(model.rating("A")).isCloseTo(fitted(Map.of(), ROUND_ROBIN).rating("A"), within(0.01));
    }

    @ParameterizedTest
    @CsvSource({
        "-9, 0.0", "-6, 9.865876449133282e-10", "-3, 0.0013498980316301035", "-0.5, 0.30853753872598694", "0, 0.5",
        "0.1, 0.539827837277029", "1, 0.8413447460685428", "1.96, 0.9750021048517796", "3, 0.9986501019683699",
        "6, 0.9999999990134123", "9, 1.0",
    })
    void theNormalDistributionIsPythons(double z, double expected) {
        assertThat(RatingModel.normalCdf(z)).isCloseTo(expected, within(1e-15));
    }
}
