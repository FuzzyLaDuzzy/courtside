package app.courtside.support;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;

class BackgroundTest {

    @Test
    @Timeout(5)
    void worksSideBySide() {
        var bothStarted = new CountDownLatch(2);
        var first = Background.start(() -> meet(bothStarted));
        var second = Background.start(() -> meet(bothStarted));
        assertThat(first.get() && second.get()).isTrue();
    }

    private static boolean meet(CountDownLatch latch) {
        latch.countDown();
        try {
            return latch.await(4, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            throw new IllegalStateException(e);
        }
    }

    @Test
    void aFailureIsThrownAsItWas() {
        var failure = new IllegalArgumentException("no");
        var work = Background.start(() -> {
            throw failure;
        });
        assertThatThrownBy(work::get).isSameAs(failure);
        assertThat(work.ifSuccessful()).isEmpty();
    }
}
