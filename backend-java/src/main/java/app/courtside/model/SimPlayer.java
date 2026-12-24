package app.courtside.model;

import com.fasterxml.jackson.annotation.JsonUnwrapped;
import org.jspecify.annotations.Nullable;

/**
 * A player's season as the simulations use it.
 *
 * @param traded played for more than one team that season
 * @param left finished the season with another team (still listed: they played here)
 */
public record SimPlayer(
        String id,
        String name,
        String shortName,
        @Nullable String position,
        @Nullable String headshot,
        @JsonUnwrapped Averages averages,
        @Nullable String injury,
        boolean traded,
        boolean left) {

    /** Per game. */
    public record Averages(
            int games,
            double minutes,
            double points,
            double fgm,
            double fga,
            double tpm,
            double tpa,
            double ftm,
            double fta,
            double reb,
            double ast,
            double stl,
            double blk,
            double tov) {}

    /** The same player on the list of a team they left during the season. */
    public SimPlayer asLeft() {
        return new SimPlayer(id, name, shortName, position, headshot, averages, injury, traded, true);
    }

    public SimPlayer withInjury(@Nullable String status) {
        return new SimPlayer(id, name, shortName, position, headshot, averages, status, traded, left);
    }

    /** With the averages of that line, where it has them. */
    public SimPlayer with(SeasonLine line) {
        var narrowed = new Averages(
                line.games(),
                or(line.minutes(), averages.minutes),
                or(line.points(), averages.points),
                or(line.fgm(), averages.fgm),
                or(line.fga(), averages.fga),
                or(line.tpm(), averages.tpm),
                or(line.tpa(), averages.tpa),
                or(line.ftm(), averages.ftm),
                or(line.fta(), averages.fta),
                or(line.rebounds(), averages.reb),
                or(line.assists(), averages.ast),
                or(line.steals(), averages.stl),
                or(line.blocks(), averages.blk),
                or(line.turnovers(), averages.tov));
        return new SimPlayer(id, name, shortName, position, headshot, narrowed, injury, traded, left);
    }

    private static double or(@Nullable Double value, double otherwise) {
        return value == null ? otherwise : value;
    }
}
