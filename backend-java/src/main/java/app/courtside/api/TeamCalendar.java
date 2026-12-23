package app.courtside.api;

import app.courtside.model.GameState;
import app.courtside.model.GameSummary;
import app.courtside.model.GameTeam;
import app.courtside.model.GameTeam.Side;
import app.courtside.model.TeamRef;
import app.courtside.model.TeamSchedule;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Collectors;

/** A team's games as an iCalendar feed (RFC 5545) that phone calendars can subscribe to. */
final class TeamCalendar {

    private static final Duration GAME_LENGTH = Duration.ofMinutes(150);

    /** How often calendar apps should fetch the feed again (they may wait longer). */
    private static final String REFRESH = "PT6H";

    /** The longest line, in bytes. */
    private static final int MAX_LINE = 75;

    private static final DateTimeFormatter TIMESTAMP =
            DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'").withZone(ZoneOffset.UTC);

    private TeamCalendar() {}

    /**
     * Every game with a date, as an event titled from the team's side: "Knicks @ Heat (L 105-108)".
     *
     * @param site where the links go: "https://example.com"
     */
    static String write(TeamSchedule schedule, String site, Instant now) {
        var lines = new ArrayList<>(List.of(
                "BEGIN:VCALENDAR",
                "VERSION:2.0",
                "PRODID:-//Courtside//Team schedule//EN",
                "CALSCALE:GREGORIAN",
                "METHOD:PUBLISH",
                "X-WR-CALNAME:" + escape(schedule.team().displayName()),
                "REFRESH-INTERVAL;VALUE=DURATION:" + REFRESH,
                "X-PUBLISHED-TTL:" + REFRESH));
        for (GameSummary game : schedule.games()) {
            Instant start = game.date();
            if (start != null) {
                addEvent(lines, game, start, schedule.team(), site + "/game/" + game.id(), now);
            }
        }
        lines.add("END:VCALENDAR");
        return lines.stream().map(line -> fold(line) + "\r\n").collect(Collectors.joining());
    }

    private static void addEvent(
            List<String> lines, GameSummary game, Instant start, TeamRef team, String link, Instant now) {
        lines.add("BEGIN:VEVENT");
        lines.add("UID:" + game.id() + "@courtside");
        lines.add("DTSTAMP:" + TIMESTAMP.format(now));
        lines.add("DTSTART:" + TIMESTAMP.format(start));
        lines.add("DTEND:" + TIMESTAMP.format(start.plus(GAME_LENGTH)));
        lines.add("SUMMARY:" + escape(title(game, team)));
        if (game.venue() != null) {
            lines.add("LOCATION:" + escape(game.venue()));
        }
        lines.add("DESCRIPTION:" + escape(game.broadcast() == null ? link : "TV: " + game.broadcast() + "\n" + link));
        lines.add("URL:" + link);
        if (game.status().state() == GameState.CANCELED) {
            lines.add("STATUS:CANCELLED");
        }
        lines.add("END:VEVENT");
    }

    private static String title(GameSummary game, TeamRef team) {
        boolean home = game.home().team().id().equals(team.id());
        GameTeam ours = home ? game.home() : game.away();
        GameTeam theirs = home ? game.away() : game.home();
        String title = "%s %s %s".formatted(
                ours.team().name(), ours.homeAway() == Side.HOME ? "vs" : "@", theirs.team().name());
        Integer us = ours.score();
        Integer them = theirs.score();
        return switch (game.status().state()) {
            case POST -> us == null || them == null
                    ? title
                    : "%s (%s %d-%d)".formatted(title, us > them ? "W" : "L", us, them);
            case POSTPONED -> title + " (postponed)";
            default -> title;
        };
    }

    private static String escape(String text) {
        return text.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n");
    }

    /** Longer lines go on in the next one, after a space. Never splits a character. */
    private static String fold(String line) {
        var folded = new StringBuilder();
        int size = 0;
        for (int character : line.codePoints().toArray()) {
            String text = Character.toString(character);
            int bytes = text.getBytes(StandardCharsets.UTF_8).length;
            if (size + bytes > MAX_LINE) {
                folded.append("\r\n ");
                size = 1;
            }
            folded.append(text);
            size += bytes;
        }
        return folded.toString();
    }
}
