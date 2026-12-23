package app.courtside.model;

import org.jspecify.annotations.Nullable;

public record StandingsEntry(
        TeamRef team,
        @Nullable Integer seed,
        int wins,
        int losses,
        @Nullable Double winPct,
        @Nullable Double gamesBehind,
        @Nullable String streak,
        @Nullable String home,
        @Nullable String road,
        @Nullable String lastTen,
        @Nullable Double pointsFor,
        @Nullable Double pointsAgainst,
        @Nullable Double differential,
        @Nullable String clincher) {

    public StandingsEntry with(@Nullable Double newWinPct, double newGamesBehind) {
        return new StandingsEntry(
                team, seed, wins, losses, newWinPct, newGamesBehind, streak, home, road, lastTen, pointsFor,
                pointsAgainst, differential, clincher);
    }
}
