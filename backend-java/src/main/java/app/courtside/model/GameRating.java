package app.courtside.model;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.List;
import org.jspecify.annotations.Nullable;

/**
 * How exciting a game was: a 0-10 score once it's over; close late and runs while it's live.
 *
 * @param over called "final" in the JSON, which Java keeps for itself
 * @param tags for example "Overtime", "Comeback", "12 lead changes"
 * @param winnerLowest the winner's lowest chance of winning along the way
 * @param closeLate live: within 5 points with 5 minutes or less left, or in overtime
 */
public record GameRating(
        String gameId,
        @JsonProperty("final") boolean over,
        @Nullable Double score,
        @Nullable String label,
        List<String> tags,
        int leadChanges,
        @Nullable Double winnerLowest,
        boolean closeLate,
        @Nullable Run currentRun) {}
