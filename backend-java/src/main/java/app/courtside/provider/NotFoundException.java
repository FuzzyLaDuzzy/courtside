package app.courtside.provider;

/** The provider has no such thing. */
public class NotFoundException extends RuntimeException {

    public NotFoundException(String message) {
        super(message);
    }
}
