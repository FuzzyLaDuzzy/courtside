package app.courtside.support;

import java.math.BigDecimal;
import java.math.RoundingMode;

/**
 * Rounding as Python does it: by the number's exact binary value, halves to the even digit.
 * {@code String.format("%.1f", 0.25)} says 0.3 and Python 0.2.
 */
public final class Rounding {

    private Rounding() {}

    public static double round(double value, int digits) {
        return exact(value, digits).doubleValue();
    }

    /** With exactly that many decimals: "62.5", "100.0". */
    public static String fixed(double value, int digits) {
        return exact(value, digits).toPlainString();
    }

    private static BigDecimal exact(double value, int digits) {
        return new BigDecimal(value).setScale(digits, RoundingMode.HALF_EVEN);
    }
}
