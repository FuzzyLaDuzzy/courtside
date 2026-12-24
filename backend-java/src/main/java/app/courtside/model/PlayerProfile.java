package app.courtside.model;

import org.jspecify.annotations.Nullable;

public record PlayerProfile(
        String id,
        String name,
        @Nullable String firstName,
        @Nullable String lastName,
        @Nullable String jersey,
        @Nullable String position,
        @Nullable String positionAbbr,
        @Nullable String headshot,
        @Nullable TeamRef team,
        @Nullable String height,
        @Nullable String weight,
        @Nullable Integer age,
        @Nullable String birthDate,
        @Nullable String birthPlace,
        @Nullable String college,
        @Nullable String draft,
        @Nullable String experience,
        @Nullable String status,
        @Nullable String injury) {}
