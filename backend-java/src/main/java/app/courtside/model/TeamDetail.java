package app.courtside.model;

import com.fasterxml.jackson.annotation.JsonUnwrapped;
import java.util.List;

/**
 * A team's page.
 *
 * @param lastGames five at most, newest first
 * @param nextGames five at most, soonest first; one being played counts
 */
public record TeamDetail(
        @JsonUnwrapped TeamOverview overview, List<GameSummary> lastGames, List<GameSummary> nextGames) {}
