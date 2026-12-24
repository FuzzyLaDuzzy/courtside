package app.courtside.model;

import java.util.List;
import org.jspecify.annotations.Nullable;

/** Every meeting of the two teams in a season, or in a playoff round. */
public record SeasonSeries(String title, @Nullable String summary, List<Meeting> games) {

    /**
     * @param state "pre", "in" or "post"
     * @param status ESPN's short status: "Final", "Final/OT", a tip-off time
     */
    public record Meeting(
            String id,
            String date,
            String state,
            String status,
            String awayId,
            String homeId,
            @Nullable Integer awayScore,
            @Nullable Integer homeScore,
            @Nullable String winnerId) {}
}
