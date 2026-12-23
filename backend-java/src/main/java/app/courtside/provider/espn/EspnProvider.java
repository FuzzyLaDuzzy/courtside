package app.courtside.provider.espn;

import app.courtside.config.CourtsideProperties;
import app.courtside.model.Calendar;
import app.courtside.model.GameDetail;
import app.courtside.model.GameSummary;
import app.courtside.model.LeagueLeaders;
import app.courtside.model.PlayerGame;
import app.courtside.model.PlayerOverview;
import app.courtside.model.PlayerSeasons;
import app.courtside.model.Scoreboard;
import app.courtside.model.SearchResults.PlayerHit;
import app.courtside.model.SimPlayer;
import app.courtside.model.Standings;
import app.courtside.model.TeamOverview;
import app.courtside.model.TeamRef;
import app.courtside.provider.NotFoundException;
import app.courtside.provider.StatsProvider;
import app.courtside.provider.UpstreamUnavailableException;
import app.courtside.provider.espn.EspnUrls.SeasonPart;
import app.courtside.support.Background;
import java.net.URI;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.MissingNode;

@Component
class EspnProvider implements StatsProvider {

    private static final JsonNode NOTHING = MissingNode.getInstance();

    private final EspnClient espn;
    private final EspnUrls urls;

    EspnProvider(EspnClient espn, CourtsideProperties properties) {
        this.espn = espn;
        this.urls = new EspnUrls(properties.espn());
    }

    /** For what may not exist yet, like the stats of a rookie. */
    private JsonNode getIfFound(URI uri) {
        try {
            return espn.get(uri);
        } catch (NotFoundException e) {
            return NOTHING;
        }
    }

    @Override
    public String name() {
        return "espn";
    }

    // ----------------------------------------------------------------- games

    @Override
    public Scoreboard scoreboard(LocalDate day) {
        return GameMapper.scoreboard(espn.get(urls.scoreboard(day)), day);
    }

    @Override
    public Calendar calendar() {
        return GameMapper.calendar(espn.get(urls.scoreboard()));
    }

    @Override
    public GameDetail game(String gameId) {
        GameDetail detail = SummaryMapper.game(espn.get(urls.summary(gameId)));
        if (detail == null) {
            throw new UpstreamUnavailableException("ESPN game summary had no usable header");
        }
        return detail;
    }

    // ----------------------------------------------------------------- teams

    @Override
    public List<TeamRef> teams() {
        return TeamMapper.teams(espn.get(urls.teams()));
    }

    @Override
    public TeamOverview teamOverview(String teamId) {
        var team = Background.start(() -> espn.get(urls.team(teamId)));
        var roster = Background.start(() -> getIfFound(urls.roster(teamId)));
        TeamOverview overview = TeamMapper.overview(team.get(), roster.get());
        if (overview == null) {
            throw new NotFoundException("No team " + teamId);
        }
        return overview;
    }

    @Override
    public List<GameSummary> teamSchedule(String teamId) {
        var season = Background.start(() -> espn.get(urls.schedule(teamId)));
        // Empty or missing most of the year: never fail because of it.
        var playoffs = Background.start(() -> espn.get(urls.playoffSchedule(teamId)));
        return TeamMapper.schedule(season.get(), playoffs.ifSuccessful().orElse(NOTHING));
    }

    @Override
    public @Nullable String teamRecord(String teamId, int season) {
        return CareerMapper.record(getIfFound(urls.teamRecord(season, teamId)));
    }

    @Override
    public Standings standings() {
        Standings standings = StandingsMapper.standings(espn.get(urls.standings()));
        if (standings.conferences().isEmpty()) {
            throw new UpstreamUnavailableException("ESPN standings had no conferences");
        }
        return standings;
    }

    // --------------------------------------------------------------- players

    @Override
    public PlayerOverview playerOverview(String playerId) {
        var athlete = Background.start(() -> espn.get(urls.athlete(playerId)));
        var stats = Background.start(() -> getIfFound(urls.athleteOverview(playerId)));
        PlayerOverview overview = PlayerMapper.overview(athlete.get(), stats.get());
        if (overview == null) {
            throw new NotFoundException("No athlete " + playerId);
        }
        return overview;
    }

    @Override
    public List<PlayerGame> playerGames(String playerId) {
        return PlayerMapper.games(getIfFound(urls.gamelog(playerId)));
    }

    @Override
    public PlayerSeasons playerSeasons(String playerId) {
        var regular = Background.start(() -> getIfFound(urls.career(playerId, SeasonPart.REGULAR)));
        var playoffs = Background.start(() -> espn.get(urls.career(playerId, SeasonPart.PLAYOFFS)));
        return new PlayerSeasons(
                CareerMapper.career(regular.get()),
                CareerMapper.career(playoffs.ifSuccessful().orElse(NOTHING)));
    }

    @Override
    public Map<String, List<SimPlayer>> playersByTeam() {
        return SeasonStatsMapper.playersByTeam(espn.get(urls.playerStats()));
    }

    @Override
    public Map<String, List<SimPlayer>> playersByTeam(int season) {
        return SeasonStatsMapper.playersByTeam(espn.get(urls.playerStats(season)));
    }

    @Override
    public List<PlayerHit> searchPlayers(String query) {
        return PlayerMapper.search(espn.get(urls.playerSearch(query)));
    }

    @Override
    public LeagueLeaders leaders() {
        LeagueLeaders leaders = LeadersMapper.leaders(espn.get(urls.leaders()));
        if (leaders.categories().isEmpty()) {
            throw new UpstreamUnavailableException("ESPN leaders had no categories");
        }
        return leaders;
    }
}
