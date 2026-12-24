package app.courtside.model;

import org.jspecify.annotations.Nullable;

/** Wins and losses, as "12-7" and as numbers. */
public record TeamRecord(
        @Nullable String overall,
        @Nullable String home,
        @Nullable String road,
        @Nullable Integer wins,
        @Nullable Integer losses) {}
