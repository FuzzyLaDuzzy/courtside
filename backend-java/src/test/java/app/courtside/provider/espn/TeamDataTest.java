package app.courtside.provider.espn;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

import app.courtside.model.GameSummary;
import app.courtside.model.RosterPlayer;
import app.courtside.model.StandingsEntry;
import app.courtside.model.TeamRef;
import java.util.List;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Teams and standings as the recordings don't have them. */
class TeamDataTest {

    private static JsonNode json(String value) {
        return JsonMapper.shared().readTree(value);
    }

    @ParameterizedTest
    @ValueSource(strings = {"{}", "[]", "null", "\"oops\"", "{\"children\": [null, 3], \"events\": [null, {}], \"sports\": [{}]}"})
    void garbageIsNothing(String raw) {
        assertThat(TeamMapper.teams(json(raw))).isEmpty();
        assertThat(TeamMapper.overview(json(raw), json(raw))).isNull();
        assertThat(TeamMapper.schedule(json(raw), json(raw))).isEmpty();
        assertThat(StandingsMapper.standings(json(raw)).conferences()).isEmpty();
        assertThat(CareerMapper.record(json(raw))).isNull();
    }

    @Test
    void allStarInactiveAndRepeatedTeamsAreLeftOut() {
        var teams = TeamMapper.teams(json("""
                {"sports": [{"leagues": [{"teams": [
                  {"team": {"id": "2", "displayName": "Boston Celtics"}},
                  {"team": {"id": "1", "displayName": "Atlanta Hawks"}},
                  {"team": {"id": "2", "displayName": "Boston again"}},
                  {"team": {"id": "31", "displayName": "Team East", "isAllStar": true}},
                  {"team": {"id": "32", "displayName": "Old Team", "isActive": false}}]}]}]}"""));
        assertThat(teams).extracting(TeamRef::displayName).containsExactly("Atlanta Hawks", "Boston Celtics");
    }

    @Test
    void theRostersStandingLineWinsOverTheTeams() {
        JsonNode team = json("{\"team\": {\"id\": \"1\", \"standingSummary\": \"5th in Eastern Conference Division\"}}");
        assertThat(TeamMapper.overview(team, json("{\"team\": {\"standingSummary\": \"2nd in Southeast Division\"}}")).standing())
                .isEqualTo("2nd in Southeast Division");
        var alone = TeamMapper.overview(team, json("{}"));
        assertThat(alone.standing()).isEqualTo("5th in Eastern Conference Division");
        assertThat(alone.coach()).isNull();
        assertThat(alone.record().overall()).isNull();
    }

    @Test
    void aRosterMayBeGroupedByPositionAndIsSortedByLastName() {
        var roster = TeamMapper.overview(json("{\"id\": \"1\"}"), json("""
                {"athletes": [
                  {"position": "guards", "items": [{"id": "1", "displayName": "Al Zed"}, {"id": "2", "displayName": "Bo Ash"}]},
                  {"items": [{"id": "3", "fullName": "Cy Moe", "injuries": [{"status": "Out"}], "experience": {"years": 4}}, {}]}]}"""))
                .roster();
        assertThat(roster).extracting(RosterPlayer::name, RosterPlayer::injury, RosterPlayer::experience)
                .containsExactly(tuple("Bo Ash", null, null), tuple("Cy Moe", "Out", 4), tuple("Al Zed", null, null));
    }

    @Test
    void aScheduleIsInDateOrderWithEachGameOnce() {
        String event = """
                {"id": "%s", "date": "%s", "competitions": [{"status": {"type": {"state": "pre"}}, "competitors": [
                  {"homeAway": "home", "team": {"id": "18"}}, {"homeAway": "away", "team": {"id": "14"}}]}]}""";
        var games = TeamMapper.schedule(
                json("{\"events\": [%s, %s]}".formatted(
                        event.formatted("2", "2027-01-02T00:00Z"), event.formatted("3", "2027-01-03T00:00Z"))),
                json("{\"events\": [%s, %s]}".formatted(
                        event.formatted("1", "2027-01-01T00:00Z"), event.formatted("3", "2027-01-04T00:00Z"))));
        assertThat(games).extracting(GameSummary::id).containsExactly("1", "2", "3");
        assertThat(games.getLast().date()).isEqualTo("2027-01-04T00:00:00Z"); // the later response is the newer one
    }

    private static StandingsEntry entry(String team, int wins, int losses, @Nullable Integer seed) {
        return new StandingsEntry(
                new TeamRef(team, team, team, team, null, null, null, null, null),
                seed, wins, losses, null, null, null, null, null, null, null, null, null, null);
    }

    @Test
    void withoutSeedsTheRecordDecides() {
        assertThat(StandingsMapper.rank(List.of(entry("B", 10, 10, null), entry("A", 15, 5, null), entry("C", 15, 6, null))))
                .extracting(entry -> entry.team().id(), StandingsEntry::winPct, StandingsEntry::gamesBehind)
                .containsExactly(tuple("A", 0.75, 0.0), tuple("C", 0.714, 0.5), tuple("B", 0.5, 5.0));
    }

    @Test
    void repeatedSeedsAreIgnoredAndRealOnesAreNot() {
        assertThat(StandingsMapper.rank(List.of(entry("X", 1, 9, 1), entry("Y", 9, 1, 1))))
                .extracting(entry -> entry.team().id()).containsExactly("Y", "X");
        // A division winner may be seeded above a better record: games behind count from the best one.
        assertThat(StandingsMapper.rank(List.of(entry("X", 9, 1, 2), entry("Y", 8, 2, 1), entry("Z", 0, 0, 3))))
                .extracting(entry -> entry.team().id(), StandingsEntry::winPct, StandingsEntry::gamesBehind)
                .containsExactly(tuple("Y", 0.8, 1.0), tuple("X", 0.9, 0.0), tuple("Z", null, 4.0));
    }

    @Test
    void anEntryFallsBackToTheDisplayedValue() {
        var entry = StandingsMapper.standings(json("""
                {"season": {"displayName": "2026-27"}, "children": [
                  {"name": "Western Conference"},
                  {"name": "Eastern Conference", "standings": {"entries": [null, {}, {"team": {"id": "1"}, "stats": [
                    {"name": "wins", "displayValue": "7"}, {"name": "differential", "displayValue": "+3.5"},
                    {"name": "clincher", "displayValue": "-"}, {"type": "streak", "summary": "W2"}]}]}}]}"""));
        assertThat(entry.season()).isEqualTo("2026-27");
        assertThat(entry.conferences()).extracting(conference -> conference.shortName()).containsExactly("Eastern", "Western");
        assertThat(entry.conferences().getFirst().entries()).singleElement().satisfies(row -> {
            assertThat(row.wins()).isEqualTo(7);
            assertThat(row.losses()).isZero();
            assertThat(row.differential()).isEqualTo(3.5);
            assertThat(row.clincher()).isNull();
            assertThat(row.streak()).isEqualTo("W2");
        });
    }
}
