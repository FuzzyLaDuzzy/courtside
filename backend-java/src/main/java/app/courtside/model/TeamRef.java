package app.courtside.model;

import org.jspecify.annotations.Nullable;

public record TeamRef(
        String id,
        String abbreviation,
        String name,
        String displayName,
        @Nullable String location,
        @Nullable String color,
        @Nullable String altColor,
        @Nullable String logo,
        @Nullable String logoDark) {}
