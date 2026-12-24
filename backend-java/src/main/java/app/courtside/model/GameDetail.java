package app.courtside.model;

import com.fasterxml.jackson.annotation.JsonUnwrapped;
import java.util.List;
import org.jspecify.annotations.Nullable;

/** Everything the game page shows. Lists that go by team are away first, then home. */
public record GameDetail(
        GameSummary game,
        @Nullable Integer attendance,
        List<TeamBox> teams,
        List<TeamLeaders> leaders,
        @Nullable WinProbability winProbability,
        List<Shot> shots,
        @Nullable GameRating rating,
        List<Run> runs,
        List<Play> plays,
        List<TeamInjuries> injuries,
        List<SeasonSeries> series) {

    /** @param season per-game averages, shown before tip-off instead of {@code stats} */
    public record TeamBox(
            String teamId,
            List<BoxPlayer> players,
            @Nullable StatLine totals,
            @Nullable TeamGameStats stats,
            @Nullable TeamSeasonStats season) {}

    /** @param reason why they didn't play, if they didn't */
    public record BoxPlayer(
            String id,
            String name,
            String shortName,
            @Nullable String jersey,
            @Nullable String position,
            @Nullable String headshot,
            boolean starter,
            boolean didNotPlay,
            @Nullable String reason,
            boolean ejected,
            @Nullable StatLine stats) {}

    /** A stat line and what only teams have. Records can't extend each other, so the line is unwrapped. */
    public record TeamGameStats(
            @JsonUnwrapped StatLine line,
            @Nullable Integer pointsInPaint,
            @Nullable Integer fastBreakPoints,
            @Nullable Integer pointsOffTurnovers,
            @Nullable Integer largestLead) {}

    public record TeamSeasonStats(
            @Nullable Double points,
            @Nullable Double pointsAgainst,
            @Nullable Double fgPct,
            @Nullable Double tpPct,
            @Nullable Double rebounds,
            @Nullable Double assists,
            @Nullable Double steals,
            @Nullable Double blocks,
            @Nullable Double turnovers,
            @Nullable String streak,
            @Nullable String lastTen) {}

    public record TeamLeaders(String teamId, List<Leader> leaders) {}

    /** A team's injury report as ESPN has it today, not as it was on game day. */
    public record TeamInjuries(String teamId, List<InjuredPlayer> players) {}

    /** @param injury for example "Out (Groin)" */
    public record InjuredPlayer(String id, String name, String injury) {}
}
