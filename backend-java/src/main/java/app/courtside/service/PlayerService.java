package app.courtside.service;

import app.courtside.cache.Cached;
import app.courtside.cache.Fresh;
import app.courtside.cache.ResponseCache;
import app.courtside.config.CourtsideProperties;
import app.courtside.model.LeagueDay;
import app.courtside.model.LeagueLeaders;
import app.courtside.model.PlayerDetail;
import app.courtside.model.PlayerGame;
import app.courtside.model.PlayerOverview;
import app.courtside.model.PlayerSeasons;
import app.courtside.model.SearchResults;
import app.courtside.model.SimPlayer;
import app.courtside.provider.StatsProvider;
import app.courtside.support.Background;
import java.time.Clock;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;

/** Players: their pages and careers, the search, the league's leaders and everyone's averages. */
@Service
public class PlayerService {

    private final StatsProvider provider;
    private final ResponseCache cache;
    private final CourtsideProperties.Ttl ttl;
    private final Clock clock;

    public PlayerService(StatsProvider provider, ResponseCache cache, CourtsideProperties properties, Clock clock) {
        this.provider = provider;
        this.cache = cache;
        this.ttl = properties.ttl();
        this.clock = clock;
    }

    /** The bio and averages are kept for hours and the game log for minutes. */
    public Cached<PlayerDetail> player(String playerId) {
        var loadingOverview = Background.start(() -> overview(playerId));
        var loadingGames = Background.start(() -> games(playerId));
        var overview = loadingOverview.get();
        var games = loadingGames.get();
        return Cached.merge(new PlayerDetail(overview.value(), games.value()), List.of(overview, games));
    }

    private Cached<PlayerOverview> overview(String playerId) {
        return cache.get("player:" + playerId, () -> new Fresh<>(provider.playerOverview(playerId), ttl.season()));
    }

    private Cached<List<PlayerGame>> games(String playerId) {
        return cache.get("gamelog:" + playerId, () -> new Fresh<>(provider.playerGames(playerId), ttl.gamelog()));
    }

    public Cached<PlayerSeasons> seasons(String playerId) {
        return cache.get("career:" + playerId, () -> new Fresh<>(provider.playerSeasons(playerId), ttl.season()));
    }

    public Cached<LeagueLeaders> leaders() {
        return cache.get("leaders", () -> new Fresh<>(provider.leaders(), ttl.season()));
    }

    /** @param query in lower case, with single spaces */
    public Cached<SearchResults> search(String query) {
        return cache.get(
                "search:" + query,
                () -> new Fresh<>(new SearchResults(query, provider.searchPlayers(query)), ttl.search()));
    }

    /** Everyone's averages in a season, by the id of each team they played for. */
    public Cached<Map<String, List<SimPlayer>>> byTeam(int season) {
        if (season == LeagueDay.season(clock)) {
            return cache.get("player-stats", () -> new Fresh<>(provider.playersByTeam(), ttl.season()));
        }
        return cache.get("season-players:" + season, () -> new Fresh<>(provider.playersByTeam(season), ttl.history()));
    }
}
