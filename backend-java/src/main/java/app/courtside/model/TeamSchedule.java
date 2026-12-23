package app.courtside.model;

import java.util.List;

/** Every game of a team's season in date order, the playoffs included. */
public record TeamSchedule(TeamRef team, List<GameSummary> games) {}
