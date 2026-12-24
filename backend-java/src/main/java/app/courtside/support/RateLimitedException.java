package app.courtside.support;

/** The visitor, or the whole server, has reached a limit. */
public class RateLimitedException extends RuntimeException {

    private final long retryAfterSeconds;

    RateLimitedException(String what, long retryAfterSeconds) {
        super("Too many " + what + "; try again in " + retryAfterSeconds + "s");
        this.retryAfterSeconds = retryAfterSeconds;
    }

    public long retryAfterSeconds() {
        return retryAfterSeconds;
    }
}
