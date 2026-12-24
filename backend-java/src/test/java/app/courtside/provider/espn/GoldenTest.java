package app.courtside.provider.espn;

import static org.assertj.core.api.Assertions.assertThat;

import app.courtside.FakeEspn;
import app.courtside.JsonDiff;
import java.nio.file.Path;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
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
    })
    void mapsEspnLikeThePythonBackend(String name) {
        JsonNode golden = json.readTree(GOLDEN.resolve(name + ".json").toFile());
        JsonNode raw = json.readTree(
                FakeEspn.FIXTURES.resolve(golden.path("fixtures").path(0).asString() + ".json").toFile());

        Object mapped = switch (golden.path("mapper").asString()) {
            case "scoreboard" -> GameMapper.scoreboard(raw, day(golden));
            case "calendar" -> GameMapper.calendar(raw);
            case "game" -> SummaryMapper.game(raw);
            default -> throw new IllegalArgumentException("No mapper for " + golden.path("mapper"));
        };

        JsonNode served = json.readTree(json.writeValueAsString(mapped));
        assertThat(JsonDiff.between(golden.path("output"), served)).isEmpty();
    }

    private static LocalDate day(JsonNode golden) {
        return LocalDate.parse(golden.path("args").path(0).asString(), DateTimeFormatter.BASIC_ISO_DATE);
    }
}
