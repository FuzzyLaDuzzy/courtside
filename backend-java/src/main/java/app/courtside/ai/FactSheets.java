package app.courtside.ai;

import app.courtside.model.GameDetail;
import app.courtside.model.GameDetail.BoxPlayer;
import app.courtside.model.GameDetail.TeamBox;
import app.courtside.model.GameDetail.TeamLeaders;
import app.courtside.model.GamePhase;
import app.courtside.model.GameState;
import app.courtside.model.GameStatus;
import app.courtside.model.GameSummary;
import app.courtside.model.GameTeam;
import app.courtside.model.LeagueLeaders;
import app.courtside.model.PlayerDetail;
import app.courtside.model.PlayerGame;
import app.courtside.model.PlayerProfile;
import app.courtside.model.Scoreboard;
import app.courtside.model.SeasonAverages;
import app.courtside.model.Standings;
import app.courtside.model.StandingsEntry;
import app.courtside.model.StatLine;
import app.courtside.model.TeamDetail;
import app.courtside.model.TeamRecord;
import app.courtside.model.TeamRef;
import app.courtside.support.Rounding;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.jspecify.annotations.Nullable;

/**
 * Courtside's data as short plain text. It's all a model gets to see and use, which keeps its answers
 * accurate and the prompts small enough for a free quota.
 */
final class FactSheets {

    /** The league lists its games in US Eastern time. */
    private static final ZoneId EASTERN = ZoneId.of("America/New_York");

    private static final DateTimeFormatter TIP_OFF =
            DateTimeFormatter.ofPattern("EEE MMM d, h:mm a 'ET'", Locale.US).withZone(EASTERN);
    private static final DateTimeFormatter DAY = DateTimeFormatter.ISO_LOCAL_DATE.withZone(EASTERN);

    private static final int QUARTERS = 4;
    private static final int TOP_PLAYERS = 3;
    private static final int TOP_LEADERS = 5;
    private static final int LAST_GAMES = 5;

    private FactSheets() {}

    // ------------------------------------------------------------------ a game

    static String game(GameDetail detail) {
        GameSummary game = detail.game();
        GameTeam away = game.away();
        GameTeam home = game.home();
        String awayName = away.team().abbreviation();
        String homeName = home.team().abbreviation();
        var lines = new ArrayList<String>();

        lines.add("Game: %s at %s. Status: %s.".formatted(name(away), name(home), status(game)));
        if (game.status().started()) {
            lines.add("Score: %s %s, %s %s.".formatted(awayName, number(away.score()), homeName, number(home.score())));
        }
        if (!away.linescores().isEmpty() || !home.linescores().isEmpty()) {
            lines.add("By quarter: %s %s; %s %s.".formatted(awayName, away.linescores(), homeName, home.linescores()));
        }
        String context = Stream.of(game.note(), game.venue() == null ? null : "at " + game.venue())
                .filter(Objects::nonNull)
                .collect(Collectors.joining("; "));
        if (!context.isEmpty()) {
            lines.add("Context: " + context + ".");
        }
        for (GameTeam side : List.of(away, home)) {
            detail.teams().stream()
                    .filter(box -> box.teamId().equals(side.team().id()))
                    .forEach(box -> lines.addAll(box(box, side.team().abbreviation())));
        }
        if (game.status().state() == GameState.PRE) {
            detail.leaders().stream()
                    .filter(team -> !team.leaders().isEmpty())
                    .forEach(team -> lines.add(leaders(team, away.team(), home.team())));
        }
        return String.join("\n", lines);
    }

    private static List<String> box(TeamBox box, String team) {
        var lines = new ArrayList<String>();
        if (box.stats() != null) {
            var stats = box.stats();
            StatLine line = stats.line();
            lines.add(("%s team stats: FG %s, 3P %s, FT %s, %s reb, %s ast, %s turnovers, %s paint pts, "
                            + "%s fast-break pts, largest lead %s.")
                    .formatted(
                            team,
                            percentage(line.fgm(), line.fga()),
                            percentage(line.tpm(), line.tpa()),
                            percentage(line.ftm(), line.fta()),
                            number(line.reb()),
                            number(line.ast()),
                            number(line.tov()),
                            number(stats.pointsInPaint()),
                            number(stats.fastBreakPoints()),
                            number(stats.largestLead())));
        }
        if (box.season() != null) {
            var season = box.season();
            lines.add("%s season averages: %s pts, %s allowed, FG %s%%, 3P %s%%, %s reb, %s ast; streak %s, last 10 %s."
                    .formatted(
                            team,
                            number(season.points()),
                            number(season.pointsAgainst()),
                            number(season.fgPct()),
                            number(season.tpPct()),
                            number(season.rebounds()),
                            number(season.assists()),
                            or(season.streak(), "n/a"),
                            or(season.lastTen(), "n/a")));
        }
        List<String> best = box.players().stream()
                .filter(player -> player.stats() != null && !player.didNotPlay())
                .sorted(Comparator.comparingDouble((BoxPlayer player) -> gameScore(player.stats())).reversed())
                .limit(TOP_PLAYERS)
                .map(player -> performance(player, team))
                .toList();
        if (!best.isEmpty()) {
            lines.add(team + " top performers:");
            lines.addAll(best);
        }
        return lines;
    }

    private static String performance(BoxPlayer player, String team) {
        StatLine stats = player.stats();
        var parts = new ArrayList<>(List.of(
                number(stats.points()) + " pts",
                number(stats.reb()) + " reb",
                number(stats.ast()) + " ast",
                number(stats.fgm()) + "-" + number(stats.fga()) + " FG",
                number(stats.tpm()) + "-" + number(stats.tpa()) + " 3PT"));
        if (orZero(stats.stl()) != 0) {
            parts.add(stats.stl() + " stl");
        }
        if (orZero(stats.blk()) != 0) {
            parts.add(stats.blk() + " blk");
        }
        if (stats.minutes() != null) {
            parts.add(stats.minutes() + " min");
        }
        if (stats.plusMinus() != null) {
            parts.add("%+d".formatted(stats.plusMinus()));
        }
        return "- %s (%s): %s".formatted(player.name(), team, String.join(", ", parts));
    }

    /** John Hollinger's Game Score: a box score line as one number. */
    private static double gameScore(StatLine stats) {
        int defensive = stats.dreb() != null ? stats.dreb() : Math.max(0, orZero(stats.reb()) - orZero(stats.oreb()));
        return orZero(stats.points())
                + 0.4 * orZero(stats.fgm())
                - 0.7 * orZero(stats.fga())
                - 0.4 * (orZero(stats.fta()) - orZero(stats.ftm()))
                + 0.7 * orZero(stats.oreb())
                + 0.3 * defensive
                + orZero(stats.stl())
                + 0.7 * orZero(stats.ast())
                + 0.7 * orZero(stats.blk())
                - 0.4 * orZero(stats.pf())
                - orZero(stats.tov());
    }

    private static String leaders(TeamLeaders entry, TeamRef away, TeamRef home) {
        String team = Stream.of(away, home)
                .filter(side -> side.id().equals(entry.teamId()))
                .map(TeamRef::abbreviation)
                .findFirst()
                .orElse(entry.teamId());
        return "%s season leaders: %s.".formatted(team, entry.leaders().stream()
                .map(leader -> leader.name() + " " + leader.value() + " " + leader.stat())
                .collect(Collectors.joining(", ")));
    }

    /** "Miami Heat (MIA, 11-7)" */
    private static String name(GameTeam side) {
        String record = side.record() == null ? "" : ", " + side.record();
        return side.team().displayName() + " (" + side.team().abbreviation() + record + ")";
    }

    private static String status(GameSummary game) {
        GameStatus status = game.status();
        int overtimes = status.period() - QUARTERS;
        String period = status.period() == 0 ? "" : overtimes > 0 ? "OT" + overtimes : "Q" + status.period();
        return switch (status.state()) {
            case POST -> overtimes > 0 ? "Final (" + period + ")" : "Final";
            case IN -> status.phase() == GamePhase.HALFTIME
                    ? "Halftime"
                    : ("In progress, " + period + " " + or(status.clock(), "")).strip();
            case PRE, POSTPONED, CANCELED -> "Scheduled, tip-off " + tipOff(game.date());
        };
    }

    private static String tipOff(@Nullable Instant date) {
        return date == null ? "TBD" : TIP_OFF.format(date);
    }

    // -------------------------------------------------------------- the league

    static String standings(Standings standings) {
        return "Standings (seed. team W-L, games behind, streak):\n" + standings.conferences().stream()
                .map(conference -> conference.name() + ": " + conference.entries().stream()
                        .map(FactSheets::place)
                        .collect(Collectors.joining("; ")))
                .collect(Collectors.joining("\n"));
    }

    private static String place(StandingsEntry entry) {
        return "%s. %s %d-%d, GB %s, %s".formatted(
                orZero(entry.seed()) == 0 ? "?" : entry.seed(),
                entry.team().displayName(),
                entry.wins(),
                entry.losses(),
                number(entry.gamesBehind()),
                or(entry.streak(), "-"));
    }

    static String leaders(LeagueLeaders leaders) {
        return "League leaders:\n" + leaders.categories().stream()
                .map(category -> category.title() + ": " + category.leaders().stream()
                        .limit(TOP_LEADERS)
                        .map(leader -> "%d. %s (%s) %s".formatted(
                                leader.rank(),
                                leader.name(),
                                leader.team() == null ? "?" : leader.team().abbreviation(),
                                leader.displayValue()))
                        .collect(Collectors.joining("; ")))
                .collect(Collectors.joining("\n"));
    }

    /** @param when "today" */
    static String scoreboard(Scoreboard board, String when) {
        String games = board.games().isEmpty()
                ? "none"
                : board.games().stream().map(FactSheets::result).collect(Collectors.joining("; "));
        return "Games %s (%s): %s.".formatted(when, board.date(), games);
    }

    private static String result(GameSummary game) {
        String away = game.away().team().abbreviation();
        String home = game.home().team().abbreviation();
        if (game.status().started()) {
            away += " " + number(game.away().score());
            home += " " + number(game.home().score());
        }
        return "%s at %s (%s)".formatted(away, home, status(game));
    }

    // -------------------------------------------------------- players and teams

    static String player(PlayerDetail player) {
        PlayerProfile profile = player.overview().profile();
        var lines = new ArrayList<String>();
        lines.add("Player: %s, %s, %s, age %s".formatted(
                        profile.name(),
                        or(profile.position(), "position n/a"),
                        profile.team() == null ? "no team" : profile.team().displayName(),
                        number(profile.age()))
                + (profile.experience() == null ? "" : ", " + profile.experience()));
        if (profile.injury() != null) {
            lines.add("Injury status: " + profile.injury() + ".");
        }
        if (player.overview().averages() != null) {
            lines.add(averages("This season", player.overview().averages()));
        }
        if (player.overview().career() != null) {
            lines.add(averages("Career", player.overview().career()));
        }
        if (!player.games().isEmpty()) {
            lines.add("Last games (newest first):");
            player.games().stream().limit(LAST_GAMES).map(FactSheets::lineOfTheGame).forEach(lines::add);
        }
        return String.join("\n", lines);
    }

    private static String averages(String when, SeasonAverages averages) {
        return ("%s averages (%s games): %s pts, %s reb, %s ast, %s stl, %s blk, FG %s%%, 3P %s%%, FT %s%%, %s min.")
                .formatted(
                        when,
                        number(averages.gamesPlayed()),
                        number(averages.points()),
                        number(averages.rebounds()),
                        number(averages.assists()),
                        number(averages.steals()),
                        number(averages.blocks()),
                        number(averages.fgPct()),
                        number(averages.tpPct()),
                        number(averages.ftPct()),
                        number(averages.minutes()));
    }

    private static String lineOfTheGame(PlayerGame game) {
        StatLine stats = game.stats();
        return "- %s %s %s %s: %s pts, %s reb, %s ast, %s-%s FG".formatted(
                game.date() == null ? "?" : DAY.format(game.date()),
                Boolean.TRUE.equals(game.home()) ? "vs" : "at",
                game.opponent() == null ? "?" : game.opponent().abbreviation(),
                game.result() == null
                        ? ""
                        : game.result() + " " + number(game.teamScore()) + "-" + number(game.opponentScore()),
                number(stats.points()),
                number(stats.reb()),
                number(stats.ast()),
                number(stats.fgm()),
                number(stats.fga()));
    }

    static String team(TeamDetail detail) {
        TeamRef team = detail.overview().team();
        TeamRecord record = detail.overview().record();
        var lines = new ArrayList<String>();
        lines.add("Team: %s. Record %s (home %s, road %s). %s".formatted(
                        team.displayName(),
                        or(record.overall(), "n/a"),
                        or(record.home(), "n/a"),
                        or(record.road(), "n/a"),
                        or(detail.overview().standing(), ""))
                .strip());
        if (detail.overview().coach() != null) {
            lines.add("Coach: " + detail.overview().coach() + ".");
        }
        if (!detail.lastGames().isEmpty()) {
            lines.add("Last games: " + games(detail.lastGames(), team) + ".");
        }
        if (!detail.nextGames().isEmpty()) {
            lines.add("Next games: " + games(detail.nextGames(), team) + ".");
        }
        if (!detail.overview().roster().isEmpty()) {
            lines.add("Roster: " + detail.overview().roster().stream()
                    .map(player -> player.name() + " (" + or(player.position(), "?") + ")"
                            + (player.injury() == null ? "" : " - " + player.injury()))
                    .collect(Collectors.joining(", ")) + ".");
        }
        return String.join("\n", lines);
    }

    /** As the team sees them: "vs MIA L 105-108; at BOS W 99-98". */
    private static String games(List<GameSummary> games, TeamRef team) {
        return games.stream()
                .map(game -> {
                    boolean atHome = game.home().team().id().equals(team.id());
                    GameTeam us = atHome ? game.home() : game.away();
                    GameTeam them = atHome ? game.away() : game.home();
                    String outcome = game.status().state() == GameState.POST
                            ? (orZero(us.score()) > orZero(them.score()) ? "W " : "L ")
                                    + number(us.score()) + "-" + number(them.score())
                            : "(" + status(game) + ")";
                    return (atHome ? "vs " : "at ") + them.team().abbreviation() + " " + outcome;
                })
                .collect(Collectors.joining("; "));
    }

    // ----------------------------------------------------------------- numbers

    private static String number(@Nullable Integer value) {
        return value == null ? "n/a" : value.toString();
    }

    private static String number(@Nullable Double value) {
        return value == null ? "n/a" : Rounding.fixed(value, 1);
    }

    private static String percentage(@Nullable Integer made, @Nullable Integer attempted) {
        return made == null || orZero(attempted) == 0 ? "n/a" : Rounding.fixed(100.0 * made / attempted, 1) + "%";
    }

    private static int orZero(@Nullable Integer value) {
        return value == null ? 0 : value;
    }

    private static String or(@Nullable String text, String otherwise) {
        return text == null || text.isEmpty() ? otherwise : text;
    }
}
