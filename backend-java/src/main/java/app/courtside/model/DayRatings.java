package app.courtside.model;

import java.util.List;

/** @param date the league day, YYYYMMDD */
public record DayRatings(String date, List<GameRating> games) {}
