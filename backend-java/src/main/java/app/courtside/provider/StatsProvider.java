package app.courtside.provider;

import app.courtside.model.Calendar;
import app.courtside.model.GameDetail;
import app.courtside.model.GameSummary;
import app.courtside.model.LeagueLeaders;
import app.courtside.model.PastSeason;
import app.courtside.model.PlayerGame;
import app.courtside.model.PlayerOverview;
import app.courtside.model.PlayerSeasons;
import app.courtside.model.Scoreboard;
import app.courtside.model.SearchResults.PlayerHit;
import app.courtside.model.SeasonGame;
import app.courtside.model.SimPlayer;
import app.courtside.model.Standings;
import app.courtside.model.TeamOverview;
import app.courtside.model.TeamRef;
import app.courtside.model.TeamStats;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.List;
import java.util.Map;
import org.jspecify.annotations.Nullable;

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

    List<TeamRef> teams();

    /** A team's record, place, coach and roster. */
    TeamOverview teamOverview(String teamId);

    /** A team's whole season in date order, the playoffs included. */
    List<GameSummary> teamSchedule(String teamId);

    /** How a team did in a season ("53-29"), or null when it isn't known. */
    @Nullable String teamRecord(String teamId, int season);

    Standings standings();

    /** The final standings of a finished season. */
    Standings standings(int season);

    /** Each team's division, by team id. */
    Map<String, String> divisions();

    /** Every game of the regular season in these months, each one once. */
    List<SeasonGame> seasonGames(List<YearMonth> months);

    PastSeason pastSeason(int season);

    /** Every team's averages this season, by team id. */
    Map<String, TeamStats> teamStats();

    /** A player's bio and averages. */
    PlayerOverview playerOverview(String playerId);

    /** A player's games this season, newest first; none if they haven't played. */
    List<PlayerGame> playerGames(String playerId);

    /** A player's career; empty if they haven't played. */
    PlayerSeasons playerSeasons(String playerId);

    /** Everyone's averages this season, by the id of each team they played for. */
    Map<String, List<SimPlayer>> playersByTeam();

    /** The same for a finished season. */
    Map<String, List<SimPlayer>> playersByTeam(int season);

    /** Players with a name that starts like this. */
    List<PlayerHit> searchPlayers(String query);

    LeagueLeaders leaders();
}
