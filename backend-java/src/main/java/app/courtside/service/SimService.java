package app.courtside.service;

import app.courtside.cache.Cached;
import app.courtside.cache.Fresh;
import app.courtside.cache.ResponseCache;
import app.courtside.config.CourtsideProperties;
import app.courtside.model.Backtest;
import app.courtside.model.LeagueDay;
import app.courtside.model.Matchup;
import app.courtside.model.RosterPlayer;
import app.courtside.model.SeasonGame;
import app.courtside.model.SeasonSimInput;
import app.courtside.model.TeamStats;
import app.courtside.provider.StatsProvider;
import app.courtside.sim.Backtests;
import app.courtside.sim.Matchups;
import app.courtside.sim.SeasonInputs;
import app.courtside.support.Background;
import java.time.Clock;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeFormatter;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;

/** What the browser needs for its simulations, and how well the model did last season. */
@Service
public class SimService {

    private final StatsProvider provider;
    private final GameService games;
    private final TeamService teams;
    private final PlayerService players;
    private final ResponseCache cache;
    private final CourtsideProperties.Ttl ttl;
    private final Clock clock;

    public SimService(
            StatsProvider provider,
            GameService games,
            TeamService teams,
            PlayerService players,
            ResponseCache cache,
            CourtsideProperties properties,
            Clock clock) {
        this.provider = provider;
        this.games = games;
        this.teams = teams;
        this.players = players;
        this.cache = cache;
        this.ttl = properties.ttl();
        this.clock = clock;
    }

    /** Records, ratings and the games still to play. */
    public Cached<SeasonSimInput> season() {
        return cache.get("season-sim", () -> {
            var loadingCalendar = Background.start(games::calendar);
            var loadingStandings = Background.start(teams::standings);
            // These two only sharpen early ratings and break ties: never fail because of them.
            var loadingLastSeason = Background.start(() -> pointMargins(LeagueDay.season(clock) - 1).value());
            var loadingDivisions = Background.start(() -> divisions().value());
            List<YearMonth> months = loadingCalendar.get().value().dates().stream()
                    .map(day -> YearMonth.from(LocalDate.parse(day, DateTimeFormatter.BASIC_ISO_DATE)))
                    .distinct()
                    .toList();
            var standings = loadingStandings.get().value();
            List<SeasonGame> schedule = provider.seasonGames(months);
            var input = SeasonInputs.build(
                    standings,
                    schedule,
                    clock.instant(),
                    loadingLastSeason.ifSuccessful().orElse(Map.of()),
                    loadingDivisions.ifSuccessful().orElse(Map.of()));
            return new Fresh<>(input, ttl.sim());
        });
    }

    /** Last season replayed through the model. */
    public Cached<Backtest> backtest() {
        int season = LeagueDay.season(clock) - 1;
        return cache.get("backtest:" + season, () -> {
            var loadingGames = Background.start(() -> provider.pastSeason(season));
            var loadingStandings = Background.start(teams::standings);
            var loadingSeasonBefore = Background.start(() -> pointMargins(season - 1));
            var loadingDivisions = Background.start(this::divisions);
            var backtest = Backtests.build(
                    season,
                    loadingGames.get(),
                    loadingStandings.get().value(),
                    loadingSeasonBefore.get().value(),
                    loadingDivisions.get().value(),
                    clock.instant());
            return new Fresh<>(backtest, ttl.history());
        });
    }

    private Cached<Map<String, Double>> pointMargins(int season) {
        return cache.get(
                "margins:" + season,
                () -> new Fresh<>(SeasonInputs.pointMargins(provider.standings(season)), ttl.history()));
    }

    private Cached<Map<String, String>> divisions() {
        return cache.get("divisions", () -> new Fresh<>(provider.divisions(), ttl.teams()));
    }

    /** Two teams' season stats and rotations. */
    public Cached<Matchup> matchup(String awayId, String homeId) {
        var loadingStats = Background.start(this::teamStats);
        var loadingPlayers = Background.start(() -> players.byTeam(LeagueDay.season(clock)));
        var loadingTeams = Background.start(teams::teams);
        var loadingStandings = Background.start(teams::standings);
        // The rosters only add today's injuries: never fail because of them.
        var loadingAway = Background.start(() -> teams.overview(awayId).value().roster());
        var loadingHome = Background.start(() -> teams.overview(homeId).value().roster());
        var stats = loadingStats.get();
        var byTeam = loadingPlayers.get();
        var league = loadingTeams.get();
        var standings = loadingStandings.get();
        var rosters = new HashMap<String, List<RosterPlayer>>();
        loadingAway.ifSuccessful().ifPresent(roster -> rosters.put(awayId, roster));
        loadingHome.ifSuccessful().ifPresent(roster -> rosters.put(homeId, roster));

        var matchup = Matchups.build(
                awayId, homeId, league.value().teams(), stats.value(), byTeam.value(), standings.value(), rosters);
        return Cached.merge(matchup, List.of(stats, byTeam, league, standings));
    }

    private Cached<Map<String, TeamStats>> teamStats() {
        return cache.get("team-stats", () -> new Fresh<>(provider.teamStats(), ttl.season()));
    }
}
