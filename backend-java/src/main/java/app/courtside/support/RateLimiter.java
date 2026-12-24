package app.courtside.support;

import com.github.benmanes.caffeine.cache.Ticker;
import java.net.Inet6Address;
import java.net.InetAddress;
import java.time.Duration;
import java.time.InstantSource;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.Map;

/**
 * Keeps visitors from using up something the server has a limited amount of: so many calls a minute each, and so
 * many a day (UTC) for the whole server, of which one visitor gets at most a fifth.
 *
 * <p>Only calls that count are remembered, so there are never more visitors in memory than calls in a day.
 */
public class RateLimiter {

    private static final long MINUTE = Duration.ofMinutes(1).toNanos();
    private static final long SECOND = Duration.ofSeconds(1).toNanos();
    private static final int VISITOR_SHARE_OF_DAY = 5;

    /** When the day is used up: worth another try in an hour. */
    private static final int LATER = 3_600;

    private final String what;
    private final int perMinute;
    private final int perDay;
    private final int perVisitorAndDay;
    private final InstantSource clock;
    private final Ticker ticker;

    private final Map<String, Deque<Long>> lastMinute = new HashMap<>();
    private final Map<String, Integer> today = new HashMap<>();
    private LocalDate day = LocalDate.MIN;
    private int callsToday;

    /**
     * @param what what there can be too many of, for the message: "questions"
     * @param clock tells the day
     * @param ticker measures the minute: setting the computer's clock doesn't move it
     */
    public RateLimiter(String what, int perMinute, int perDay, InstantSource clock, Ticker ticker) {
        this.what = what;
        this.perMinute = perMinute;
        this.perDay = perDay;
        this.perVisitorAndDay = Math.max(1, Math.ceilDiv(perDay, VISITOR_SHARE_OF_DAY));
        this.clock = clock;
        this.ticker = ticker;
    }

    /** Counts one call from the visitor at this address. A refused one doesn't count. */
    public synchronized void check(String address) {
        String visitor = visitor(address);
        long now = ticker.read();
        startAnotherDay(now);

        Deque<Long> calls = lastMinute.getOrDefault(visitor, new ArrayDeque<>());
        calls.removeIf(call -> now - call >= MINUTE);
        if (calls.size() >= perMinute) {
            throw new RateLimitedException(what, Math.ceilDiv(MINUTE - (now - calls.getFirst()), SECOND));
        }
        if (callsToday >= perDay || today.getOrDefault(visitor, 0) >= perVisitorAndDay) {
            throw new RateLimitedException(what, LATER);
        }

        calls.add(now);
        lastMinute.put(visitor, calls);
        today.merge(visitor, 1, Integer::sum);
        callsToday++;
    }

    /**
     * Who an address belongs to. An IPv6 connection has at least a /64 (2^64 addresses) to pick from, so the whole
     * /64 is one visitor.
     */
    private static String visitor(String address) {
        try {
            return switch (InetAddress.ofLiteral(address)) {
                case Inet6Address ip -> HexFormat.of().formatHex(ip.getAddress(), 0, 8);
                case InetAddress ip -> ip.getHostAddress(); // also when it was written as IPv6: ::ffff:192.0.2.1
            };
        } catch (IllegalArgumentException e) {
            return address;
        }
    }

    private void startAnotherDay(long now) {
        LocalDate date = LocalDate.ofInstant(clock.instant(), ZoneOffset.UTC);
        if (!date.equals(day)) {
            day = date;
            callsToday = 0;
            today.clear();
            lastMinute.values().removeIf(calls -> calls.isEmpty() || now - calls.getLast() >= MINUTE);
        }
    }
}
