package app.courtside.provider.espn;

import app.courtside.config.CourtsideProperties;
import app.courtside.model.Calendar;
import app.courtside.model.GameDetail;
import app.courtside.model.Scoreboard;
import app.courtside.provider.StatsProvider;
import app.courtside.provider.UpstreamUnavailableException;
import java.time.LocalDate;
import org.springframework.stereotype.Component;

@Component
class EspnProvider implements StatsProvider {

    private final EspnClient espn;
    private final EspnUrls urls;

    EspnProvider(EspnClient espn, CourtsideProperties properties) {
        this.espn = espn;
        this.urls = new EspnUrls(properties.espn().siteBase());
    }

    @Override
    public String name() {
        return "espn";
    }

    @Override
    public Scoreboard scoreboard(LocalDate day) {
        return GameMapper.scoreboard(espn.get(urls.scoreboard(day)), day);
    }

    @Override
    public Calendar calendar() {
        return GameMapper.calendar(espn.get(urls.scoreboard()));
    }

    @Override
    public GameDetail game(String gameId) {
        GameDetail detail = SummaryMapper.game(espn.get(urls.summary(gameId)));
        if (detail == null) {
            throw new UpstreamUnavailableException("ESPN game summary had no usable header");
        }
        return detail;
    }
}
