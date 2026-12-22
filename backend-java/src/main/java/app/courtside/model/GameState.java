package app.courtside.model;

import com.fasterxml.jackson.annotation.JsonProperty;

public enum GameState {
    @JsonProperty("pre")
    PRE,
    @JsonProperty("in")
    IN,
    @JsonProperty("post")
    POST,
    @JsonProperty("postponed")
    POSTPONED,
    @JsonProperty("canceled")
    CANCELED
}
