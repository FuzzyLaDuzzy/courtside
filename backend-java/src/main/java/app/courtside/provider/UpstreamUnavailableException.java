package app.courtside.provider;

import org.jspecify.annotations.Nullable;

/** The provider timed out, failed, or sent something unreadable. */
public class UpstreamUnavailableException extends RuntimeException {

    public UpstreamUnavailableException(String message) {
        this(message, null);
    }

    public UpstreamUnavailableException(String message, @Nullable Throwable cause) {
        super(message, cause);
    }
}
