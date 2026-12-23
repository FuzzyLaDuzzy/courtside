package app.courtside.api;

import static app.courtside.api.CacheHeaders.respond;

import app.courtside.model.EspnId;
import app.courtside.model.LeagueLeaders;
import app.courtside.model.PlayerDetail;
import app.courtside.model.PlayerSeasons;
import app.courtside.model.SearchResults;
import app.courtside.service.PlayerService;
import io.swagger.v3.oas.annotations.Operation;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.util.Locale;
import org.hibernate.validator.constraints.CodePointLength;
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
class PlayerController {

    private final PlayerService players;

    PlayerController(PlayerService players) {
        this.players = players;
    }

    @GetMapping("/players/{player_id}")
    @Operation(summary = "One player: bio, averages and this season's games")
    ResponseEntity<PlayerDetail> player(
            @PathVariable("player_id") @Pattern(regexp = EspnId.PATTERN) String playerId) {
        return respond(players.player(playerId));
    }

    @GetMapping("/players/{player_id}/seasons")
    @Operation(summary = "A player's career, season by season")
    ResponseEntity<PlayerSeasons> seasons(
            @PathVariable("player_id") @Pattern(regexp = EspnId.PATTERN) String playerId) {
        return respond(players.seasons(playerId));
    }

    @GetMapping("/leaders")
    @Operation(summary = "The league's leaders in each category")
    ResponseEntity<LeagueLeaders> leaders() {
        return respond(players.leaders());
    }

    @GetMapping("/search")
    @Operation(summary = "Players by the start of their name")
    ResponseEntity<SearchResults> search(
            @RequestParam(required = false) @NotNull @CodePointLength(min = 2, max = 50) String q) {
        // (?U): any Unicode space, a no-break one too
        String query = q.replaceAll("(?U)\\s+", " ").strip();
        if (query.codePointCount(0, query.length()) < 2) {
            throw new ResponseStatusException(
                    HttpStatus.UNPROCESSABLE_CONTENT, "q must have at least 2 non-space characters");
        }
        return respond(players.search(query.toLowerCase(Locale.ROOT)));
    }
}
