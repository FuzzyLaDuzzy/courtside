package app.courtside.model;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.Instant;
import org.jspecify.annotations.Nullable;

/** One line of a player's game log. */
public record PlayerGame(
        String id,
        @Nullable Instant date,
        @Nullable TeamRef opponent,
        @Nullable Boolean home,
        @Nullable Result result,
        @Nullable Integer teamScore,
        @Nullable Integer opponentScore,
        SeasonType seasonType,
        @Nullable String note,
        StatLine stats) {

    /** Won, lost or tied. */
    public enum Result {
        W,
        L,
        T
    }

    public enum SeasonType {
        @JsonProperty("regular")
        REGULAR,
        @JsonProperty("postseason")
        POSTSEASON,
        @JsonProperty("preseason")
        PRESEASON,
        @JsonProperty("other")
        OTHER
    }
}
