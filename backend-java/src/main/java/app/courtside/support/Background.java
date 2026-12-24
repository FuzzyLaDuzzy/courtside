package app.courtside.support;

import java.util.Optional;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.function.Supplier;

/**
 * A blocking call running on its own virtual thread, so several can run side by side. (The JDK's
 * structured concurrency would do, but it's still a preview in Java 25.)
 */
public final class Background<T> {

    private final CompletableFuture<T> result;

    private Background(CompletableFuture<T> result) {
        this.result = result;
    }

    public static <T> Background<T> start(Supplier<T> work) {
        return new Background<>(CompletableFuture.supplyAsync(work, Thread::startVirtualThread));
    }

    /** Waits for the result. If the work failed, throws what it threw. */
    public T get() {
        return join(result);
    }

    /** Waits for the result; empty if the work failed. */
    public Optional<T> ifSuccessful() {
        try {
            return Optional.of(get());
        } catch (RuntimeException e) {
            return Optional.empty();
        }
    }

    /** {@link CompletableFuture#join} without the wrapper around the exception. */
    public static <T> T join(CompletableFuture<T> future) {
        try {
            return future.join();
        } catch (CompletionException e) {
            if (e.getCause() instanceof RuntimeException cause) {
                throw cause;
            }
            throw e;
        }
    }
}
