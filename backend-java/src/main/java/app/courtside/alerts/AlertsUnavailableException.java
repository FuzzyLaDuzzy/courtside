package app.courtside.alerts;

/** No Firebase project is set up on this server. */
public class AlertsUnavailableException extends RuntimeException {

    AlertsUnavailableException() {
        super("Alerts are not set up on this server");
    }
}
