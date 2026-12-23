package app.courtside.api;

import static app.courtside.api.CacheHeaders.respond;

import app.courtside.model.Backtest;
import app.courtside.model.EspnId;
import app.courtside.model.Matchup;
import app.courtside.model.SeasonSimInput;
import app.courtside.service.SimService;
import io.swagger.v3.oas.annotations.Operation;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/sim")
class SimController {

    private final SimService sims;

    SimController(SimService sims) {
        this.sims = sims;
    }

    @GetMapping("/season")
    @Operation(summary = "Records, ratings and every game still to play, for the browser to simulate the playoff odds")
    ResponseEntity<SeasonSimInput> season() {
        return respond(sims.season());
    }

    @GetMapping("/backtest")
    @Operation(summary = "Last season replayed through the model: how good its predictions were")
    ResponseEntity<Backtest> backtest() {
        return respond(sims.backtest());
    }

    /** Both are required, but by {@code @NotNull}: Spring's own check stops at the first one missing. */
    @GetMapping("/matchup")
    @Operation(summary = "Two teams' season stats and rotations, for the browser to simulate a game")
    ResponseEntity<Matchup> matchup(
            @RequestParam(required = false) @NotNull @Pattern(regexp = EspnId.PATTERN) String away,
            @RequestParam(required = false) @NotNull @Pattern(regexp = EspnId.PATTERN) String home) {
        if (away.equals(home)) {
            throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_CONTENT, "Pick two different teams");
        }
        return respond(sims.matchup(away, home));
    }
}
