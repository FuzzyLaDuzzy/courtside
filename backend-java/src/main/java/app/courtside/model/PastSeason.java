package app.courtside.model;

import java.util.List;

/** Every game of a finished season. */
public record PastSeason(List<SeasonGame> regular, List<SeasonGame> postseason) {}
