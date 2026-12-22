package app.courtside.model;

import com.fasterxml.jackson.annotation.JsonProperty;

public enum GamePhase {
    @JsonProperty("halftime")
    HALFTIME,
    @JsonProperty("end_period")
    END_PERIOD
}
