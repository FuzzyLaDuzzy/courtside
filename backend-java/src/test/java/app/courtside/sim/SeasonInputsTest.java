package app.courtside.sim;

import static app.courtside.sim.SimData.finished;
import static app.courtside.sim.SimData.team;
import static app.courtside.sim.SimData.unplayed;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import app.courtside.model.GameState;
import app.courtside.model.SeasonSimInput.SimGame;
import app.courtside.model.Standings;
import app.courtside.model.Standings.Conference;
import app.courtside.model.StandingsEntry;
import java.util.List;
import java.util.Map;
import java.util.stream.IntStream;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.Test;

/** What the golden files' real seasons don't have. */
class SeasonInputsTest {

    @Test
    void onlyResultsAndGamesStillToPlayCount() {
        var input = SeasonInputs.build(
                SimData.standings("A", "B"),
                List.of(
                        unplayed("5", 9, "A", "B", GameState.POSTPONED),
                        finished("1", 0, "A", 110, "B", 100),
                        finished("2", 1, "B", 90, "A", 95),
                        unplayed("3", 2, "A", "B", GameState.CANCELED),
                        unplayed("4", 3, "B", "A", GameState.PRE),
                        finished("6", 5, "A", 99, "TBD", 98)),
                SimData.OPENING_NIGHT,
                Map.of(),
                Map.of("A", "Atlantic"));
        assertThat(input.remaining()).extracting(SimGame::id).containsExactly("4", "5");
        assertThat(input.headToHead()).containsExactly(List.of(0, 2), List.of(0, 0));
        assertThat(input.teams().getFirst()).satisfies(team -> {
            assertThat(team.wins()).isEqualTo(2);
            assertThat(team.losses()).isZero();
            assertThat(team.pointDiff()).isEqualTo(15);
            assertThat(team.gamesLeft()).isEqualTo(2);
            assertThat(team.unscheduled()).isEqualTo(78); // of 82
            assertThat(team.division()).isEqualTo("Atlantic");
            assertThat(team.conference()).isEqualTo("East");
        });
        assertThat(input.teams().getLast().division()).isNull();
    }

    /** A postponed game may be listed twice, under its old id and a new one. */
    @Test
    void noFewerThanZeroGamesAreUnscheduled() {
        var games = IntStream.range(0, 83).mapToObj(i -> unplayed("" + i, i, "A", "B", GameState.PRE)).toList();
        var input = SeasonInputs.build(SimData.standings("A", "B"), games, SimData.OPENING_NIGHT, Map.of(), Map.of());
        assertThat(input.teams().getFirst().unscheduled()).isZero();
    }

    private static StandingsEntry entry(String id, @Nullable Double scored, @Nullable Double allowed, @Nullable Double margin) {
        return new StandingsEntry(
                team(id), null, 0, 0, null, null, null, null, null, null, scored, allowed, margin, null);
    }

    @Test
    void aMissingMarginComesFromThePoints() {
        var standings = new Standings(null, List.of(new Conference("1", "East", "East", List.of(
                entry("A", 110.0, 100.0, 9.5), entry("B", 110.0, 104.0, null), entry("C", 110.0, null, null)))));
        assertThat(SeasonInputs.pointMargins(standings)).isEqualTo(Map.of("A", 9.5, "B", 6.0));
    }

    @Test
    void teamsKeepPartOfLastSeasonsMarginAroundTheAverage() {
        assertThat(SeasonInputs.priors(Map.of())).isEmpty();
        assertThat(SeasonInputs.priors(Map.of("A", 5.0, "B", 3.0))).hasEntrySatisfying("A", prior ->
                assertThat(prior).isCloseTo(0.6, within(1e-15)));
    }
}
