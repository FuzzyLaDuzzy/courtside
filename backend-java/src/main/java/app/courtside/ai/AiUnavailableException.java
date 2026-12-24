package app.courtside.ai;

/** No model is set up on this server. */
public class AiUnavailableException extends RuntimeException {

    AiUnavailableException() {
        super("AI is not set up on this server");
    }
}
