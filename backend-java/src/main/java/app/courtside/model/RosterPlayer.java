package app.courtside.model;

import org.jspecify.annotations.Nullable;

public record RosterPlayer(
        String id,
        String name,
        @Nullable String jersey,
        @Nullable String position,
        @Nullable String positionName,
        @Nullable String headshot,
        @Nullable String height,
        @Nullable String weight,
        @Nullable Integer age,
        @Nullable Integer experience,
        @Nullable String injury) {}
