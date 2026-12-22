package app.courtside.provider.espn;

import java.util.regex.Pattern;
import org.jspecify.annotations.Nullable;
import tools.jackson.databind.JsonNode;

/** ESPN's images through their resizing address: about ten times smaller than the originals. */
final class Images {

    private static final Pattern ESPN_IMAGE = Pattern.compile(
            "https?://a\\.espncdn\\.com(/i/[^?#]+\\.(?:png|jpe?g))", Pattern.CASE_INSENSITIVE);

    private Images() {}

    static @Nullable String logo(@Nullable String url) {
        return sized(url, 128, 128);
    }

    /** An athlete's small photo. The field is a link, or an object with one. */
    static @Nullable String headshot(JsonNode athlete) {
        JsonNode headshot = athlete.path("headshot");
        return sized(Json.text(headshot.isObject() ? headshot.path("href") : headshot), 160, 116);
    }

    private static @Nullable String sized(@Nullable String url, int width, int height) {
        if (url == null) {
            return null;
        }
        var image = ESPN_IMAGE.matcher(url);
        return image.matches()
                ? "https://a.espncdn.com/combiner/i?img=%s&w=%d&h=%d".formatted(image.group(1), width, height)
                : url;
    }
}
