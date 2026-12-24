package app.courtside.model;

import java.util.List;
import java.util.Optional;
import org.jspecify.annotations.Nullable;

/** @param seasons newest first */
public record CareerSplit(List<SeasonLine> seasons, @Nullable SeasonLine career) {

    /** One season with one team, if they played there. */
    public Optional<SeasonLine> line(int season, String teamId) {
        return seasons.stream()
                .filter(line -> line.season() == season && !line.total())
                .filter(line -> line.team() != null && line.team().id().equals(teamId))
                .findFirst()
                .filter(line -> line.games() > 0);
    }
}
