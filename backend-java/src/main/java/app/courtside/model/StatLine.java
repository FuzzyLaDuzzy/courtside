package app.courtside.model;

import org.jspecify.annotations.Nullable;

/** A player's (or a team's) counting stats. Null means not reported. */
public record StatLine(
        @Nullable Integer minutes,
        @Nullable Integer points,
        @Nullable Integer fgm,
        @Nullable Integer fga,
        @Nullable Integer tpm,
        @Nullable Integer tpa,
        @Nullable Integer ftm,
        @Nullable Integer fta,
        @Nullable Integer oreb,
        @Nullable Integer dreb,
        @Nullable Integer reb,
        @Nullable Integer ast,
        @Nullable Integer stl,
        @Nullable Integer blk,
        @Nullable Integer tov,
        @Nullable Integer pf,
        @Nullable Integer plusMinus) {}
