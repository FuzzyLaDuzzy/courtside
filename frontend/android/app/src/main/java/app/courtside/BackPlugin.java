package app.courtside;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * The web app tells Android whether back has somewhere to go inside the app (src/back.ts).
 * When it doesn't (on Scores), Android handles back itself, with its back-to-home animation.
 */
@CapacitorPlugin(name = "CourtsideBack")
public class BackPlugin extends Plugin {

    @PluginMethod
    public void setEnabled(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", true));
        if (getActivity() instanceof MainActivity) {
            MainActivity activity = (MainActivity) getActivity();
            activity.runOnUiThread(() -> activity.setBackHandledByApp(enabled));
        }
        call.resolve();
    }
}
