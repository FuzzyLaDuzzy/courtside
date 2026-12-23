package app.courtside.ai;

import static org.assertj.core.api.Assertions.assertThat;

import app.courtside.model.GameDetail;
import app.courtside.model.GameDetail.BoxPlayer;
import app.courtside.model.GameDetail.TeamBox;
import app.courtside.model.GameDetail.TeamGameStats;
import app.courtside.model.GameDetail.TeamLeaders;
import app.courtside.model.GameDetail.TeamSeasonStats;
import app.courtside.model.GamePhase;
import app.courtside.model.GameState;
import app.courtside.model.GameStatus;
import app.courtside.model.GameSummary;
import app.courtside.model.GameTeam;
import app.courtside.model.GameTeam.Side;
import app.courtside.model.Leader;
import app.courtside.model.LeagueLeaders;
import app.courtside.model.LeagueLeaders.Category;
import app.courtside.model.LeagueLeaders.LeaderEntry;
import app.courtside.model.PlayerDetail;
import app.courtside.model.PlayerGame;
import app.courtside.model.PlayerOverview;
import app.courtside.model.PlayerProfile;
import app.courtside.model.RosterPlayer;
import app.courtside.model.Scoreboard;
import app.courtside.model.SeasonAverages;
import app.courtside.model.Standings;
import app.courtside.model.Standings.Conference;
import app.courtside.model.StandingsEntry;
import app.courtside.model.StatLine;
import app.courtside.model.TeamDetail;
import app.courtside.model.TeamOverview;
import app.courtside.model.TeamRecord;
import app.courtside.model.TeamRef;
import java.time.Instant;
import java.util.List;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/**
 * What the recorded games don't have: overtime, missing numbers, ties. Every expected text is what the Python
 * backend writes for the same values; contract/compare.py compares the sheets of the recorded ones.
 */
class FactSheetsTest {

    private static final TeamRef KNICKS = team("18", "NY", "Knicks");
    private static final TeamRef HEAT = team("14", "MIA", "Heat");

    private static TeamRef team(String id, String abbreviation, String name) {
        return new TeamRef(id, abbreviation, name, name, null, null, null, null, null);
    }

    private static GameSummary game(GameStatus status, @Nullable Integer home, @Nullable Integer away, @Nullable Instant date) {
        return new GameSummary("1", date, status,
                new GameTeam(KNICKS, Side.HOME, home, null, null, List.of(), null),
                new GameTeam(HEAT, Side.AWAY, away, null, null, List.of(), null),
                null, null, null);
    }

    private static GameSummary game(GameState state, @Nullable Integer home, @Nullable Integer away) {
        return game(new GameStatus(state, null, 4, null, null, state == GameState.POST), home, away, null);
    }

    private static GameDetail detail(GameSummary game, List<TeamBox> teams, List<TeamLeaders> leaders) {
        return new GameDetail(
                game, null, teams, leaders, null, List.of(), null, List.of(), List.of(), List.of(), List.of());
    }

    private static StatLine points(int points) {
        return line(null, points, null, null, null, null);
    }

    private static StatLine line(
            @Nullable Integer minutes, int points, @Nullable Integer reb, @Nullable Integer stl,
            @Nullable Integer blk, @Nullable Integer plusMinus) {
        return new StatLine(minutes, points, null, null, null, null, null, null, null, null, reb, null, stl, blk, null,
                null, plusMinus);
    }

    // --------------------------------------------------------- how a game stands

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
        "POST      |          | 4 |      |                      | MIA 118 at NY 120 (Final)",
        "POST      |          | 5 |      |                      | MIA 118 at NY 120 (Final (OT1))",
        "POST      |          | 6 |      |                      | MIA 118 at NY 120 (Final (OT2))",
        "IN        | HALFTIME | 2 | 0.0  |                      | MIA 118 at NY 120 (Halftime)",
        "IN        |          | 3 |      |                      | MIA 118 at NY 120 (In progress, Q3)",
        "IN        |          | 5 | 4:59 |                      | MIA 118 at NY 120 (In progress, OT1 4:59)",
        "IN        |          | 0 | 12:00|                      | MIA 118 at NY 120 (In progress,  12:00)",
        "PRE       |          | 0 |      |                      | MIA at NY (Scheduled, tip-off TBD)",
        "PRE       |          | 0 |      | 2026-11-29T17:00:00Z | MIA at NY (Scheduled, tip-off Sun Nov 29, 12:00 PM ET)",
        "PRE       |          | 0 |      | 2026-12-25T05:30:00Z | MIA at NY (Scheduled, tip-off Fri Dec 25, 12:30 AM ET)",
        "PRE       |          | 0 |      | 2026-07-04T04:05:00Z | MIA at NY (Scheduled, tip-off Sat Jul 4, 12:05 AM ET)",
        "POSTPONED |          | 0 |      | 2026-11-29T17:00:00Z | MIA at NY (Scheduled, tip-off Sun Nov 29, 12:00 PM ET)",
    })
    void saysHowAGameStands(
            GameState state, @Nullable GamePhase phase, int period, @Nullable String clock, @Nullable Instant date,
            String expected) {
        var status = new GameStatus(state, phase, period, clock, null, state == GameState.POST);
        var board = new Scoreboard("20261129", List.of(game(status, 120, 118, date)));
        assertThat(FactSheets.scoreboard(board, "today")).isEqualTo("Games today (20261129): " + expected + ".");
    }

    @Test
    void saysWhenThereAreNoGames() {
        assertThat(FactSheets.scoreboard(new Scoreboard("20261129", List.of()), "yesterday"))
                .isEqualTo("Games yesterday (20261129): none.");
    }

    // ----------------------------------------------------------------- a game

    @Test
    void namesTheBestThreePlayers() {
        var best = new StatLine(null, 20, 8, 15, 1, 4, null, null, 2, null, 7, 3, null, null, null, null, -4);
        var totals = new StatLine(null, null, 1, 3, 0, 0, 5, null, null, null, 40, null, null, null, 3, null, null);
        var box = new TeamBox("18", List.of(
                player("Low", points(2), false),
                player("Good", line(0, 10, null, 1, 2, 0), false),
                player("Injured", points(99), true),
                player("No stats", null, false),
                player("Better", points(13), false),
                player("Best", best, false)),
                null, new TeamGameStats(totals, null, null, null, null), null);
        var leaders = List.of(new TeamLeaders("18", List.of(leader("Not shown after tip-off"))));

        assertThat(FactSheets.game(detail(game(GameState.POST, 120, null), List.of(box), leaders))).isEqualTo("""
                Game: Heat (MIA) at Knicks (NY). Status: Final.
                Score: MIA n/a, NY 120.
                NY team stats: FG 33.3%, 3P n/a, FT n/a, 40 reb, n/a ast, 3 turnovers, n/a paint pts, n/a fast-break pts, largest lead n/a.
                NY top performers:
                - Best (NY): 20 pts, 7 reb, 3 ast, 8-15 FG, 1-4 3PT, -4
                - Better (NY): 13 pts, n/a reb, n/a ast, n/a-n/a FG, n/a-n/a 3PT
                - Good (NY): 10 pts, n/a reb, n/a ast, n/a-n/a FG, n/a-n/a 3PT, 1 stl, 2 blk, 0 min, +0""");
    }

    /** Equal scores stay in the box score's order. */
    @Test
    void theFirstOfEqualPlayersComesFirst() {
        var box = new TeamBox("18", List.of(
                player("A", points(9), false), player("B", points(9), false),
                player("C", points(9), false), player("D", points(9), false)), null, null, null);
        assertThat(FactSheets.game(detail(game(GameState.POST, 1, 0), List.of(box), List.of())).lines().skip(3))
                .extracting(line -> line.substring(2, 3))
                .containsExactly("A", "B", "C");
    }

    @Test
    void anUpcomingGameHasSeasonAveragesAndLeaders() {
        var averages = new TeamSeasonStats(110.25, null, 45.0, null, null, null, null, null, null, null, null);
        var box = new TeamBox("14", List.of(), null, null, averages);
        var leaders = List.of(
                new TeamLeaders("14", List.of(leader("Bam"), leader("Tyler"))),
                new TeamLeaders("18", List.of()),
                new TeamLeaders("77", List.of(leader("Who"))));
        var game = new GameSummary("1", null, new GameStatus(GameState.PRE, null, 0, null, null, false),
                new GameTeam(KNICKS, Side.HOME, null, null, "1-0", List.of(), null),
                new GameTeam(HEAT, Side.AWAY, null, null, null, List.of(), null), "MSG", null, "NBA Cup");

        assertThat(FactSheets.game(detail(game, List.of(box), leaders))).isEqualTo("""
                Game: Heat (MIA) at Knicks (NY, 1-0). Status: Scheduled, tip-off TBD.
                Context: NBA Cup; at MSG.
                MIA season averages: 110.2 pts, n/a allowed, FG 45.0%, 3P n/a%, n/a reb, n/a ast; streak n/a, last 10 n/a.
                MIA season leaders: Bam 27.1 PPG, Tyler 27.1 PPG.
                77 season leaders: Who 27.1 PPG.""");
    }

    private static BoxPlayer player(String name, @Nullable StatLine stats, boolean didNotPlay) {
        return new BoxPlayer(name, name, name, null, null, null, true, didNotPlay, null, false, stats);
    }

    private static Leader leader(String name) {
        return new Leader("1", name, name, null, "27.1", "PPG");
    }

    // -------------------------------------------------------------- the league

    @Test
    void standingsAndLeadersWithoutTheUsualNumbers() {
        var entry = new StandingsEntry(
                KNICKS, null, 1, 2, null, null, null, null, null, null, null, null, null, null);
        assertThat(FactSheets.standings(new Standings("2026-27", List.of(new Conference("5", "East", "E", List.of(entry))))))
                .isEqualTo("Standings (seed. team W-L, games behind, streak):\nEast: ?. Knicks 1-2, GB n/a, -");

        var leader = new LeaderEntry(1, "1", "A", "A", null, null, null, null, null, "30.1");
        assertThat(FactSheets.leaders(new LeagueLeaders(null, List.of(new Category("k", "PTS", "Points", List.of(leader))))))
                .isEqualTo("League leaders:\nPoints: 1. A (?) 30.1");
    }

    // -------------------------------------------------------- players and teams

    @Test
    void aRookieWithoutGames() {
        assertThat(FactSheets.player(new PlayerDetail(new PlayerOverview(profile(null, null, null, null), null, null, null), List.of())))
                .isEqualTo("Player: Rookie, position n/a, no team, age n/a");
    }

    @Test
    void aPlayerWithGapsInTheirNumbers() {
        var season = new SeasonAverages(3, null, 10.25, null, null, null, null, null, null, null, null, null);
        var career = new SeasonAverages(null, null, null, null, null, null, null, null, null, null, null, null);
        var unknown = new PlayerGame(
                "1", null, null, null, null, null, null, PlayerGame.SeasonType.REGULAR, null, points(5));
        var lost = new PlayerGame("2", Instant.parse("2026-11-28T01:00:00Z"), HEAT, true, PlayerGame.Result.L, 1, 2,
                PlayerGame.SeasonType.REGULAR, null, points(5));
        var overview = new PlayerOverview(profile("Guard", KNICKS, 20, "Out (Knee)"), null, season, career);

        assertThat(FactSheets.player(new PlayerDetail(overview, List.of(unknown, lost)))).isEqualTo("""
                Player: Rookie, Guard, Knicks, age 20
                Injury status: Out (Knee).
                This season averages (3 games): 10.2 pts, n/a reb, n/a ast, n/a stl, n/a blk, FG n/a%, 3P n/a%, FT n/a%, n/a min.
                Career averages (n/a games): n/a pts, n/a reb, n/a ast, n/a stl, n/a blk, FG n/a%, 3P n/a%, FT n/a%, n/a min.
                Last games (newest first):
                - ? at ? : 5 pts, n/a reb, n/a ast, n/a-n/a FG
                - 2026-11-27 vs MIA L 1-2: 5 pts, n/a reb, n/a ast, n/a-n/a FG""");
    }

    private static PlayerProfile profile(
            @Nullable String position, @Nullable TeamRef team, @Nullable Integer age, @Nullable String injury) {
        return new PlayerProfile("1", "Rookie", null, null, null, position, null, null, team, null, null, age, null, null,
                null, null, null, null, injury);
    }

    @Test
    void aTeamWithoutARecord() {
        var overview = new TeamOverview(KNICKS, new TeamRecord(null, null, null, null, null), null, null, null, List.of());
        assertThat(FactSheets.team(new TeamDetail(overview, List.of(), List.of())))
                .isEqualTo("Team: Knicks. Record n/a (home n/a, road n/a).");
    }

    @Test
    void aTeamsGamesAreToldFromItsSide() {
        var overview = new TeamOverview(KNICKS, new TeamRecord("1-2", "1-0", "0-2", 1, 2), "3rd in East", null, "Mike",
                List.of(rosterPlayer("A", "G", "Out"), rosterPlayer("B", null, null)));
        var away = new GameSummary("2", null, new GameStatus(GameState.POST, null, 4, null, null, true),
                new GameTeam(HEAT, Side.HOME, 101, null, null, List.of(), null),
                new GameTeam(KNICKS, Side.AWAY, 100, null, null, List.of(), null), null, null, null);
        var next = game(new GameStatus(GameState.PRE, null, 0, null, null, false), null, null,
                Instant.parse("2026-11-29T17:00:00Z"));
        var live = game(new GameStatus(GameState.IN, null, 1, "9:00", null, false), 5, 6, null);

        assertThat(FactSheets.team(new TeamDetail(
                        overview, List.of(away, game(GameState.POST, 96, 95), game(GameState.CANCELED, null, null)),
                        List.of(next, live))))
                .isEqualTo("""
                Team: Knicks. Record 1-2 (home 1-0, road 0-2). 3rd in East
                Coach: Mike.
                Last games: at MIA L 100-101; vs MIA W 96-95; vs MIA (Scheduled, tip-off TBD).
                Next games: vs MIA (Scheduled, tip-off Sun Nov 29, 12:00 PM ET); vs MIA (In progress, Q1 9:00).
                Roster: A (G) - Out, B (?).""");
    }

    private static RosterPlayer rosterPlayer(String name, @Nullable String position, @Nullable String injury) {
        return new RosterPlayer(name, name, null, position, null, null, null, null, null, null, injury);
    }
}
