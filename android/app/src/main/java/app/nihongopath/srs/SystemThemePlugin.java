package app.nihongopath.srs;

import android.app.Activity;
import android.graphics.Color;
import android.view.View;
import android.view.Window;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "SystemTheme")
public class SystemThemePlugin extends Plugin {
    @PluginMethod
    @SuppressWarnings("deprecation")
    public void setTheme(PluginCall call) {
        boolean dark = Boolean.TRUE.equals(call.getBoolean("dark", false));
        Activity activity = getActivity();
        if (activity == null) {
            call.resolve();
            return;
        }
        activity.runOnUiThread(() -> {
            if (activity instanceof MainActivity) {
                ((MainActivity) activity).applySystemBarTheme(dark);
            } else {
                int bg = Color.parseColor(dark ? "#0F172A" : "#F9FAFB");
                int nav = Color.parseColor(dark ? "#1E293B" : "#FFFFFF");
                View content = activity.findViewById(android.R.id.content);
                if (content != null) {
                    content.setBackgroundColor(bg);
                }
                Window window = activity.getWindow();
                if (window != null) {
                    window.setStatusBarColor(bg);
                    window.setNavigationBarColor(nav);
                    WindowInsetsControllerCompat controller =
                        WindowCompat.getInsetsController(window, window.getDecorView());
                    if (controller != null) {
                        controller.setAppearanceLightStatusBars(!dark);
                        controller.setAppearanceLightNavigationBars(!dark);
                    }
                }
            }
            call.resolve();
        });
    }
}
