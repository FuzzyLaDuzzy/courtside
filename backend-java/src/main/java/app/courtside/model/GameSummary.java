package app.courtside.model;

import java.time.Instant;
import org.jspecify.annotations.Nullable;

public record GameSummary(
        String id,
        @Nullable Instant date,
        GameStatus status,
        GameTeam home,
        GameTeam away,
        @Nullable String venue,
        @Nullable String broadcast,
        @Nullable String note) {

    public GameSummary withVenue(@Nullable String newVenue) {
        return new GameSummary(id, date, status, home, away, newVenue, broadcast, note);
    }
}
