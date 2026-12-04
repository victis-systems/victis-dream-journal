package systems.victis.sleep;

import android.app.Notification;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import androidx.core.app.NotificationCompat;
import java.text.DateFormat;
import java.util.Date;

/**
 * Keeps sleep sounds going with the screen off. The sounds themselves are made and mixed by the page (Web Audio);
 * this foreground service keeps the app alive and the processor awake while they play, and shows a quiet
 * notification saying so. With a sleep timer it also ends itself shortly after the timer runs out, in case the page
 * can't (the page's own audio clock has already faded and stopped the sound by then).
 */
public class SleepSoundService extends Service {
    static final String EXTRA_ENDS_AT = "endsAt";
    private static final int NOTE_ID = 1;
    static volatile boolean running = false;
    static volatile long endsAt = 0;
    private PowerManager.WakeLock wake;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable timeUp = () -> {
        SleepPlugin.emit("nightEnded", 0);
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
    };

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        endsAt = intent != null ? intent.getLongExtra(EXTRA_ENDS_AT, 0) : 0;
        SleepAlarms.channels(this);
        Notification n = notification();
        if (Build.VERSION.SDK_INT >= 29) startForeground(NOTE_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        else startForeground(NOTE_ID, n);
        running = true;
        if (wake == null) {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            wake = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "VictisSleep:sounds");
            wake.setReferenceCounted(false);
        }
        // All night means until morning: hold the processor at most 12 hours.
        long hold = endsAt > 0 ? Math.max(60_000, endsAt - System.currentTimeMillis() + 60_000) : 12 * 3600_000L;
        wake.acquire(hold);
        handler.removeCallbacks(timeUp);
        if (endsAt > 0) handler.postDelayed(timeUp, Math.max(1000, endsAt - System.currentTimeMillis() + 15_000));
        return START_NOT_STICKY;
    }

    private Notification notification() {
        Intent open = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 21, open, SleepAlarms.immutable());
        String text = endsAt > 0
            ? "Fades out and stops at " + DateFormat.getTimeInstance(DateFormat.SHORT).format(new Date(endsAt)) + "."
            : "Playing all night. Tap to change.";
        return new NotificationCompat.Builder(this, SleepAlarms.CH_NIGHT)
            .setSmallIcon(R.drawable.ic_stat_moon)
            .setContentTitle("Sleep sounds")
            .setContentText(text)
            .setOngoing(true)
            .setSilent(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setContentIntent(pi)
            .build();
    }

    @Override
    public void onDestroy() {
        running = false;
        endsAt = 0;
        handler.removeCallbacks(timeUp);
        if (wake != null && wake.isHeld()) wake.release();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
