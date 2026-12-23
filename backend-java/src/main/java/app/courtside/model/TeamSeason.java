package app.courtside.model;

import java.util.List;
import org.jspecify.annotations.Nullable;

/**
 * Who played for a team in a season, with their averages there.
 *
 * @param label "2025-26"
 * @param record "53-29"
 */
public record TeamSeason(
        int season, String label, TeamRef team, @Nullable String record, List<SimPlayer> players) {}
