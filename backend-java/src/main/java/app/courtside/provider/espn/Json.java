package app.courtside.provider.espn;

import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import org.jspecify.annotations.Nullable;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.JsonNodeFactory;
import tools.jackson.databind.node.MissingNode;
import tools.jackson.databind.node.ObjectNode;
import tools.jackson.databind.node.StringNode;

/**
 * Reads ESPN's loosely typed JSON. A field that's missing or odd becomes null instead of an error, so a
 * change on their side costs one field and not the whole response. Nested fields are reached with
 * {@link JsonNode#path}, which never fails either.
 */
final class Json {

    /** What Python's float() takes, unlike Double.parseDouble: no "1d", "0x1p3" or "NaN". */
    private static final Pattern NUMBER = Pattern.compile("[-+]?(\\d+\\.?\\d*|\\.\\d+)([eE][-+]?\\d+)?");

    private static final Pattern HEX_COLOR = Pattern.compile("#?([0-9a-fA-F]{6})");

    private Json() {}

    /** Trimmed text (or a number as text); null when blank. */
    static @Nullable String text(JsonNode node) {
        if (node.isMissingNode() || node.isNull() || node.isContainer()) {
            return null;
        }
        String text = strip(node.asString());
        return text.isEmpty() ? null : text;
    }

    /** The first of these fields that has text. */
    static @Nullable String text(JsonNode node, String... fields) {
        for (String field : fields) {
            String text = text(node.path(field));
            if (text != null) {
                return text;
            }
        }
        return null;
    }

    static String orEmpty(@Nullable String text) {
        return text == null ? "" : text;
    }

    /** A number, a numeric string ("43.5%", "+7", "1,234") or one of ESPN's {"value": ...} objects. */
    static @Nullable Double decimal(JsonNode node) {
        JsonNode value = node.isObject() ? node.path(node.has("value") ? "value" : "displayValue") : node;
        if (value.isNumber()) {
            return value.asDouble();
        }
        if (!value.isString()) {
            return null;
        }
        String text = strip(value.asString()).replaceFirst("%+$", "").replace(",", "");
        return NUMBER.matcher(text).matches() ? Double.valueOf(text) : null;
    }

    /** The nearest whole number; halves go to the even one, as in Python. */
    static @Nullable Integer whole(JsonNode node) {
        Double number = decimal(node);
        return number == null ? null : (int) Math.rint(number);
    }

    static int whole(JsonNode node, int otherwise) {
        Integer number = whole(node);
        return number == null ? otherwise : number;
    }

    static @Nullable Boolean bool(JsonNode node) {
        if (node.isBoolean()) {
            return node.booleanValue();
        }
        return switch (node.isString() ? node.asString().toLowerCase(Locale.ROOT) : "") {
            case "true" -> true;
            case "false" -> false;
            default -> null;
        };
    }

    static boolean isTrue(JsonNode node) {
        return Boolean.TRUE.equals(bool(node));
    }

    /** ESPN leaves out the seconds: "2026-11-28T22:00Z". Without a zone it's UTC. */
    static @Nullable Instant instant(JsonNode node) {
        String text = text(node);
        if (text == null) {
            return null;
        }
        try {
            var parsed = DateTimeFormatter.ISO_DATE_TIME.parseBest(text, OffsetDateTime::from, LocalDateTime::from);
            return parsed instanceof OffsetDateTime time
                    ? time.toInstant()
                    : ((LocalDateTime) parsed).toInstant(ZoneOffset.UTC);
        } catch (DateTimeException e) {
            return null;
        }
    }

    /** "1D428A" or "#1d428a" as "#1d428a". */
    static @Nullable String color(JsonNode node) {
        var hex = HEX_COLOR.matcher(orEmpty(text(node)));
        return hex.matches() ? "#" + hex.group(1).toLowerCase(Locale.ROOT) : null;
    }

    /** The objects of a list, without the nulls and strings ESPN sometimes mixes in. */
    static Stream<JsonNode> objects(JsonNode list) {
        return list.isArray() ? list.valueStream().filter(JsonNode::isObject) : Stream.empty();
    }

    /** ESPN's parallel lists of names and values as one object, so the order of the columns never matters. */
    static JsonNode row(JsonNode names, JsonNode values) {
        ObjectNode row = JsonNodeFactory.instance.objectNode();
        for (int i = 0; i < Math.min(names.size(), values.size()); i++) {
            row.set(orEmpty(text(names.path(i))), values.path(i));
        }
        return row;
    }

    /** The two halves of "39-90"; missing nodes when it isn't a pair. */
    record Pair(JsonNode made, JsonNode attempted) {}

    static Pair pair(JsonNode node) {
        String text = orEmpty(text(node));
        int dash = text.indexOf('-');
        return dash < 0
                ? new Pair(MissingNode.getInstance(), MissingNode.getInstance())
                : new Pair(StringNode.valueOf(text.substring(0, dash)), StringNode.valueOf(text.substring(dash + 1)));
    }

    /** String.strip() leaves no-break spaces alone. */
    private static String strip(String text) {
        int start = 0;
        int end = text.length();
        while (start < end && isBlank(text.charAt(start))) {
            start++;
        }
        while (end > start && isBlank(text.charAt(end - 1))) {
            end--;
        }
        return text.substring(start, end);
    }

    private static boolean isBlank(char c) {
        return Character.isWhitespace(c) || Character.isSpaceChar(c);
    }
}
