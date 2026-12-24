package app.courtside.sim;

import app.courtside.model.GameState;
import app.courtside.model.SeasonGame;
import app.courtside.model.Standings;
import app.courtside.model.Standings.Conference;
import app.courtside.model.StandingsEntry;
import app.courtside.model.TeamRef;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.stream.Stream;

/** Small made-up seasons. */
final class SimData {

    static final Instant OPENING_NIGHT = Instant.parse("2025-10-22T23:00:00Z");

    private SimData() {}

    static TeamRef team(String id) {
        return new TeamRef(id, id, id, id, null, null, null, null, null);
    }

    /** One conference with these teams. */
    static Standings standings(String... teamIds) {
        List<StandingsEntry> entries = Stream.of(teamIds)
                .map(id -> new StandingsEntry(
                        team(id), null, 0, 0, null, null, null, null, null, null, null, null, null, null))
                .toList();
        return new Standings("2025-26", List.of(new Conference("1", "Eastern Conference", "East", entries)));
    }

    static SeasonGame finished(String id, int day, String home, int homeScore, String away, int awayScore) {
        return new SeasonGame(id, date(day), home, away, GameState.POST, homeScore, awayScore);
    }

    static SeasonGame unplayed(String id, int day, String home, String away, GameState state) {
        return new SeasonGame(id, date(day), home, away, state, null, null);
    }

    private static Instant date(int day) {
        return OPENING_NIGHT.plus(Duration.ofDays(day));
    }
}
