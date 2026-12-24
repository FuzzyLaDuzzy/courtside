package app.courtside.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import app.courtside.cache.Cached;
import app.courtside.cache.Cached.Status;
import app.courtside.cache.ResponseCache;
import app.courtside.model.GameDetail;
import app.courtside.model.GameState;
import app.courtside.model.GameStatus;
import app.courtside.model.GameSummary;
import app.courtside.model.GameTeam;
import app.courtside.model.TeamRef;
import app.courtside.service.GameService;
import app.courtside.service.PlayerService;
import app.courtside.service.TeamService;
import app.courtside.support.RateLimitedException;
import app.courtside.support.RateLimiter;
import java.time.Clock;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.Test;

/** What needs time to pass; the rest is in AiApiTest. */
class AiServiceTest {

    private final AtomicLong nanos = new AtomicLong();

    @Test
    void aVisitorOverTheLimitGetsTheLastLiveTake() {
        var side = new GameTeam(
                new TeamRef("18", "NY", "Knicks", "Knicks", null, null, null, null, null),
                GameTeam.Side.HOME, 1, null, null, List.of(), null);
        var game = new GameSummary(
                "1", null, new GameStatus(GameState.IN, null, 1, null, null, false), side, side, null, null, null);
        var detail = new GameDetail(
                game, null, List.of(), List.of(), null, List.of(), null, List.of(), List.of(), List.of(), List.of());
        var games = mock(GameService.class);
        when(games.game(anyString())).thenReturn(new Cached<>(detail, Status.HIT, Duration.ZERO));
        var limiter = new RateLimiter("questions", 1, 100, Clock.systemUTC(), () -> 0); // its minute never ends
        var ai = new AiService(games, mock(TeamService.class), mock(PlayerService.class),
                new ResponseCache(10, Duration.ofDays(1), nanos::get), Clock.systemUTC(), new DemoChat(), limiter, limiter);

        var first = ai.story("1", "visitor");
        nanos.addAndGet(Duration.ofSeconds(181).toNanos());
        assertThat(ai.story("1", "visitor")).isEqualTo(new Cached<>(first.value(), Status.STALE, Duration.ZERO));
        assertThatThrownBy(() -> ai.story("2", "visitor")).isInstanceOf(RateLimitedException.class);
    }
}
