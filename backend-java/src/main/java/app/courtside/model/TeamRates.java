package app.courtside.model;

/** Per-game averages of a team, or of its opponents. */
public record TeamRates(
        int games,
        double points,
        double fgm,
        double fga,
        double tpm,
        double tpa,
        double ftm,
        double fta,
        double oreb,
        double dreb,
        double ast,
        double tov,
        double stl,
        double blk) {}
