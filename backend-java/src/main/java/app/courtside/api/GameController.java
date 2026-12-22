package app.courtside.api;

import static app.courtside.api.CacheHeaders.respond;

import app.courtside.model.Calendar;
import app.courtside.model.DayRatings;
import app.courtside.model.GameDetail;
import app.courtside.model.Scoreboard;
import app.courtside.service.GameService;
import app.courtside.service.LeagueDay;
import io.swagger.v3.oas.annotations.Operation;
import jakarta.validation.constraints.Pattern;
import java.time.Clock;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import org.jspecify.annotations.Nullable;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api")
class GameController {

    private static final String DAY = "^\\d{8}$";
    private static final String ESPN_ID = "^\\d{1,12}$";

    private final GameService games;
    private final Clock clock;

    GameController(GameService games, Clock clock) {
        this.games = games;
        this.clock = clock;
    }

    @GetMapping("/scoreboard")
    @Operation(summary = "Games of a league day (YYYYMMDD), today by default")
    ResponseEntity<Scoreboard> scoreboard(@RequestParam(required = false) @Pattern(regexp = DAY) @Nullable String date) {
        return respond(games.scoreboard(day(date)));
    }

    @GetMapping("/ratings")
    @Operation(summary = "How exciting each started game of the day is: 0-10 once it's over, runs while it's live")
    ResponseEntity<DayRatings> ratings(@RequestParam(required = false) @Pattern(regexp = DAY) @Nullable String date) {
        return respond(games.ratings(day(date)));
    }

    @GetMapping("/calendar")
    @Operation(summary = "Days of the season that have games")
    ResponseEntity<Calendar> calendar() {
        return respond(games.calendar());
    }

    @GetMapping("/games/{game_id}")
    @Operation(summary = "One game: box score, plays, shots, runs and win probability")
    ResponseEntity<GameDetail> game(@PathVariable("game_id") @Pattern(regexp = ESPN_ID) String gameId) {
        return respond(games.game(gameId));
    }

    private LocalDate day(@Nullable String date) {
        if (date == null) {
            return LeagueDay.today(clock);
        }
        try {
            return LocalDate.parse(date, DateTimeFormatter.BASIC_ISO_DATE);
        } catch (DateTimeParseException e) {
            throw new ResponseStatusException(
                    HttpStatus.UNPROCESSABLE_CONTENT, "date must be a real calendar day (YYYYMMDD)");
        }
    }
}
