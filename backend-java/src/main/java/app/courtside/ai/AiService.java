package app.courtside.ai;

import app.courtside.cache.Cached;
import app.courtside.cache.Fresh;
import app.courtside.cache.ResponseCache;
import app.courtside.model.AiStatus;
import app.courtside.model.AskAnswer;
import app.courtside.model.AskRequest;
import app.courtside.model.GameDetail;
import app.courtside.model.GameStory;
import app.courtside.model.GameStory.Kind;
import app.courtside.model.LeagueDay;
import app.courtside.provider.NotFoundException;
import app.courtside.service.GameService;
import app.courtside.service.PlayerService;
import app.courtside.service.TeamService;
import app.courtside.support.Background;
import app.courtside.support.RateLimiter;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.function.Function;
import java.util.function.Supplier;
import org.jspecify.annotations.Nullable;

/**
 * Stories about games, and answers to questions. Only what the model writes counts towards a visitor's limit:
 * the limit is checked while loading, so what's in the cache is free.
 */
public class AiService {

    private static final Duration ANSWER_LIFETIME = Duration.ofMinutes(10);

    private final GameService games;
    private final TeamService teams;
    private final PlayerService players;
    private final ResponseCache cache;
    private final Clock clock;
    private final @Nullable Chat chat;
    private final RateLimiter questions;
    private final RateLimiter stories;

    AiService(
            GameService games,
            TeamService teams,
            PlayerService players,
            ResponseCache cache,
            Clock clock,
            @Nullable Chat chat,
            RateLimiter questions,
            RateLimiter stories) {
        this.games = games;
        this.teams = teams;
        this.players = players;
        this.cache = cache;
        this.clock = clock;
        this.chat = chat;
        this.questions = questions;
        this.stories = stories;
    }

    public AiStatus status() {
        return chat == null ? new AiStatus(false, null, null) : new AiStatus(true, chat.provider(), chat.model());
    }

    private Chat model() {
        if (chat == null) {
            throw new AiUnavailableException();
        }
        return chat;
    }

    // ------------------------------------------------------------------ stories

    /** A visitor over their limit still gets the last story there was: a live take a few minutes old. */
    public Cached<GameStory> story(String gameId, String visitor) {
        Chat model = model();
        GameDetail detail = games.game(gameId).value();
        Kind kind = switch (detail.game().status().state()) {
            case PRE -> Kind.PREVIEW;
            case IN -> Kind.LIVE;
            case POST -> Kind.RECAP;
            case POSTPONED, CANCELED -> throw new NotFoundException("No story for a game that isn't played");
        };
        return cache.get("ai:story:" + gameId + ":" + kind, () -> {
            stories.check(visitor);
            String text = model.complete(instructions(kind), FactSheets.game(detail), 450, 0.6);
            return new Fresh<>(new GameStory(gameId, kind, text, model.model(), clock.instant()), lifetime(kind));
        });
    }

    private static String instructions(Kind kind) {
        return switch (kind) {
            case RECAP -> Prompts.RECAP;
            case LIVE -> Prompts.LIVE;
            case PREVIEW -> Prompts.PREVIEW;
        };
    }

    private static Duration lifetime(Kind kind) {
        return switch (kind) {
            case RECAP -> Duration.ofDays(7);
            case LIVE -> Duration.ofMinutes(3);
            case PREVIEW -> Duration.ofHours(6);
        };
    }

    // ---------------------------------------------------------------- questions

    public AskAnswer ask(AskRequest request, String visitor) {
        Chat model = model();
        String question = request.question().replaceAll("(?U)\\s+", " ").strip();
        String key = String.join("|", "ai:ask:" + question.toLowerCase(Locale.ROOT),
                request.gameId(), request.playerId(), request.teamId());
        return cache.get(key, () -> {
                    questions.check(visitor);
                    var facts = new ArrayList<String>();
                    var sources = new ArrayList<String>();
                    for (Source<?> source : sources(request)) {
                        source.facts().ifPresent(text -> {
                            facts.add(text);
                            sources.add(source.name());
                        });
                    }
                    facts.add("Question: " + question);
                    String answer = model.complete(Prompts.ASK, String.join("\n\n", facts), 400, 0.3);
                    return new Fresh<>(new AskAnswer(question, answer, model.model(), sources), ANSWER_LIFETIME);
                })
                .value();
    }

    /** The subject of the page the question was asked on, if it has one, and then the league. All start loading now. */
    private List<Source<?>> sources(AskRequest request) {
        LocalDate today = LeagueDay.today(clock);
        var sources = new ArrayList<Source<?>>();
        if (request.gameId() != null) {
            sources.add(Source.load("this game", () -> games.game(request.gameId()), FactSheets::game));
        }
        if (request.playerId() != null) {
            sources.add(Source.load("this player", () -> players.player(request.playerId()), FactSheets::player));
        }
        if (request.teamId() != null) {
            sources.add(Source.load("this team", () -> teams.team(request.teamId()), FactSheets::team));
        }
        sources.add(Source.load("standings", teams::standings, FactSheets::standings));
        sources.add(Source.load("league leaders", players::leaders, FactSheets::leaders));
        sources.add(Source.load(
                "today's games", () -> games.scoreboard(today), board -> FactSheets.scoreboard(board, "today")));
        sources.add(Source.load(
                "yesterday's games",
                () -> games.scoreboard(today.minusDays(1)),
                board -> FactSheets.scoreboard(board, "yesterday")));
        return sources;
    }

    /** Something the answer can come from, being loaded. */
    private record Source<T>(String name, Background<Cached<T>> data, Function<T, String> sheet) {

        static <T> Source<T> load(String name, Supplier<Cached<T>> load, Function<T, String> sheet) {
            return new Source<>(name, Background.start(load), sheet);
        }

        /** Empty if it couldn't be loaded: the answer has to do without. */
        Optional<String> facts() {
            return data.ifSuccessful().map(Cached::value).map(sheet);
        }
    }
}
