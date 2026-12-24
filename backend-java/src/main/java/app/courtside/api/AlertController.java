package app.courtside.api;

import app.courtside.alerts.AlertService;
import app.courtside.model.AlertRequest;
import app.courtside.model.AlertsStatus;
import io.swagger.v3.oas.annotations.Operation;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/alerts")
class AlertController {

    private final AlertService alerts;
    private final ClientAddress visitor;

    AlertController(AlertService alerts, ClientAddress visitor) {
        this.alerts = alerts;
        this.visitor = visitor;
    }

    @GetMapping
    @Operation(summary = "Whether this server sends game alerts, and what a browser needs to sign up")
    AlertsStatus status() {
        return alerts.status();
    }

    @PostMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Turns the bell on a team or a game on or off for one device")
    void change(@Valid @RequestBody AlertRequest bell, HttpServletRequest request) {
        alerts.change(bell, visitor.of(request));
    }
}
