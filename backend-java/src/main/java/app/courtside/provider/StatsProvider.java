package app.courtside.provider;

import app.courtside.model.Calendar;
import app.courtside.model.GameDetail;
import app.courtside.model.Scoreboard;
import java.time.LocalDate;

/**
 * Where the statistics come from. The rest of the app only knows this interface: another source is
 * another implementation. Methods throw {@link NotFoundException} or {@link UpstreamUnavailableException}.
 */
public interface StatsProvider {

    String name();

    /** Games of one league day (US Eastern). */
    Scoreboard scoreboard(LocalDate day);

    /** Days of the current season that have games. */
    Calendar calendar();

    /** Box score, play-by-play, shots and the rest of one game. */
    GameDetail game(String gameId);
}
