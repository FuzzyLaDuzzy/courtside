package app.courtside.alerts;

import app.courtside.model.AlertRequest;
import app.courtside.model.AlertsStatus;
import app.courtside.model.FirebaseWeb;
import app.courtside.support.RateLimiter;
import org.jspecify.annotations.Nullable;

/** The bells: who gets which alerts is Firebase's to remember, so there is nothing to store here. */
public class AlertService {

    private final @Nullable Firebase firebase;
    private final AlertsStatus status;
    private final RateLimiter changes;

    AlertService(@Nullable Firebase firebase, @Nullable FirebaseWeb web, RateLimiter changes) {
        this.firebase = firebase;
        this.status = new AlertsStatus(firebase != null, firebase == null ? null : web);
        this.changes = changes;
    }

    public AlertsStatus status() {
        return status;
    }

    public void change(AlertRequest bell, String visitor) {
        if (firebase == null) {
            throw new AlertsUnavailableException();
        }
        changes.check(visitor);
        firebase.setTopic(bell.device(), bell.topic(), bell.on());
    }
}
