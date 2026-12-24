package app.courtside.model;

import java.util.List;
import org.jspecify.annotations.Nullable;

public record TeamOverview(
        TeamRef team,
        TeamRecord record,
        @Nullable String standing,
        @Nullable String venue,
        @Nullable String coach,
        List<RosterPlayer> roster) {}
