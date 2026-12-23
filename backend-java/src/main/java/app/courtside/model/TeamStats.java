package app.courtside.model;

/** @param opponents what other teams average against this one */
public record TeamStats(TeamRates own, TeamRates opponents) {}
