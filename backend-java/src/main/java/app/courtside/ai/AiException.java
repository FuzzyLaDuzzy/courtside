package app.courtside.ai;

import org.jspecify.annotations.Nullable;

/** The model's provider failed or refused. The message is shown to the visitor. */
public class AiException extends RuntimeException {

    AiException(String message) {
        this(message, null);
    }

    AiException(String message, @Nullable Throwable cause) {
        super(message, cause);
    }
}
