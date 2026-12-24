package app.courtside.model;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.time.Instant;

/** A few sentences about a game, written by a language model. */
public record GameStory(String gameId, Kind kind, String text, String model, Instant generatedAt) {

    public enum Kind {
        @JsonProperty("recap")
        RECAP,
        @JsonProperty("live")
        LIVE,
        @JsonProperty("preview")
        PREVIEW
    }
}
