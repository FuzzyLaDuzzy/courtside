package app.courtside;

import java.util.ArrayList;
import java.util.List;
import java.util.TreeSet;
import tools.jackson.databind.JsonNode;

/** Where two JSON documents differ. Numbers compare by value: Python writes 0 where Java writes 0.0. */
public final class JsonDiff {

    private JsonDiff() {}

    public static List<String> between(JsonNode expected, JsonNode actual, double tolerance) {
        var differences = new ArrayList<String>();
        compare("$", expected, actual, tolerance, differences);
        return differences;
    }

    private static void compare(
            String path, JsonNode expected, JsonNode actual, double tolerance, List<String> differences) {
        if (expected.isObject() && actual.isObject()) {
            var names = new TreeSet<>(expected.propertyNames());
            names.addAll(actual.propertyNames());
            names.forEach(name ->
                    compare(path + "." + name, expected.path(name), actual.path(name), tolerance, differences));
        } else if (expected.isArray() && actual.isArray() && expected.size() == actual.size()) {
            for (int i = 0; i < expected.size(); i++) {
                compare(path + "[" + i + "]", expected.path(i), actual.path(i), tolerance, differences);
            }
        } else if (expected.isNumber() && actual.isNumber()) {
            if (Math.abs(expected.asDouble() - actual.asDouble()) > tolerance) {
                differences.add(path + ": expected " + expected + " but was " + actual);
            }
        } else if (!expected.equals(actual)) {
            differences.add(path + ": expected " + describe(expected) + " but was " + describe(actual));
        }
    }

    private static String describe(JsonNode node) {
        if (node.isMissingNode()) {
            return "no such field";
        }
        return node.isArray() ? "a list of " + node.size() : node.toString();
    }
}
