package app.courtside.alerts;

import static app.courtside.alerts.Games.game;
import static org.assertj.core.api.Assertions.assertThat;

import app.courtside.alerts.Alert.Kind;
import app.courtside.model.GamePhase;
import app.courtside.model.GameState;
import java.time.Duration;
import java.util.Arrays;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class AlertTest {

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
        "IN   |            | 1 | 12:00 | 0   | 0   | START    | LAL @ BOS       | Tip-off",
        "IN   |            | 1 | 5:42  | 11  | 9   | START    | LAL @ BOS       | Tip-off",
        "IN   | HALFTIME   | 2 | 0.0   | 54  | 60  | HALFTIME | LAL 54–60 BOS   | Halftime",
        "IN   |            | 4 | 2:41  | 104 | 102 | CLOSE    | LAL 104–102 BOS | 2:41 left in the 4th",
        "IN   |            | 4 | 5:00  | 100 | 95  | CLOSE    | LAL 100–95 BOS  | 5:00 left in the 4th",
        "IN   |            | 4 | 45.2  | 104 | 104 | CLOSE    | LAL 104–104 BOS | 0:45 left in the 4th",
        "IN   |            | 5 | 1:07  | 110 | 112 | CLOSE    | LAL 110–112 BOS | 1:07 left in overtime",
        "IN   |            | 6 | 4:00  | 120 | 120 | CLOSE    | LAL 120–120 BOS | 4:00 left in 2OT",
        "IN   | END_PERIOD | 4 | 0.0   | 110 | 110 | CLOSE    | LAL 110–110 BOS | Heading to overtime",
        "POST |            | 4 |       | 112 | 108 | FINAL    | LAL 112–108 BOS | Final",
        "POST |            | 5 |       | 118 | 116 | FINAL    | LAL 118–116 BOS | Final, OT",
        "POST |            | 6 |       | 128 | 131 | FINAL    | LAL 128–131 BOS | Final, 2OT",
    })
    void theAlertAGameIsIn(
            GameState state, GamePhase phase, int period, String clock, int away, int home,
            Kind kind, String title, String text) {
        assertThat(Alert.of(game(state, phase, period, clock, away, home))).isEqualTo(new Alert(kind, title, text));
    }

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
        "PRE       | 0 |      |     |    ",
        "POSTPONED | 0 |      |     |    ",
        "CANCELED  | 0 |      |     |    ",
        "IN        | 2 | 6:10 | 40  | 41 ",
        "IN        | 3 | 0:20 | 80  | 80 ",
        "IN        | 4 | 5:01 | 100 | 100",
        "IN        | 4 | 2:41 | 108 | 102",
        "IN        | 4 | 0.0  | 104 | 102", // decided, not marked final yet
        "IN        | 4 |      | 104 | 102",
        "IN        | 4 | soon | 104 | 102",
    })
    void mostOfAGameIsNoNews(GameState state, int period, String clock, Integer away, Integer home) {
        assertThat(Alert.of(game(state, null, period, clock, away, home))).isNull();
    }

    @Test
    void oldNewsExpiresSoonerThanTheResult() {
        assertThat(Arrays.stream(Kind.values()).map(Kind::ttl).map(Duration::toSeconds))
                .containsExactly(600L, 900L, 300L, 43_200L);
    }
}
