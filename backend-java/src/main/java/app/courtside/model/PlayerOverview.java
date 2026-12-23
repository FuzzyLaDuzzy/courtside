package app.courtside.model;

import org.jspecify.annotations.Nullable;

public record PlayerOverview(
        PlayerProfile profile,
        @Nullable String season,
        @Nullable SeasonAverages averages,
        @Nullable SeasonAverages career) {}
