package app.nihongopath.srs;

import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private boolean darkTheme = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(NativeTtsPlugin.class);
        registerPlugin(SystemThemePlugin.class);
        super.onCreate(savedInstanceState);

        darkTheme = (getResources().getConfiguration().uiMode
            & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;

        // Handle Android 15 enforced edge-to-edge so WebView never overlaps status/nav bars, soft keyboard (IME), or cutouts.
        View content = findViewById(android.R.id.content);
        if (content != null) {
            ViewCompat.setOnApplyWindowInsetsListener(content, (v, windowInsets) -> {
                Insets insets = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars()
                        | WindowInsetsCompat.Type.ime()
                        | WindowInsetsCompat.Type.displayCutout()
                );
                v.setPadding(insets.left, insets.top, insets.right, insets.bottom);
                return windowInsets;
            });
        }

        applySystemBarTheme(darkTheme);
    }

    @SuppressWarnings("deprecation")
    public void applySystemBarTheme(boolean dark) {
        this.darkTheme = dark;
        int bg = Color.parseColor(dark ? "#0F172A" : "#F9FAFB");
        int nav = Color.parseColor(dark ? "#1E293B" : "#FFFFFF");
        View content = findViewById(android.R.id.content);
        if (content != null) {
            content.setBackgroundColor(bg);
        }
        Window window = getWindow();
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

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        applySystemBarTheme(darkTheme);
        View content = findViewById(android.R.id.content);
        if (content != null) {
            content.post(() -> applySystemBarTheme(darkTheme));
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applySystemBarTheme(darkTheme);
        }
    }
}
