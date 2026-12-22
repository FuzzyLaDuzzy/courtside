package app.courtside.service;

import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;

/** The NBA schedules games by US Eastern date. */
public final class LeagueDay {

    private static final ZoneId EASTERN = ZoneId.of("America/New_York");

    /** Late West Coast games end after midnight Eastern: until 6am it's still the day before. */
    private static final int ROLLOVER_HOURS = 6;

    private LeagueDay() {}

    public static LocalDate today(Clock clock) {
        return LocalDateTime.now(clock.withZone(EASTERN)).minusHours(ROLLOVER_HOURS).toLocalDate();
    }
}
