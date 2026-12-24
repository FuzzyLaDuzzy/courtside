package app.courtside.model;

import org.jspecify.annotations.Nullable;

/**
 * One line of the play-by-play, with the score after it.
 *
 * @param teamId none for the end of a period, official timeouts and reviews
 */
public record Play(
        String id,
        int period,
        String clock,
        @Nullable String teamId,
        String text,
        boolean scoring,
        int awayScore,
        int homeScore) {}
