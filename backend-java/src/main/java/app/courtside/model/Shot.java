package app.courtside.model;

import org.jspecify.annotations.Nullable;

/**
 * A field-goal attempt and where on the half court it was taken from.
 *
 * @param x feet across the court, 0-50 (the basket is at 25)
 * @param y feet from the baseline (the basket is at 5.25)
 * @param points 2 or 3
 */
public record Shot(
        String id,
        String teamId,
        @Nullable String playerId,
        @Nullable String player,
        double x,
        double y,
        boolean made,
        int points,
        int period,
        String clock,
        @Nullable String description) {}
