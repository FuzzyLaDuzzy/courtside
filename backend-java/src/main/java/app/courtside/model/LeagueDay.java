package app.courtside.model;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.Month;
import java.time.ZoneId;

/** The NBA schedules games by US Eastern date. */
public final class LeagueDay {

    private static final ZoneId EASTERN = ZoneId.of("America/New_York");

    /** Late West Coast games end after midnight Eastern: until 6am it's still the day before. */
    private static final int ROLLOVER_HOURS = 6;

    private LeagueDay() {}

    public static LocalDate today(Clock clock) {
        return of(clock.instant());
    }

    /** The day a game that starts at this moment belongs to. */
    public static LocalDate of(Instant moment) {
        return LocalDateTime.ofInstant(moment, EASTERN).minusHours(ROLLOVER_HOURS).toLocalDate();
    }

    /** The year the current season ends: 2027 for 2026-27. A new one starts in July. */
    public static int season(Clock clock) {
        LocalDate today = today(clock);
        return today.getMonthValue() >= Month.JULY.getValue() ? today.getYear() + 1 : today.getYear();
    }

    /** "2026-27", for the season that ends in 2027. */
    public static String label(int season) {
        return "%d-%02d".formatted(season - 1, season % 100);
    }
}
