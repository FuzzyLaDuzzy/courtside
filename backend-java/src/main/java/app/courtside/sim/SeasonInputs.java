package app.courtside.sim;

import app.courtside.model.SeasonGame;
import app.courtside.model.SeasonSimInput;
import app.courtside.model.SeasonSimInput.SimGame;
import app.courtside.model.SeasonSimInput.SimTeam;
import app.courtside.model.Standings;
import app.courtside.model.Standings.Conference;
import app.courtside.model.StandingsEntry;
import app.courtside.model.TeamRef;
import app.courtside.support.Rounding;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Records, ratings and the games still to play, for the playoff odds. */
public final class SeasonInputs {

    private static final int GAMES_PER_SEASON = 82;

    /** The share of last season's margin a team keeps: rosters change, and teams drift toward average. */
    private static final double CARRYOVER = 0.6;

    static final Comparator<SeasonGame> BY_DATE = Comparator.comparing(
                    SeasonGame::date, Comparator.nullsLast(Comparator.<Instant>naturalOrder()))
            .thenComparing(SeasonGame::id);

    private SeasonInputs() {}

    /**
     * @param games in any order
     * @param lastSeason each team's margin per game last season, if known
     * @param divisions each team's division, if known: without them those tiebreakers are skipped
     */
    public static SeasonSimInput build(
            Standings standings,
            List<SeasonGame> games,
            Instant now,
            Map<String, Double> lastSeason,
            Map<String, String> divisions) {
        var teams = new LinkedHashMap<String, Tally>();
        for (Conference conference : standings.conferences()) {
            for (StandingsEntry entry : conference.entries()) {
                teams.put(entry.team().id(), new Tally(entry.team(), conference.shortName()));
            }
        }
        List<SeasonGame> schedule = games.stream()
                .filter(game -> teams.containsKey(game.home()) && teams.containsKey(game.away()))
                .sorted(BY_DATE)
                .toList();

        var model = new RatingModel(List.copyOf(teams.keySet()), priors(lastSeason));
        var remaining = new ArrayList<SimGame>();
        for (SeasonGame game : schedule) {
            Tally home = teams.get(game.home());
            Tally away = teams.get(game.away());
            if (game.over()) {
                model.add(game);
                home.add(game.homeMargin(), game.away());
                away.add(-game.homeMargin(), game.home());
            } else if (stillToPlay(game)) {
                remaining.add(new SimGame(game.id(), game.date(), game.home(), game.away()));
                home.left++;
                away.left++;
            }
        }
        model.refit(100);

        return new SeasonSimInput(
                standings.season(),
                now,
                Rounding.round(model.homeCourt(), 2),
                RatingModel.GAME_SD,
                teams.values().stream().map(team -> team.toSimTeam(model, divisions)).toList(),
                remaining,
                teams.values().stream()
                        .map(team -> teams.keySet().stream().map(team::winsOver).toList())
                        .toList());
    }

    private static boolean stillToPlay(SeasonGame game) {
        return switch (game.state()) {
            case PRE, IN, POSTPONED -> true;
            case POST, CANCELED -> false;
        };
    }

    /** A team's season so far. */
    private static class Tally {

        private final TeamRef team;
        private final String conference;
        private final Map<String, Integer> beaten = new HashMap<>();
        private int wins;
        private int losses;
        private int left;
        private int pointDiff;

        Tally(TeamRef team, String conference) {
            this.team = team;
            this.conference = conference;
        }

        void add(int margin, String opponent) {
            pointDiff += margin;
            if (margin > 0) {
                wins++;
                beaten.merge(opponent, 1, Integer::sum);
            } else {
                losses++;
            }
        }

        int winsOver(String opponent) {
            return beaten.getOrDefault(opponent, 0);
        }

        SimTeam toSimTeam(RatingModel model, Map<String, String> divisions) {
            return new SimTeam(
                    team,
                    conference,
                    wins,
                    losses,
                    Rounding.round(model.rating(team.id()), 2),
                    Rounding.round(model.uncertainty(team.id()), 2),
                    left,
                    divisions.get(team.id()),
                    pointDiff,
                    Math.max(0, GAMES_PER_SEASON - wins - losses - left));
        }
    }

    /** Each team's margin per game in a season, by team id. */
    public static Map<String, Double> pointMargins(Standings standings) {
        var margins = new HashMap<String, Double>();
        standings.conferences().stream().flatMap(conference -> conference.entries().stream()).forEach(entry -> {
            Double scored = entry.pointsFor();
            Double allowed = entry.pointsAgainst();
            if (entry.differential() != null) {
                margins.put(entry.team().id(), entry.differential());
            } else if (scored != null && allowed != null) {
                margins.put(entry.team().id(), scored - allowed);
            }
        });
        return margins;
    }

    /** Where teams start a season: part of last season's margin, around the average team. */
    static Map<String, Double> priors(Map<String, Double> lastSeason) {
        double average = lastSeason.values().stream().mapToDouble(Double::doubleValue).average().orElse(0);
        var priors = new HashMap<String, Double>();
        lastSeason.forEach((team, margin) -> priors.put(team, CARRYOVER * (margin - average)));
        return priors;
    }
}
