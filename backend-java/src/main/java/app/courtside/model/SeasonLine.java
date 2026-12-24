package app.courtside.model;

import org.jspecify.annotations.Nullable;

/**
 * A player's per-game averages for one season, with one team or all of them.
 *
 * @param season the year it ends: 2026 is 2025-26
 * @param total the combined line of a season split between teams by a trade
 */
public record SeasonLine(
        int season,
        String label,
        @Nullable TeamRef team,
        boolean total,
        int games,
        @Nullable Integer starts,
        @Nullable Double minutes,
        @Nullable Double points,
        @Nullable Double rebounds,
        @Nullable Double assists,
        @Nullable Double steals,
        @Nullable Double blocks,
        @Nullable Double turnovers,
        @Nullable Double fgPct,
        @Nullable Double tpPct,
        @Nullable Double ftPct,
        @Nullable Double fgm,
        @Nullable Double fga,
        @Nullable Double tpm,
        @Nullable Double tpa,
        @Nullable Double ftm,
        @Nullable Double fta) {}
