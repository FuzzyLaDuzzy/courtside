package app.courtside.model;

import java.util.List;
import org.jspecify.annotations.Nullable;

public record WinProbability(@Nullable Double pregameHome, List<Point> points) {

    /**
     * The home team's chance of winning (0-1) after a play.
     *
     * @param elapsed seconds of game time played
     */
    public record Point(int elapsed, double home, int period, @Nullable String clock, int homeScore, int awayScore) {}
}
