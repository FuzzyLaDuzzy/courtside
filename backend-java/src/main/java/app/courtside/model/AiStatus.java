package app.courtside.model;

import org.jspecify.annotations.Nullable;

/** Whether this server has a language model. The web app hides what needs one if it hasn't. */
public record AiStatus(boolean enabled, @Nullable String provider, @Nullable String model) {}
