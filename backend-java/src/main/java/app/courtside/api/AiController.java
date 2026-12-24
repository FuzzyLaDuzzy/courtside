package app.courtside.api;

import static app.courtside.api.CacheHeaders.respond;

import app.courtside.ai.AiService;
import app.courtside.config.CourtsideProperties;
import app.courtside.model.AiStatus;
import app.courtside.model.AskAnswer;
import app.courtside.model.AskRequest;
import app.courtside.model.EspnId;
import app.courtside.model.GameStory;
import io.swagger.v3.oas.annotations.Operation;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Pattern;
import org.jspecify.annotations.Nullable;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.util.StringUtils;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
class AiController {

    private final AiService ai;
    private final @Nullable String clientIpHeader;

    AiController(AiService ai, CourtsideProperties properties) {
        this.ai = ai;
        this.clientIpHeader = properties.clientIpHeader();
    }

    @GetMapping("/ai")
    @Operation(summary = "Whether this server has a language model, and which")
    AiStatus status() {
        return ai.status();
    }

    @GetMapping("/games/{game_id}/story")
    @Operation(summary = "A recap, a live take or a preview of a game, written by the model")
    ResponseEntity<GameStory> story(
            @PathVariable("game_id") @Pattern(regexp = EspnId.PATTERN) String gameId, HttpServletRequest request) {
        return respond(ai.story(gameId, visitor(request)));
    }

    @PostMapping("/ask")
    @Operation(summary = "Answers a question from Courtside's data")
    ResponseEntity<AskAnswer> ask(@Valid @RequestBody AskRequest question, HttpServletRequest request) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(ai.ask(question, visitor(request)));
    }

    /** The visitor's address, for their limits: what the proxy in front says, if the settings name its header. */
    private String visitor(HttpServletRequest request) {
        String address = StringUtils.hasText(clientIpHeader) ? request.getHeader(clientIpHeader) : null;
        return StringUtils.hasText(address) ? address.strip() : request.getRemoteAddr();
    }
}
