package app.courtside.model;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import org.hibernate.validator.constraints.CodePointLength;
import org.jspecify.annotations.Nullable;

/** A question, and the game, player or team whose page it was asked on. */
public record AskRequest(
        @NotNull @CodePointLength(min = 3, max = 300) String question,
        @Pattern(regexp = EspnId.PATTERN) @Nullable String gameId,
        @Pattern(regexp = EspnId.PATTERN) @Nullable String playerId,
        @Pattern(regexp = EspnId.PATTERN) @Nullable String teamId) {}
