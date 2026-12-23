package app.courtside.service;

import static org.assertj.core.api.Assertions.assertThat;

import app.courtside.config.CourtsideProperties;
import app.courtside.model.GameState;
import app.courtside.model.GameStatus;
import app.courtside.model.GameSummary;
import app.courtside.model.GameTeam;
import app.courtside.model.TeamRef;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class CachePolicyTest {

    private static final Instant NOW = Instant.parse("2026-11-28T20:00:00Z");

    private final CachePolicy policy = new CachePolicy(
            new CourtsideProperties.Ttl(
                    seconds(30), seconds(600), seconds(86_400), seconds(1), seconds(1), seconds(1), seconds(900),
                    seconds(1), seconds(1), seconds(1), seconds(1), seconds(1), seconds(1)),
            Clock.fixed(NOW, ZoneOffset.UTC));

    private static Duration seconds(long seconds) {
        return Duration.ofSeconds(seconds);
    }

    private static GameStatus status(GameState state) {
        return new GameStatus(state, null, 0, null, null, false);
    }

    @ParameterizedTest
    @CsvSource({"IN, 30", "POST, 86400", "CANCELED, 86400", "POSTPONED, 600"})
    void dependsOnTheStateOfTheGame(GameState state, long expected) {
        assertThat(policy.game(status(state), NOW)).isEqualTo(seconds(expected));
    }

    @ParameterizedTest(name = "tip-off in {0} minutes: {1} s")
    @CsvSource({"180, 600", "20, 300", "10, 30", "-10, 30"})
    void anUpcomingGameExpiresWhenTheTipOffWindowOpens(long minutesToTipOff, long expected) {
        assertThat(policy.game(status(GameState.PRE), NOW.plus(Duration.ofMinutes(minutesToTipOff))))
                .isEqualTo(seconds(expected));
    }

    private static GameSummary game(GameState state, Duration untilTipOff) {
        var team = new TeamRef("1", "A", "A", "A", null, null, null, null, null);
        var home = new GameTeam(team, GameTeam.Side.HOME, null, null, null, List.of(), null);
        var away = new GameTeam(team, GameTeam.Side.AWAY, null, null, null, List.of(), null);
        return new GameSummary("1", NOW.plus(untilTipOff), status(state), home, away, null, null, null);
    }

    @Test
    void aTeamsScheduleFollowsItsLiveOrNextGame() {
        var finished = game(GameState.POST, Duration.ofDays(-1));
        assertThat(policy.schedule(List.of())).isEqualTo(seconds(900));
        assertThat(policy.schedule(List.of(finished))).isEqualTo(seconds(900));
        assertThat(policy.schedule(List.of(finished, game(GameState.PRE, Duration.ofDays(1))))).isEqualTo(seconds(600));
        assertThat(policy.schedule(List.of(finished, game(GameState.PRE, Duration.ofMinutes(20))))).isEqualTo(seconds(300));
        assertThat(policy.schedule(List.of(game(GameState.IN, Duration.ZERO), game(GameState.PRE, Duration.ofDays(2)))))
                .isEqualTo(seconds(30));
    }

    @Test
    void aGameWithoutADateIsRefreshedLikeAnUpcomingOne() {
        assertThat(policy.game(status(GameState.PRE), null)).isEqualTo(seconds(600));
    }
}
