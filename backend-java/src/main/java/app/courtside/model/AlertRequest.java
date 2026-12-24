package app.courtside.model;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import org.hibernate.validator.constraints.CodePointLength;

/**
 * The bell on a team or a game, turned on or off for one device.
 *
 * @param device a Firebase installation id (browsers) or registration token (the Android app)
 */
public record AlertRequest(
        @NotNull @Pattern(regexp = "^[A-Za-z0-9_:-]+$") @CodePointLength(min = 10, max = 4_096) String device,
        @NotNull @Pattern(regexp = "^(team|game)-[0-9]{1,12}$") String topic,
        @NotNull Boolean on) {}
