package app.courtside.model;

import java.util.List;
import org.jspecify.annotations.Nullable;

/** @param dates the season's days with games, YYYYMMDD */
public record Calendar(@Nullable String season, List<String> dates) {}
