package app.courtside.model;

import org.jspecify.annotations.Nullable;

/** A player's per-game averages over a season or a career. */
public record SeasonAverages(
        @Nullable Integer gamesPlayed,
        @Nullable Double minutes,
        @Nullable Double points,
        @Nullable Double rebounds,
        @Nullable Double assists,
        @Nullable Double steals,
        @Nullable Double blocks,
        @Nullable Double turnovers,
        @Nullable Double fouls,
        @Nullable Double fgPct,
        @Nullable Double tpPct,
        @Nullable Double ftPct) {}
