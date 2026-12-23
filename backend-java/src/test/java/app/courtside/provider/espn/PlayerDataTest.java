package app.courtside.provider.espn;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

import app.courtside.model.LeagueLeaders.LeaderEntry;
import app.courtside.model.PlayerGame;
import app.courtside.model.PlayerGame.SeasonType;
import app.courtside.model.SimPlayer;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Players as the recordings don't have them. */
class PlayerDataTest {

    private static JsonNode json(String value) {
        return JsonMapper.shared().readTree(value);
    }

    @ParameterizedTest
    @ValueSource(strings = {
        "{}", "[]", "null", "\"oops\"",
        "{\"items\": [null, \"x\", {\"type\": \"player\"}, {\"id\": \"1\", \"type\": \"team\"}],"
                + " \"seasonTypes\": [{\"categories\": [{\"events\": [{\"eventId\": \"1\", \"stats\": []}]}]}],"
                + " \"leaders\": {\"categories\": [{\"name\": \"pointsPerGame\", \"leaders\": [null, {\"athlete\": {}}]}]},"
                + " \"categories\": [{\"name\": \"averages\", \"names\": [{}], \"statistics\": [{}]}], \"athletes\": [{}]}",
    })
    void garbageIsNothing(String raw) {
        assertThat(PlayerMapper.overview(json(raw), json(raw))).isNull();
        assertThat(PlayerMapper.games(json(raw))).isEmpty();
        assertThat(PlayerMapper.search(json(raw))).isEmpty();
        assertThat(LeadersMapper.leaders(json(raw)).categories()).isEmpty();
        assertThat(CareerMapper.career(json(raw)).seasons()).isEmpty();
        assertThat(CareerMapper.career(json(raw)).career()).isNull();
        assertThat(SeasonStatsMapper.playersByTeam(json(raw))).isEmpty();
    }

    @Test
    void aProfileWithAlmostNothing() {
        var overview = PlayerMapper.overview(
                json("{\"athlete\": {\"id\": \"9\", \"college\": \"Duke\", \"position\": {\"abbreviation\": \"NA\"},"
                        + " \"injuries\": [{\"status\": \"Out\", \"details\": {\"type\": \"Ankle\"}}]}, \"season\": {\"year\": 2027}}"),
                json("{\"statistics\": {\"names\": [\"avgPoints\"], \"splits\": [{\"displayName\": \"Career\", \"stats\": [\"12.5\"]}]}}"));
        assertThat(overview.profile().name()).isEqualTo("Unknown player");
        assertThat(overview.profile().college()).isEqualTo("Duke");
        assertThat(overview.profile().positionAbbr()).isNull();
        assertThat(overview.profile().injury()).isEqualTo("Out (Ankle)");
        assertThat(overview.season()).isEqualTo("2027");
        assertThat(overview.averages()).isNull();
        assertThat(overview.career().points()).isEqualTo(12.5);
    }

    private static String season(String name, String... eventIds) {
        return "{\"displayName\": \"%s\", \"categories\": [{\"events\": [%s]}]}".formatted(name, String.join(
                ",", java.util.stream.Stream.of(eventIds)
                        .map(id -> "{\"eventId\": \"%s\", \"stats\": [\"20\"]}".formatted(id)).toList()));
    }

    @Test
    void preseasonGamesOnlyShowWhenThereIsNothingElse() {
        String events = """
                "names": ["points"], "events": {
                  "1": {"gameDate": "2026-10-05T00:00Z", "atVs": "@", "homeTeamScore": "99", "awayTeamScore": "101", "gameResult": "W"},
                  "2": {"gameDate": "2026-10-25T00:00Z", "team": {"id": "18"}, "homeTeamId": "18", "homeTeamScore": "90", "awayTeamScore": "95", "gameResult": "?"},
                  "3": {"gameDate": "2026-10-27T00:00Z", "homeTeamScore": "80", "awayTeamScore": "81"}}""";
        var preseason = PlayerMapper.games(json("{\"seasonTypes\": [" + season("2026 Preseason", "1") + "], " + events + "}"));
        assertThat(preseason).singleElement().satisfies(game -> {
            assertThat(game.seasonType()).isEqualTo(SeasonType.PRESEASON);
            assertThat(game.home()).isFalse();
            assertThat(game.teamScore()).isEqualTo(101);
            assertThat(game.result()).isEqualTo(PlayerGame.Result.W);
        });
        var season = PlayerMapper.games(json("{\"seasonTypes\": ["
                + season("2026 Preseason", "1") + "," + season("2026-27 Regular Season", "2", "3", "2") + "], " + events + "}"));
        // Newest first. Nothing says whether they played game 3 at home, so its scores can't be told apart.
        assertThat(season).extracting(PlayerGame::id, PlayerGame::home, PlayerGame::teamScore, PlayerGame::result)
                .containsExactly(tuple("3", null, null, null), tuple("2", true, 90, null));
    }

    @Test
    void fractionsOfOneBecomePercentages() {
        var leaders = LeadersMapper.leaders(json("""
                {"leaders": {"categories": [
                  {"name": "3PointPct", "leaders": [
                    {"displayValue": "0.6", "value": 0.625, "athlete": {"id": "1"}},
                    {"athlete": {}},
                    {"displayValue": "48.8", "value": 48.75, "athlete": {"id": "2"}},
                    {"displayValue": "0.3", "value": 0.0025, "athlete": {"id": "3"}}]},
                  {"name": "pointsPerGame", "leaders": [{"displayValue": "31", "athlete": {"id": "1"}}]}]}}"""));
        assertThat(leaders.categories()).extracting(category -> category.key()).containsExactly("points", "tpPct");
        assertThat(leaders.categories().getFirst().leaders().getFirst().value()).isEqualTo(31);
        // 48.75 and 0.25 are halfway: to the even digit, as Python writes them.
        assertThat(leaders.categories().getLast().leaders())
                .extracting(LeaderEntry::rank, LeaderEntry::value, LeaderEntry::displayValue)
                .containsExactly(tuple(1, 62.5, "62.5"), tuple(3, 48.75, "48.8"), tuple(4, 0.25, "0.2"));
    }

    @Test
    void aSeasonSplitByATradeHasARowPerTeamAndATotal() {
        String row = "{\"season\": {\"year\": 2021, \"displayName\": \"2020-21\"}, \"teamSlug\": \"%s\", \"stats\": [\"%d\", \"7.1-14.7\"]}";
        var career = CareerMapper.career(json("""
                {"teams": {"houston-rockets": {"id": "10", "abbreviation": "HOU"}, "brooklyn-nets": {"id": "17", "abbreviation": "BKN"}},
                 "categories": [{"name": "averages", "names": ["gamesPlayed", "avgFieldGoalsMade-avgFieldGoalsAttempted"],
                   "statistics": [%s, %s, %s]}]}""".formatted(
                row.formatted("houston-rockets", 8), row.formatted("brooklyn-nets", 36), row.formatted("2020-21 Totals", 44))));
        assertThat(career.seasons())
                .extracting(line -> line.team() == null ? null : line.team().abbreviation(), line -> line.total(), line -> line.games(), line -> line.fga())
                .containsExactly(tuple("HOU", false, 8, 14.7), tuple("BKN", false, 36, 14.7), tuple(null, true, 44, 14.7));
        assertThat(career.line(2021, "17")).hasValueSatisfying(line -> assertThat(line.games()).isEqualTo(36));
        assertThat(career.line(2021, "99")).isEmpty();
        assertThat(career.line(2022, "17")).isEmpty();
    }

    @Test
    void aTradedPlayerIsListedWithEveryTeam() {
        var byTeam = SeasonStatsMapper.playersByTeam(json("""
                {"categories": [{"name": "general", "names": ["gamesPlayed", "avgMinutes"]}, {"name": "general"}],
                 "athletes": [
                   {"athlete": {"id": "2", "displayName": "Stayed Put", "teamId": "20", "teams": [{"id": "20"}]},
                    "categories": [{"name": "general", "values": [80, 30.0]}]},
                   {"athlete": {"id": "1", "displayName": "Moved", "teamId": "20", "teams": [{"id": "17"}, {"id": "20"}]},
                    "categories": [{"name": "general", "values": [65, 37.2]}, {"name": "general", "values": [1, 1]}]}]}"""));
        assertThat(byTeam.get("20"))
                .extracting(SimPlayer::id, SimPlayer::traded, SimPlayer::left, player -> player.averages().minutes())
                .containsExactly(tuple("1", true, false, 37.2), tuple("2", false, false, 30.0));
        assertThat(byTeam.get("17")).extracting(SimPlayer::id, SimPlayer::left).containsExactly(tuple("1", true));
    }
}
