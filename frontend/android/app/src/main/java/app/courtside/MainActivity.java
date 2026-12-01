package app.courtside;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.BackEventCompat;
import androidx.activity.OnBackPressedCallback;
import androidx.annotation.NonNull;
import com.getcapacitor.BridgeActivity;
import java.util.Locale;

/**
 * Android's back button and back gesture: the web app decides what back does (src/back.ts):
 * close what's open, go back a page, or return to Scores. While it has somewhere to go, this
 * activity takes the gesture and passes its progress to the page, which shrinks and follows the
 * finger (Android 14+). On Scores the web app says it has nowhere to go (BackPlugin), and Android
 * handles back itself: its back-to-home animation, and the app moves to the background.
 */
public class MainActivity extends BridgeActivity {

    /** Asks the web app to go back; it answers false when there is nowhere left to go. */
    private static final String GO_BACK =
        "(function () { try { return !!(window.courtsideBack && window.courtsideBack()); } catch (e) { return false; } })()";

    private final OnBackPressedCallback back = new OnBackPressedCallback(true) {
        @Override
        public void handleOnBackStarted(@NonNull BackEventCompat event) {
            String edge = event.getSwipeEdge() == BackEventCompat.EDGE_RIGHT ? "right" : "left";
            run("window.courtsideBackStart && window.courtsideBackStart('" + edge + "')");
        }

        @Override
        public void handleOnBackProgressed(@NonNull BackEventCompat event) {
            run(String.format(Locale.ROOT, "window.courtsideBackProgress && window.courtsideBackProgress(%.3f)", event.getProgress()));
        }

        @Override
        public void handleOnBackCancelled() {
            run("window.courtsideBackCancel && window.courtsideBackCancel()");
        }

        @Override
        public void handleOnBackPressed() {
            WebView webView = webView();
            if (webView == null) {
                moveTaskToBack(true);
                return;
            }
            webView.evaluateJavascript(GO_BACK, handled -> {
                if (!"true".equals(handled)) moveTaskToBack(true);
            });
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(BackPlugin.class);
        super.onCreate(savedInstanceState);
        getOnBackPressedDispatcher().addCallback(this, back);
    }

    /** Called by BackPlugin: false hands back to Android (nothing left to go back to in the app). */
    void setBackHandledByApp(boolean handled) {
        back.setEnabled(handled);
    }

    private WebView webView() {
        return getBridge() == null ? null : getBridge().getWebView();
    }

    private void run(String script) {
        WebView webView = webView();
        if (webView != null) webView.evaluateJavascript(script, null);
    }
}
