package app.courtside.alerts;

/** Firebase failed or refused. The message is for the log, and doesn't say who asked. */
public class AlertsException extends RuntimeException {

    AlertsException(String message) {
        super(message);
    }
}
