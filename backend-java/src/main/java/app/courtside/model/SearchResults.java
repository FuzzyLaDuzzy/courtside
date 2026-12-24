package app.courtside.model;

import java.util.List;
import org.jspecify.annotations.Nullable;

public record SearchResults(String query, List<PlayerHit> players) {

    public record PlayerHit(
            String id,
            String name,
            @Nullable TeamRef team,
            @Nullable String position,
            @Nullable String jersey,
            @Nullable String headshot,
            boolean active) {}
}
