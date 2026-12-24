package app.courtside.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class LeagueDayTest {

    @ParameterizedTest(name = "{0} is {1}: {2}")
    @CsvSource({
        "2026-11-29T04:00:00Z, 2026-11-28, 11pm Eastern",
        "2026-11-29T10:30:00Z, 2026-11-28, 5:30am Eastern (before the rollover)",
        "2026-11-29T11:30:00Z, 2026-11-29, 6:30am Eastern",
        "2026-07-04T09:59:00Z, 2026-07-03, 5:59am Eastern in summer",
    })
    void rollsOverAtSixInTheMorningEastern(Instant now, LocalDate expected, String when) {
        assertThat(LeagueDay.today(Clock.fixed(now, ZoneOffset.UTC))).as(when).isEqualTo(expected);
    }

    @ParameterizedTest
    @CsvSource({"2026-07-01T05:00:00Z, 2026", "2026-07-01T12:00:00Z, 2027", "2026-12-22T12:00:00Z, 2027", "2027-01-02T12:00:00Z, 2027"})
    void aSeasonIsNamedAfterTheYearItEnds(Instant now, int expected) {
        assertThat(LeagueDay.season(Clock.fixed(now, ZoneOffset.UTC))).isEqualTo(expected);
    }
}
