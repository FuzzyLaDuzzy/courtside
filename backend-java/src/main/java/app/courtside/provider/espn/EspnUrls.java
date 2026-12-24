package app.courtside.provider.espn;

import java.net.URI;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import org.springframework.web.util.UriComponentsBuilder;

/** Every ESPN address the app uses. */
record EspnUrls(String site) {

    URI scoreboard() {
        return site("/scoreboard").build().toUri();
    }

    URI scoreboard(LocalDate day) {
        return site("/scoreboard").queryParam("dates", day.format(DateTimeFormatter.BASIC_ISO_DATE)).build().toUri();
    }

    URI summary(String gameId) {
        return site("/summary").queryParam("event", gameId).build().toUri();
    }

    private UriComponentsBuilder site(String path) {
        return UriComponentsBuilder.fromUriString(site).path(path);
    }
}
