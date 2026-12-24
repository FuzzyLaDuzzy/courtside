package app.courtside.provider.espn;

import app.courtside.config.CourtsideProperties;
import java.net.URI;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeFormatter;
import org.springframework.web.util.UriComponentsBuilder;

/** Every ESPN address the app uses, on their three hosts. */
record EspnUrls(CourtsideProperties.Espn base) {

    private static final String LEAGUE = "/sports/basketball/nba";

    private static final DateTimeFormatter MONTH = DateTimeFormatter.ofPattern("yyyyMM");

    URI scoreboard() {
        return site("/scoreboard");
    }

    URI scoreboard(LocalDate day) {
        return site("/scoreboard?dates={day}", day.format(DateTimeFormatter.BASIC_ISO_DATE));
    }

    /** A whole month. The simulations need every game of the season. */
    URI scoreboard(YearMonth month) {
        return site("/scoreboard?dates={month}&limit=1000", month.format(MONTH));
    }

    URI summary(String gameId) {
        return site("/summary?event={id}", gameId);
    }

    URI teams() {
        return site("/teams");
    }

    URI team(String teamId) {
        return site("/teams/{id}", teamId);
    }

    URI roster(String teamId) {
        return site("/teams/{id}/roster", teamId);
    }

    URI schedule(String teamId) {
        return site("/teams/{id}/schedule", teamId);
    }

    URI playoffSchedule(String teamId) {
        return site("/teams/{id}/schedule?seasontype=3", teamId);
    }

    /** On the site's host, but only in version 3 of its API. */
    URI leaders() {
        return uri(base.siteBase().replace("/apis/site/v2/", "/apis/site/v3/"), "/leaders");
    }

    URI standings() {
        return web("/v2" + LEAGUE + "/standings");
    }

    URI standings(int season) {
        return web("/v2" + LEAGUE + "/standings?season={season}", season);
    }

    /** The standings split into divisions rather than conferences. */
    URI divisions() {
        return web("/v2" + LEAGUE + "/standings?level=3");
    }

    URI athlete(String playerId) {
        return web("/common/v3" + LEAGUE + "/athletes/{id}", playerId);
    }

    URI athleteOverview(String playerId) {
        return web("/common/v3" + LEAGUE + "/athletes/{id}/overview", playerId);
    }

    URI gamelog(String playerId) {
        return web("/common/v3" + LEAGUE + "/athletes/{id}/gamelog", playerId);
    }

    /** Averages season by season. */
    URI career(String playerId, SeasonPart part) {
        return web("/common/v3" + LEAGUE + "/athletes/{id}/stats?seasontype={part}", playerId, part.code);
    }

    URI playerSearch(String query) {
        return web("/common/v3/search?query={query}&limit=12&mode=prefix&type=player&sport=basketball&league=nba", query);
    }

    /** Everybody's averages this season, in one response of about 4 MB. */
    URI playerStats() {
        return web("/common/v3" + LEAGUE + "/statistics/byathlete?limit=1000&seasontype=2");
    }

    URI playerStats(int season) {
        return web("/common/v3" + LEAGUE + "/statistics/byathlete?limit=1000&seasontype=2&season={season}", season);
    }

    /** Every team's averages this season, and their opponents'. */
    URI teamStats() {
        return web("/common/v3" + LEAGUE + "/statistics/byteam?limit=50&seasontype=2");
    }

    URI teamRecord(int season, String teamId) {
        return uri(base.coreBase(), "/seasons/{season}/types/2/teams/{id}/record", season, teamId);
    }

    enum SeasonPart {
        REGULAR(2),
        PLAYOFFS(3);

        private final int code;

        SeasonPart(int code) {
            this.code = code;
        }

        int code() {
            return code;
        }
    }

    private URI site(String template, Object... values) {
        return uri(base.siteBase(), template, values);
    }

    private URI web(String template, Object... values) {
        return uri(base.webBase(), template, values);
    }

    /** The values are encoded whole: a search for "a&b" can't add a parameter. */
    private static URI uri(String base, String template, Object... values) {
        return UriComponentsBuilder.fromUriString(base + template).build(values);
    }
}
