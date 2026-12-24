package app.courtside.provider.espn;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

class JsonParsingTest {

    private static JsonNode json(String value) {
        return JsonMapper.shared().readTree(value);
    }

    @Test
    void textIsTrimmedAndNeverBlank() {
        assertThat(Json.text(json("\"  Knicks\\u00a0\""))).isEqualTo("Knicks");
        assertThat(Json.text(json("2027"))).isEqualTo("2027");
        assertThat(Json.text(json("\"  \""))).isNull();
        assertThat(Json.text(json("{\"a\": 1}"))).isNull();
        assertThat(Json.text(json("null"))).isNull();
        assertThat(Json.text(json("{}").path("missing"))).isNull();
    }

    @Test
    void textCanFallBackToOtherFields() {
        assertThat(Json.text(json("{\"a\": \" \", \"b\": \"B\"}"), "a", "b")).isEqualTo("B");
        assertThat(Json.text(json("{}"), "a", "b")).isNull();
    }

    /** Halves round to the even neighbour, like Python's round(): Math.round(2.5) would be 3. */
    @ParameterizedTest
    @CsvSource(quoteCharacter = '`', value = {
        "12, 12", "2.5, 2", "3.5, 4", "-2.5, -2", "`\"43.5%\"`, 44", "`\"+7\"`, 7", "`\"1,234\"`, 1234",
        "`{\"value\": 9}`, 9", "`{\"displayValue\": \"11\"}`, 11",
    })
    void wholeNumbersComeInManyShapes(String value, int expected) {
        assertThat(Json.whole(json(value))).isEqualTo(expected);
    }

    /** "1d", "NaN" and "0x1p3" are numbers to Double.parseDouble. */
    @ParameterizedTest
    @ValueSource(strings = {"null", "true", "\"--\"", "\"\"", "\"1d\"", "\"NaN\"", "\"0x1p3\"", "[1]", "{\"value\": null}"})
    void anythingElseIsNotANumber(String value) {
        assertThat(Json.decimal(json(value))).isNull();
    }

    @Test
    void timestampsMayLackSecondsOrAZone() {
        var expected = Instant.parse("2026-11-28T22:00:00Z");
        assertThat(Json.instant(json("\"2026-11-28T22:00Z\""))).isEqualTo(expected);
        assertThat(Json.instant(json("\"2026-11-28T17:00:00-05:00\""))).isEqualTo(expected);
        assertThat(Json.instant(json("\"2026-11-28T22:00:00\""))).isEqualTo(expected);
        assertThat(Json.instant(json("\"tomorrow\""))).isNull();
    }

    @Test
    void coloursAreLowercaseHex() {
        assertThat(Json.color(json("\"1D428A\""))).isEqualTo("#1d428a");
        assertThat(Json.color(json("\"#1d428a\""))).isEqualTo("#1d428a");
        assertThat(Json.color(json("\"blue\""))).isNull();
    }

    @Test
    void listsKeepOnlyTheirObjects() {
        assertThat(Json.objects(json("[{\"a\": 1}, null, \"x\", {\"a\": 2}]"))).hasSize(2);
        assertThat(Json.objects(json("{\"a\": {}}"))).isEmpty();
    }
}
