package app.courtside.service;

import static com.github.tomakehurst.wiremock.client.WireMock.aResponse;
import static com.github.tomakehurst.wiremock.client.WireMock.anyUrl;
import static com.github.tomakehurst.wiremock.client.WireMock.getRequestedFor;
import static org.assertj.core.api.Assertions.assertThat;

import app.courtside.FakeEspn;
import app.courtside.cache.Cached;
import app.courtside.cache.ResponseCache;
import app.courtside.model.LeagueDay;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.convention.TestBean;

@SpringBootTest(webEnvironment = WebEnvironment.NONE, properties = "courtside.warm-cache=true")
class CacheWarmerTest {

    private static final Clock CLOCK = Clock.fixed(Instant.parse("2026-11-28T17:00:00Z"), ZoneOffset.UTC);
    private static final FakeEspn ESPN = new FakeEspn(0, CLOCK).start();

    @TestBean
    private Clock clock;

    @Autowired
    private CacheWarmer warmer;

    @Autowired
    private ResponseCache cache;

    @Autowired
    private SimService sims;

    @Autowired
    private PlayerService players;

    @Autowired
    private TeamService teams;

    static Clock clock() {
        return CLOCK;
    }

    @DynamicPropertySource
    static void espn(DynamicPropertyRegistry registry) {
        registry.add("courtside.espn.site-base", ESPN::siteBase);
        registry.add("courtside.espn.web-base", ESPN::webBase);
        registry.add("courtside.espn.core-base", ESPN::coreBase);
    }

    @Test
    void theSlowDataIsThereBeforeAnyoneAsks() {
        ESPN.server().resetRequests();
        assertThat(sims.season().status()).isEqualTo(Cached.Status.HIT);
        assertThat(players.byTeam(LeagueDay.season(CLOCK)).status()).isEqualTo(Cached.Status.HIT);
        assertThat(teams.teams().status()).isEqualTo(Cached.Status.HIT);
        assertThat(teams.standings().status()).isEqualTo(Cached.Status.HIT);
        ESPN.server().verify(0, getRequestedFor(anyUrl()));
    }

    @Test
    void whatFailsIsLeftForTheFirstVisitor() {
        cache.clear();
        ESPN.answer("/statistics/byathlete", aResponse().withStatus(500));
        try {
            warmer.warm();
        } finally {
            ESPN.start();
        }
        assertThat(teams.standings().status()).isEqualTo(Cached.Status.HIT);
        assertThat(players.byTeam(LeagueDay.season(CLOCK)).status()).isEqualTo(Cached.Status.MISS);
    }
}
