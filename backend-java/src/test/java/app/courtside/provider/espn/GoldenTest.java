package app.courtside.provider.espn;

import static org.assertj.core.api.Assertions.assertThat;

import app.courtside.FakeEspn;
import app.courtside.JsonDiff;
import app.courtside.model.Standings;
import java.nio.file.Path;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.json.JsonTest;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Every mapper must turn a recorded ESPN response into the JSON the Python backend makes of it. The
 * golden files are written by {@code backend/tests/espn_golden.py}; the web app's own mappers are held
 * to the same ones. {@code @JsonTest} gives this test the JSON settings the API runs with.
 */
@JsonTest
class GoldenTest {

    private static final Path GOLDEN = Path.of("..", "frontend", "src", "espn", "golden");

    @Autowired
    private JsonMapper json;

    @ParameterizedTest
    @ValueSource(strings = {
        "scoreboard_final", "scoreboard_live", "scoreboard_pre", "calendar", "game_final", "game_live", "game_pre",
        "teams", "team_overview", "team_schedule", "team_record", "standings", "leaders", "search",
        "player_overview", "player_gamelog", "career", "career_playoffs", "player_stats", "player_stats_2026",
    })
    void mapsEspnLikeThePythonBackend(String name) {
        JsonNode golden = json.readTree(GOLDEN.resolve(name + ".json").toFile());
        List<JsonNode> raws = golden.path("fixtures").valueStream()
                .map(fixture -> json.readTree(FakeEspn.FIXTURES.resolve(fixture.asString() + ".json").toFile()))
                .toList();
        JsonNode raw = raws.getFirst();

        Object mapped = switch (golden.path("mapper").asString()) {
            case "scoreboard" -> GameMapper.scoreboard(raw, day(golden));
            case "calendar" -> GameMapper.calendar(raw);
            case "game" -> SummaryMapper.game(raw);
            case "teams" -> TeamMapper.teams(raw);
            case "team_overview" -> TeamMapper.overview(raw, raws.getLast());
            case "schedule" -> TeamMapper.schedule(raw);
            case "record" -> CareerMapper.record(raw);
            case "standings" -> seasonAndConferences(StandingsMapper.standings(raw));
            case "leaders" -> LeadersMapper.leaders(raw);
            case "search" -> PlayerMapper.search(raw);
            case "player_overview" -> PlayerMapper.overview(raw, raws.getLast());
            case "gamelog" -> PlayerMapper.games(raw);
            case "career" -> CareerMapper.career(raw);
            case "player_stats" -> SeasonStatsMapper.playersByTeam(raw);
            default -> throw new IllegalArgumentException("No mapper for " + golden.path("mapper"));
        };

        JsonNode served = json.readTree(json.writeValueAsString(mapped));
        assertThat(JsonDiff.between(golden.path("output"), served)).isEmpty();
    }

    /** The Python mapper returns the two as a pair. */
    private static List<Object> seasonAndConferences(Standings standings) {
        return Arrays.asList(standings.season(), standings.conferences());
    }

    private static LocalDate day(JsonNode golden) {
        return LocalDate.parse(golden.path("args").path(0).asString(), DateTimeFormatter.BASIC_ISO_DATE);
    }
}
