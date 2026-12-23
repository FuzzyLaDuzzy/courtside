package app.courtside.model;

import com.fasterxml.jackson.annotation.JsonUnwrapped;
import java.util.List;

/** A player's page. @param games this season's, newest first */
public record PlayerDetail(@JsonUnwrapped PlayerOverview overview, List<PlayerGame> games) {}
