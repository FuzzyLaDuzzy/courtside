package app.courtside.api;

import static app.courtside.api.CacheHeaders.respond;

import app.courtside.model.EspnId;
import app.courtside.model.Standings;
import app.courtside.model.TeamDetail;
import app.courtside.model.TeamList;
import app.courtside.model.TeamSchedule;
import app.courtside.model.TeamSeason;
import app.courtside.service.TeamService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Pattern;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api")
class TeamController {

    private static final MediaType ICALENDAR = new MediaType("text", "calendar", StandardCharsets.UTF_8);

    private final TeamService teams;
    private final Clock clock;

    TeamController(TeamService teams, Clock clock) {
        this.teams = teams;
        this.clock = clock;
    }

    @GetMapping("/teams")
    @Operation(summary = "The league's teams, by name")
    ResponseEntity<TeamList> teams() {
        return respond(teams.teams());
    }

    @GetMapping("/teams/{team_id}")
    @Operation(summary = "One team: record, roster, and its last and next five games")
    ResponseEntity<TeamDetail> team(@PathVariable("team_id") @Pattern(regexp = EspnId.PATTERN) String teamId) {
        return respond(teams.team(teamId));
    }

    @GetMapping("/teams/{team_id}/schedule")
    @Operation(summary = "A team's whole season, the playoffs included")
    ResponseEntity<TeamSchedule> schedule(@PathVariable("team_id") @Pattern(regexp = EspnId.PATTERN) String teamId) {
        return respond(teams.schedule(teamId));
    }

    @GetMapping("/teams/{team_id}/calendar.ics")
    @Operation(summary = "The team's games for calendar apps to subscribe to; links point back at this site")
    ResponseEntity<String> calendar(
            @PathVariable("team_id") @Pattern(regexp = EspnId.PATTERN) String teamId,
            @RequestHeader(HttpHeaders.HOST) @Parameter(hidden = true) String host,
            HttpServletRequest request) {
        // Not getServerName(): behind a proxy that also follows X-Forwarded-Host, which any visitor can send.
        String site = request.getScheme() + "://" + host;
        var feed = respond(teams.schedule(teamId).map(schedule -> TeamCalendar.write(schedule, site, clock.instant())));
        return ResponseEntity.ok().headers(feed.getHeaders()).contentType(ICALENDAR).body(feed.getBody());
    }

    @GetMapping("/teams/{team_id}/seasons/{season}")
    @Operation(summary = "Who played for a team in a season (2026 is 2025-26), with their averages, and its record")
    ResponseEntity<TeamSeason> season(
            @PathVariable("team_id") @Pattern(regexp = EspnId.PATTERN) String teamId,
            @PathVariable("season") @Min(2002) @Max(2100) int season) {
        return respond(teams.season(teamId, season));
    }

    @GetMapping("/standings")
    @Operation(summary = "Both conferences, in order")
    ResponseEntity<Standings> standings() {
        return respond(teams.standings());
    }
}
