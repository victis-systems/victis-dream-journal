package systems.victis.sleep;

import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Plugins must be registered before the bridge starts in super.onCreate.
        registerPlugin(SaveFilePlugin.class);
        registerPlugin(DreamVoicePlugin.class);
        registerPlugin(SleepPlugin.class);
        super.onCreate(savedInstanceState);
        showForWake(getIntent());

        // Back button: give the page a chance to handle it first (it can listen for
        // the "victisandroidback" event and call preventDefault, for example to close
        // a sheet). If the page doesn't, go back in WebView history when there is any,
        // otherwise send the app to the background like a normal Android app's home
        // screen, keeping it running so nothing on screen is lost.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView == null) {
                    moveTaskToBack(true);
                    return;
                }
                webView.evaluateJavascript(
                    "(function(){try{return window.__victisAndroidBack?window.__victisAndroidBack():false;}catch(e){return false;}})()",
                    (result) -> {
                        if ("true".equals(result)) {
                            return;
                        }
                        if (webView.canGoBack()) {
                            webView.goBack();
                        } else {
                            moveTaskToBack(true);
                        }
                    }
                );
            }
        });
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        showForWake(intent);
    }

    // Opened by the wake alarm: show over the lock screen and turn the screen on, so stopping the alarm and
    // telling the dream don't need unlocking first. Only for the alarm, never otherwise: this activity is the
    // launcher, so any app can start it with the same extra, and only a ringing alarm counts.
    private void showForWake(Intent intent) {
        if (intent == null || !intent.getBooleanExtra(SleepAlarms.EXTRA_WAKE, false)) return;
        if (!AlarmService.ringing) return;
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        }
    }

    // Once the morning screen is left (or the screen goes off) and the alarm isn't ringing, the journal goes back
    // behind the lock screen. Otherwise the flag would stay on and the dreams would show over the lock screen on
    // later nights too.
    @Override
    public void onStop() {
        super.onStop();
        if (Build.VERSION.SDK_INT >= 27 && !AlarmService.ringing) {
            setShowWhenLocked(false);
            setTurnScreenOn(false);
        }
    }
}
