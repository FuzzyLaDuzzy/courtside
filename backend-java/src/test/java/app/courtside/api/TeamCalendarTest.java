package app.courtside.api;

import static org.assertj.core.api.Assertions.assertThat;

import app.courtside.model.GameState;
import app.courtside.model.GameStatus;
import app.courtside.model.GameSummary;
import app.courtside.model.GameTeam;
import app.courtside.model.GameTeam.Side;
import app.courtside.model.TeamRef;
import app.courtside.model.TeamSchedule;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.Test;

class TeamCalendarTest {

    private static final TeamRef KNICKS = team("18", "Knicks", "New York Knicks");
    private static final TeamRef HEAT = team("14", "Heat", "Miami Heat");
    private static final Instant TIP_OFF = Instant.parse("2026-11-27T00:30:00Z");

    private static TeamRef team(String id, String name, String displayName) {
        return new TeamRef(id, name, name, displayName, null, null, null, null, null);
    }

    private static GameTeam side(TeamRef team, Side side, @Nullable Integer score) {
        return new GameTeam(team, side, score, null, null, List.of(), null);
    }

    private static GameSummary game(String id, @Nullable Instant date, GameState state, GameTeam home, GameTeam away) {
        return game(id, date, state, home, away, null, null);
    }

    private static GameSummary game(
            String id, @Nullable Instant date, GameState state, GameTeam home, GameTeam away,
            @Nullable String venue, @Nullable String tv) {
        return new GameSummary(id, date, new GameStatus(state, null, 0, null, null, false), home, away, venue, tv, null);
    }

    private static String feed(GameSummary... games) {
        return TeamCalendar.write(
                new TeamSchedule(KNICKS, List.of(games)), "https://example.test", Instant.parse("2026-12-12T15:00:00Z"));
    }

    private static String unfold(String feed) {
        return feed.replace("\r\n ", "");
    }

    @Test
    void hasAnEventForEachGameWithADate() {
        String feed = feed(
                game("401", TIP_OFF, GameState.PRE, side(KNICKS, Side.HOME, null), side(HEAT, Side.AWAY, null)),
                game("402", null, GameState.PRE, side(KNICKS, Side.HOME, null), side(HEAT, Side.AWAY, null)));
        assertThat(feed).startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n").endsWith("END:VCALENDAR\r\n");
        assertThat(feed).containsOnlyOnce("BEGIN:VEVENT").contains("X-WR-CALNAME:New York Knicks\r\n");
        assertThat(feed).contains(
                "UID:401@courtside\r\nDTSTAMP:20261212T150000Z\r\nDTSTART:20261127T003000Z\r\nDTEND:20261127T030000Z\r\n",
                "SUMMARY:Knicks vs Heat\r\n",
                "URL:https://example.test/game/401\r\n");
    }

    @Test
    void theTitleSaysWhereAndHowItEnded() {
        String feed = feed(
                game("1", TIP_OFF, GameState.POST, side(HEAT, Side.HOME, 108), side(KNICKS, Side.AWAY, 105)),
                game("2", TIP_OFF, GameState.POST, side(KNICKS, Side.HOME, 112), side(HEAT, Side.AWAY, 104)),
                game("3", TIP_OFF, GameState.POSTPONED, side(KNICKS, Side.HOME, null), side(HEAT, Side.AWAY, null)),
                game("4", TIP_OFF, GameState.CANCELED, side(KNICKS, Side.HOME, null), side(HEAT, Side.AWAY, null)));
        assertThat(feed).contains(
                "SUMMARY:Knicks @ Heat (L 105-108)\r\n",
                "SUMMARY:Knicks vs Heat (W 112-104)\r\n",
                "SUMMARY:Knicks vs Heat (postponed)\r\n");
        assertThat(feed).containsOnlyOnce("STATUS:CANCELLED");
        assertThat(feed.indexOf("STATUS:CANCELLED")).isGreaterThan(feed.indexOf("UID:4@courtside"));
    }

    @Test
    void textIsEscapedAndLongLinesAreFoldedWithoutSplittingACharacter() {
        String tv = "ESPN, ABC; canal português " + "🏀".repeat(30) + " e mais uma lista muito comprida de canais";
        String feed = feed(game(
                "1", TIP_OFF, GameState.PRE, side(KNICKS, Side.HOME, null), side(HEAT, Side.AWAY, null), "Arena, Hall; North", tv));
        assertThat(feed.split("\r\n")).allSatisfy(line ->
                assertThat(line.getBytes(StandardCharsets.UTF_8).length).isLessThanOrEqualTo(75));
        assertThat(unfold(feed)).contains(
                "LOCATION:Arena\\, Hall\\; North\r\n",
                "DESCRIPTION:TV: " + tv.replace(",", "\\,").replace(";", "\\;") + "\\nhttps://example.test/game/1\r\n");
    }
}
