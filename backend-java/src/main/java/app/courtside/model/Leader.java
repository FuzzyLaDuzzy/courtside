package app.courtside.model;

import org.jspecify.annotations.Nullable;

public record Leader(
        String athleteId, String name, String shortName, @Nullable String headshot, String value, String stat) {}
