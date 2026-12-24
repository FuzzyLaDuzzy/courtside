package app.courtside.api;

import app.courtside.config.CourtsideProperties;
import jakarta.servlet.http.HttpServletRequest;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

/** The visitor's address, for their limits: what the proxy in front says, if the settings name its header. */
@Component
class ClientAddress {

    private final @Nullable String header;

    ClientAddress(CourtsideProperties properties) {
        this.header = properties.clientIpHeader();
    }

    String of(HttpServletRequest request) {
        String address = StringUtils.hasText(header) ? request.getHeader(header) : null;
        return StringUtils.hasText(address) ? address.strip() : request.getRemoteAddr();
    }
}
