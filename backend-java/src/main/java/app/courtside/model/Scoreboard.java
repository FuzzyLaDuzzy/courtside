package app.courtside.model;

import java.util.List;

/** @param date the league day, YYYYMMDD */
public record Scoreboard(String date, List<GameSummary> games) {}
