package app.nihongopath.srs;

import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Locale;
import java.util.UUID;

@CapacitorPlugin(name = "NativeTts")
public class NativeTtsPlugin extends Plugin implements TextToSpeech.OnInitListener {
    private final Object lock = new Object();
    private TextToSpeech tts;
    private boolean ready = false;
    private boolean initFailed = false;
    private int jaStatus = TextToSpeech.LANG_NOT_SUPPORTED;
    private PluginCall pendingSpeakCall = null;

    private int selectJapaneseLanguage(TextToSpeech engine) {
        int result = engine.setLanguage(Locale.JAPAN);
        if (result == TextToSpeech.LANG_MISSING_DATA || result == TextToSpeech.LANG_NOT_SUPPORTED) {
            result = engine.setLanguage(Locale.JAPANESE);
        }
        return result;
    }

    @Override
    public void load() {
        super.load();
        synchronized (lock) {
            try {
                tts = new TextToSpeech(getContext(), this);
            } catch (Exception e) {
                initFailed = true;
            }
        }
    }

    @Override
    public void onInit(int status) {
        PluginCall toRun;
        synchronized (lock) {
            if (tts == null) {
                initFailed = true;
                toRun = pendingSpeakCall;
                pendingSpeakCall = null;
            } else {
                if (status == TextToSpeech.SUCCESS) {
                    jaStatus = selectJapaneseLanguage(tts);
                    tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                        @Override
                        public void onStart(String utteranceId) {}

                        @Override
                        public void onDone(String utteranceId) {
                            notifyListeners("ttsDone", new JSObject().put("id", utteranceId));
                        }

                        @Override
                        public void onError(String utteranceId) {
                            notifyListeners("ttsDone", new JSObject().put("id", utteranceId).put("error", true));
                        }
                    });
                    ready = true;
                } else {
                    initFailed = true;
                }
                toRun = pendingSpeakCall;
                pendingSpeakCall = null;
            }
        }

        if (toRun != null) {
            executeSpeak(toRun);
        }
    }

    @PluginMethod
    public void speak(PluginCall call) {
        PluginCall superseded = null;
        boolean runNow = false;
        boolean noEngine = false;

        synchronized (lock) {
            if (initFailed || tts == null) {
                noEngine = true;
            } else if (!ready) {
                superseded = pendingSpeakCall;
                pendingSpeakCall = call;
            } else {
                runNow = true;
            }
        }

        if (superseded != null) {
            JSObject prev = new JSObject();
            prev.put("ok", false);
            prev.put("reason", "superseded");
            superseded.resolve(prev);
        }

        if (noEngine) {
            JSObject res = new JSObject();
            res.put("ok", false);
            res.put("reason", "no_engine");
            call.resolve(res);
            return;
        }

        if (runNow) {
            executeSpeak(call);
        }
    }

    private void executeSpeak(PluginCall call) {
        JSObject res = new JSObject();
        String text = call.getString("text", "");
        if (text == null || text.trim().isEmpty()) {
            res.put("ok", false);
            res.put("reason", "empty");
            call.resolve(res);
            return;
        }
        float rate = call.getFloat("rate", 0.95f);
        float clampedRate = Math.max(0.5f, Math.min(1.5f, rate));
        String utteranceId = UUID.randomUUID().toString();
        Bundle params = new Bundle();

        synchronized (lock) {
            if (initFailed || tts == null) {
                res.put("ok", false);
                res.put("reason", "no_engine");
            } else {
                if (jaStatus == TextToSpeech.LANG_MISSING_DATA || jaStatus == TextToSpeech.LANG_NOT_SUPPORTED) {
                    // Re-check once in case user downloaded the Japanese voice pack while app was running.
                    jaStatus = selectJapaneseLanguage(tts);
                }
                if (jaStatus == TextToSpeech.LANG_MISSING_DATA || jaStatus == TextToSpeech.LANG_NOT_SUPPORTED) {
                    res.put("ok", false);
                    res.put("reason", "missing_ja_voice");
                } else {
                    tts.setSpeechRate(clampedRate);
                    int code = tts.speak(text, TextToSpeech.QUEUE_FLUSH, params, utteranceId);
                    res.put("ok", code == TextToSpeech.SUCCESS);
                    res.put("id", utteranceId);
                    if (code != TextToSpeech.SUCCESS) {
                        res.put("reason", "speak_failed");
                    }
                }
            }
        }
        call.resolve(res);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        PluginCall canceledPending;
        synchronized (lock) {
            canceledPending = pendingSpeakCall;
            pendingSpeakCall = null;
            if (tts != null) {
                try {
                    tts.stop();
                } catch (Exception ignored) {
                    // Ignore when engine is not bound.
                }
            }
        }
        if (canceledPending != null) {
            JSObject canceled = new JSObject();
            canceled.put("ok", false);
            canceled.put("reason", "stopped");
            canceledPending.resolve(canceled);
        }
        call.resolve(new JSObject().put("ok", true));
    }

    @Override
    protected void handleOnPause() {
        PluginCall canceledPending;
        synchronized (lock) {
            canceledPending = pendingSpeakCall;
            pendingSpeakCall = null;
            if (tts != null) {
                try {
                    tts.stop();
                } catch (Exception ignored) {
                    // Ignore when engine is not bound.
                }
            }
        }
        if (canceledPending != null) {
            JSObject canceled = new JSObject();
            canceled.put("ok", false);
            canceled.put("reason", "stopped");
            canceledPending.resolve(canceled);
        }
        notifyListeners("ttsDone", new JSObject());
        super.handleOnPause();
    }

    @Override
    protected void handleOnDestroy() {
        PluginCall canceledPending;
        TextToSpeech engineToShutdown;
        synchronized (lock) {
            canceledPending = pendingSpeakCall;
            pendingSpeakCall = null;
            ready = false;
            engineToShutdown = tts;
            tts = null;
        }
        if (canceledPending != null) {
            JSObject canceled = new JSObject();
            canceled.put("ok", false);
            canceled.put("reason", "stopped");
            canceledPending.resolve(canceled);
        }
        if (engineToShutdown != null) {
            try {
                engineToShutdown.stop();
                engineToShutdown.shutdown();
            } catch (Exception ignored) {
                // Ignore shutdown exceptions.
            }
        }
        super.handleOnDestroy();
    }
}
