package app.courtside.service;

import app.courtside.cache.Cached;
import app.courtside.cache.Fresh;
import app.courtside.cache.ResponseCache;
import app.courtside.config.CourtsideProperties;
import app.courtside.model.Calendar;
import app.courtside.model.DayRatings;
import app.courtside.model.GameDetail;
import app.courtside.model.GameRating;
import app.courtside.model.Scoreboard;
import app.courtside.provider.StatsProvider;
import java.time.Clock;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.springframework.stereotype.Service;

/** Scoreboards, the calendar and single games. */
@Service
public class GameService {

    private final StatsProvider provider;
    private final ResponseCache cache;
    private final CourtsideProperties.Ttl ttl;
    private final CachePolicy policy;

    public GameService(StatsProvider provider, ResponseCache cache, CourtsideProperties properties, Clock clock) {
        this.provider = provider;
        this.cache = cache;
        this.ttl = properties.ttl();
        this.policy = new CachePolicy(ttl, clock);
    }

    public Cached<Scoreboard> scoreboard(LocalDate day) {
        return cache.get("scoreboard:" + day, () -> {
            Scoreboard board = provider.scoreboard(day);
            return new Fresh<>(board, policy.games(board.games()));
        });
    }

    public Cached<Calendar> calendar() {
        return cache.get("calendar", () -> new Fresh<>(provider.calendar(), ttl.calendar()));
    }

    public Cached<GameDetail> game(String gameId) {
        return cache.get("game:" + gameId, () -> {
            GameDetail detail = provider.game(gameId);
            return new Fresh<>(detail, policy.game(detail.game().status(), detail.game().date()));
        });
    }

    /** How exciting each started game of a day is, from its play-by-play. Games that fail to load are left out. */
    public Cached<DayRatings> ratings(LocalDate day) {
        Cached<Scoreboard> board = scoreboard(day);
        List<Future<Cached<GameDetail>>> loads;
        try (var threads = Executors.newVirtualThreadPerTaskExecutor()) { // close() waits for all of them
            loads = board.value().games().stream()
                    .filter(game -> game.status().started())
                    .map(game -> threads.submit(() -> game(game.id())))
                    .toList();
        }
        List<Cached<GameDetail>> games = loads.stream()
                .filter(load -> load.state() == Future.State.SUCCESS)
                .map(Future::resultNow)
                .toList();
        List<GameRating> ratings =
                games.stream().map(game -> game.value().rating()).filter(Objects::nonNull).toList();

        var parts = new ArrayList<Cached<?>>(games);
        parts.add(board);
        return Cached.merge(new DayRatings(day.format(DateTimeFormatter.BASIC_ISO_DATE), ratings), parts);
    }
}
