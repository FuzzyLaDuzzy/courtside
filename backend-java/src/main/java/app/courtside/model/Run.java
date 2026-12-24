package app.courtside.model;

/**
 * A scoring run: one team outscoring the other by 8 or more (10-0, 12-2, 16-5).
 *
 * @param points scored by the team on the run
 * @param allowed scored by the other team meanwhile
 * @param startElapsed seconds of game time
 * @param ongoing a live game, and nobody has stopped it yet
 */
public record Run(
        String teamId,
        int points,
        int allowed,
        int startElapsed,
        int endElapsed,
        int startPeriod,
        String startClock,
        int endPeriod,
        String endClock,
        int homeBefore,
        int awayBefore,
        int homeAfter,
        int awayAfter,
        boolean ongoing) {

    public Run stillGoing() {
        return new Run(teamId, points, allowed, startElapsed, endElapsed, startPeriod, startClock, endPeriod, endClock,
                homeBefore, awayBefore, homeAfter, awayAfter, true);
    }
}
