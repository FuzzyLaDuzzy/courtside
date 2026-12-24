package app.courtside.config;

import java.util.List;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.format.FormatterRegistry;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.filter.CorsFilter;
import org.springframework.web.servlet.config.annotation.ContentNegotiationConfigurer;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration(proxyBeanMethods = false)
class WebConfig implements WebMvcConfigurer {

    /**
     * Allowed origins get CORS headers; any other gets its answer without them, and the browser keeps
     * the page from reading it. Spring's own mapping answers 403 instead, which would also hit the
     * web app's POSTs behind a proxy that changes the Host header.
     */
    @Bean
    CorsFilter corsFilter(CourtsideProperties properties) {
        var allowed = new CorsConfiguration();
        allowed.setAllowedOrigins(properties.corsOrigins());
        allowed.setAllowedMethods(List.of("GET", "POST"));
        allowed.addAllowedHeader(CorsConfiguration.ALL);
        return new CorsFilter(request ->
                properties.corsOrigins().contains(request.getHeader(HttpHeaders.ORIGIN)) ? allowed : null);
    }

    /** Always JSON: a client that only accepts something else gets it anyway, as from FastAPI, and not a 406. */
    @Override
    public void configureContentNegotiation(ContentNegotiationConfigurer negotiation) {
        negotiation.ignoreAcceptHeader(true).defaultContentType(MediaType.APPLICATION_JSON);
    }

    /** {@code ?date=a&date=b} means b, as in FastAPI. Spring would join them: "a,b". */
    @Override
    public void addFormatters(FormatterRegistry registry) {
        registry.addConverter(String[].class, String.class, values -> values[values.length - 1]);
    }
}
