package app.courtside.sim;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.tuple;

import app.courtside.model.Matchup;
import app.courtside.model.RosterPlayer;
import app.courtside.model.SimPlayer;
import app.courtside.model.SimPlayer.Averages;
import app.courtside.model.TeamRates;
import app.courtside.model.TeamStats;
import app.courtside.provider.NotFoundException;
import java.util.List;
import java.util.Map;
import java.util.stream.IntStream;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

class MatchupsTest {

    private static SimPlayer player(String id, int games, double minutes) {
        var averages = new Averages(games, minutes, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
        return new SimPlayer(id, id, id, null, null, averages, null, false, false);
    }

    private static TeamStats stats(int games, double points) {
        var rates = new TeamRates(games, points, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
        return new TeamStats(rates, rates);
    }

    private static Matchup matchup(List<SimPlayer> players, List<RosterPlayer> roster) {
        return Matchups.build(
                "A",
                "B",
                List.of(SimData.team("A"), SimData.team("B"), SimData.team("C")),
                Map.of("A", stats(10, 110), "B", stats(13, 101), "D", stats(0, 0)),
                Map.of("A", players),
                SimData.standings("A"),
                Map.of("A", roster));
    }

    @Test
    void theRotationIsWhoeverHasPlayedMostWithTodaysInjuries() {
        var hurt = new RosterPlayer("star", "star", null, null, null, null, null, null, null, null, "Day-To-Day");
        var players = Stream.concat(
                        Stream.of(player("unused", 0, 0), player("gone", 30, 36).asLeft(), player("star", 10, 34)),
                        IntStream.range(0, 20).mapToObj(i -> player("bench" + i, 5, 20 - i)))
                .toList();
        assertThat(matchup(players, List.of(hurt)).away().players())
                .hasSize(13)
                .extracting(SimPlayer::id, SimPlayer::injury)
                .startsWith(tuple("star", "Day-To-Day"), tuple("bench0", null))
                .doesNotContain(tuple("gone", null), tuple("unused", null));
    }

    @Test
    void theLeagueAverageLeavesOutTeamsThatHaveNotPlayed() {
        var matchup = matchup(List.of(), List.of());
        assertThat(matchup.league().points()).isEqualTo(105.5);
        assertThat(matchup.league().games()).isEqualTo(12); // 11.5, to the even number
        assertThat(matchup.away().record()).isEqualTo("0-0");
        assertThat(matchup.home().record()).isNull(); // not in the standings
        assertThat(matchup.home().players()).isEmpty();
    }

    @Test
    void aTeamWithoutStatsOrThatDoesNotExistIsNotFound() {
        var teams = List.of(SimData.team("A"), SimData.team("C"));
        var stats = Map.of("A", stats(10, 110), "B", stats(10, 110));
        for (String home : List.of("B", "C")) { // no such team; no stats
            assertThatThrownBy(() -> Matchups.build(
                            "A", home, teams, stats, Map.of(), SimData.standings("A"), Map.of()))
                    .isInstanceOf(NotFoundException.class);
        }
    }
}
