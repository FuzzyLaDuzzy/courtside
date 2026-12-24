package app.courtside.model;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.List;
import org.jspecify.annotations.Nullable;

/** One side of a game. The score and winner are null until they mean something. */
public record GameTeam(
        TeamRef team,
        Side homeAway,
        @Nullable Integer score,
        @Nullable Boolean winner,
        @Nullable String record,
        List<Integer> linescores,
        @Nullable Leader leader) {

    public enum Side {
        @JsonProperty("home")
        HOME,
        @JsonProperty("away")
        AWAY
    }
}
