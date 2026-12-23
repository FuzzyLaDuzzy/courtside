package app.courtside.model;

import java.util.List;
import org.jspecify.annotations.Nullable;

public record LeagueLeaders(@Nullable String season, List<Category> categories) {

    /** @param label "PTS" */
    public record Category(String key, String label, String title, List<LeaderEntry> leaders) {}

    public record LeaderEntry(
            int rank,
            String athleteId,
            String name,
            String shortName,
            @Nullable String headshot,
            @Nullable String position,
            @Nullable String jersey,
            @Nullable TeamRef team,
            @Nullable Double value,
            String displayValue) {}
}
