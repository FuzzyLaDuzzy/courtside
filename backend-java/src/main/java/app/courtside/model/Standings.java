package app.courtside.model;

import java.util.List;
import org.jspecify.annotations.Nullable;

public record Standings(@Nullable String season, List<Conference> conferences) {

    public record Conference(String id, String name, String shortName, List<StandingsEntry> entries) {}
}
