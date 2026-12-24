package app.courtside.service;

import app.courtside.cache.Cached;
import app.courtside.cache.Fresh;
import app.courtside.cache.ResponseCache;
import app.courtside.config.CourtsideProperties;
import app.courtside.model.CareerSplit;
import app.courtside.model.GameState;
import app.courtside.model.GameSummary;
import app.courtside.model.PlayerSeasons;
import app.courtside.model.SimPlayer;
import app.courtside.model.Standings;
import app.courtside.model.TeamDetail;
import app.courtside.model.TeamList;
import app.courtside.model.TeamOverview;
import app.courtside.model.TeamRef;
import app.courtside.model.TeamSchedule;
import app.courtside.model.TeamSeason;
import app.courtside.provider.NotFoundException;
import app.courtside.provider.StatsProvider;
import app.courtside.support.Background;
import java.time.Clock;
import java.time.Duration;
import java.util.Comparator;
import java.util.List;
import java.util.Set;
import org.springframework.stereotype.Service;

/** Teams: the list, their pages, schedules and past seasons. And the standings. */
@Service
public class TeamService {

    /** How many finished, and how many coming, games a team's page has. */
    private static final int PAGE_GAMES = 5;

    private static final Set<GameState> COMING = Set.of(GameState.IN, GameState.PRE, GameState.POSTPONED);

    private final StatsProvider provider;
    private final PlayerService players;
    private final ResponseCache cache;
    private final CourtsideProperties.Ttl ttl;
    private final CachePolicy policy;
    private final Clock clock;

    public TeamService(
            StatsProvider provider,
            PlayerService players,
            ResponseCache cache,
            CourtsideProperties properties,
            Clock clock) {
        this.provider = provider;
        this.players = players;
        this.cache = cache;
        this.ttl = properties.ttl();
        this.policy = new CachePolicy(ttl, clock);
        this.clock = clock;
    }

    public Cached<TeamList> teams() {
        return cache.get("teams", () -> new Fresh<>(new TeamList(provider.teams()), ttl.teams()));
    }

    public Cached<Standings> standings() {
        return cache.get("standings", () -> new Fresh<>(provider.standings(), ttl.standings()));
    }

    public Cached<TeamDetail> team(String teamId) {
        var loadingOverview = Background.start(() -> overview(teamId));
        var loadingGames = Background.start(() -> games(teamId));
        var overview = loadingOverview.get();
        var games = loadingGames.get();
        List<GameSummary> finished =
                games.value().stream().filter(game -> game.status().state() == GameState.POST).toList();
        List<GameSummary> coming =
                games.value().stream().filter(game -> COMING.contains(game.status().state())).toList();
        var detail = new TeamDetail(
                overview.value(),
                finished.reversed().stream().limit(PAGE_GAMES).toList(),
                coming.stream().limit(PAGE_GAMES).toList());
        return Cached.merge(detail, List.of(overview, games));
    }

    public Cached<TeamSchedule> schedule(String teamId) {
        var loadingOverview = Background.start(() -> overview(teamId));
        var loadingGames = Background.start(() -> games(teamId));
        var overview = loadingOverview.get();
        var games = loadingGames.get();
        return Cached.merge(new TeamSchedule(overview.value().team(), games.value()), List.of(overview, games));
    }

    private Cached<TeamOverview> overview(String teamId) {
        return cache.get("team:" + teamId, () -> new Fresh<>(provider.teamOverview(teamId), ttl.roster()));
    }

    private Cached<List<GameSummary>> games(String teamId) {
        return cache.get("schedule:" + teamId, () -> {
            List<GameSummary> games = provider.teamSchedule(teamId);
            return new Fresh<>(games, policy.schedule(games));
        });
    }

    /** Who played for a team in a season (the year it ends), most minutes first. */
    public Cached<TeamSeason> season(String teamId, int season) {
        int current = LeagueDay.season(clock);
        if (season > current) {
            throw new NotFoundException("The %d season hasn't started".formatted(season));
        }
        Duration recordTtl = season == current ? ttl.season() : ttl.history();
        var loadingPlayers = Background.start(() -> players.byTeam(season));
        var loadingRecord = Background.start(() -> cache.get(
                "record:%d:%s".formatted(season, teamId),
                () -> new Fresh<>(provider.teamRecord(teamId, season), recordTtl)));
        var teams = teams();
        var byTeam = loadingPlayers.get();
        var record = loadingRecord.get();

        TeamRef team = teams.value().teams().stream()
                .filter(candidate -> candidate.id().equals(teamId))
                .findFirst()
                .orElseThrow(() -> new NotFoundException("No team " + teamId));
        var byMinutes = Comparator.comparingDouble(
                        (SimPlayer player) -> player.averages().games() * player.averages().minutes())
                .reversed();
        List<SimPlayer> roster = onlyHere(byTeam.value().getOrDefault(teamId, List.of()), teamId, season).stream()
                .sorted(byMinutes)
                .toList();
        String label = "%d-%02d".formatted(season - 1, season % 100);
        return Cached.merge(
                new TeamSeason(season, label, team, record.value(), roster), List.of(byTeam, record, teams));
    }

    /**
     * The league-wide numbers of a traded player are for all their teams together: take the ones with this
     * team from their career, where it can be loaded.
     */
    private List<SimPlayer> onlyHere(List<SimPlayer> roster, String teamId, int season) {
        return roster.stream()
                .map(player -> Background.start(() -> player.traded() ? onlyHere(player, teamId, season) : player))
                .toList() // start them all before waiting for the first
                .stream()
                .map(Background::get)
                .toList();
    }

    private SimPlayer onlyHere(SimPlayer player, String teamId, int season) {
        CareerSplit career;
        try {
            career = players.seasons(player.id()).map(PlayerSeasons::regular).value();
        } catch (RuntimeException unavailable) {
            return player;
        }
        return career.line(season, teamId).map(player::with).orElse(player);
    }
}
