package app.courtside.model;

import org.jspecify.annotations.Nullable;

/** Whether this server sends game alerts. The web app hides the bell if it doesn't. */
public record AlertsStatus(boolean enabled, @Nullable FirebaseWeb web) {}
