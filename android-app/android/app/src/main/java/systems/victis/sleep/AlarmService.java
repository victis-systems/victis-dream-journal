package systems.victis.sleep;

import android.app.Notification;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioTrack;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.os.SystemClock;
import android.util.Log;
import androidx.core.app.NotificationCompat;

/**
 * The wake alarm. Plays a soft chime made in code (no sound file), starting very quiet and growing to full volume
 * over two minutes, as an alarm sound so it plays even on silent. Its notification opens the wake screen (and shows
 * it over the lock screen) and has Snooze and Stop. It stops by itself after ten minutes.
 */
public class AlarmService extends Service {
    static final String ACTION_RING = "systems.victis.sleep.RING";
    static final String ACTION_SNOOZE = "systems.victis.sleep.SNOOZE";
    static final String ACTION_STOP = "systems.victis.sleep.STOP";
    private static final String TAG = "VictisAlarm";
    private static final int NOTE_ID = 2;
    private static final int RATE = 44100;
    private static final long RAMP_MS = 120_000;
    private static final long MAX_MS = 10 * 60_000;

    static volatile boolean ringing = false;
    /** How loud the chime is right now, 0 to 1 (for checks). */
    static volatile float level = 0f;
    private volatile boolean run = false;
    private Thread player;
    private PowerManager.WakeLock wake;

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : ACTION_RING;
        if (ACTION_SNOOZE.equals(action)) {
            int min = SleepAlarms.snoozeMinutes(this);
            SleepAlarms.setAlarm(this, System.currentTimeMillis() + min * 60_000L);
            SleepPlugin.emit("snoozed", min);
            finish();
            return START_NOT_STICKY;
        }
        if (ACTION_STOP.equals(action)) {
            SleepPlugin.emit("stopped", 0);
            finish();
            return START_NOT_STICKY;
        }
        SleepAlarms.channels(this);
        Notification n = notification();
        if (Build.VERSION.SDK_INT >= 29) startForeground(NOTE_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        else startForeground(NOTE_ID, n);
        if (!ringing) {
            ringing = true;
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            wake = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "VictisSleep:alarm");
            wake.acquire(MAX_MS + 30_000);
            run = true;
            player = new Thread(this::play, "VictisAlarmSound");
            player.start();
            SleepPlugin.emit("ringing", 0);
            // Bring the wake screen up too (the full-screen notification does this when the phone is locked).
            try {
                startActivity(new Intent(this, MainActivity.class).putExtra(SleepAlarms.EXTRA_WAKE, true)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP));
            } catch (Exception e) {
                Log.i(TAG, "wake screen left to the notification: " + e.getMessage());
            }
        }
        return START_NOT_STICKY;
    }

    private Notification notification() {
        PendingIntent open = SleepAlarms.wakeScreen(this);
        PendingIntent snooze = PendingIntent.getService(this, 11, new Intent(this, AlarmService.class).setAction(ACTION_SNOOZE), SleepAlarms.immutable());
        PendingIntent stop = PendingIntent.getService(this, 12, new Intent(this, AlarmService.class).setAction(ACTION_STOP), SleepAlarms.immutable());
        return new NotificationCompat.Builder(this, SleepAlarms.CH_ALARM)
            .setSmallIcon(R.drawable.ic_stat_moon)
            .setContentTitle("Good morning")
            .setContentText("Tap to stop, then tell your dream.")
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setContentIntent(open)
            .setFullScreenIntent(open, true)
            .addAction(0, "Snooze " + SleepAlarms.snoozeMinutes(this) + " min", snooze)
            .addAction(0, "Stop", stop)
            .build();
    }

    /** One bar of the chime: four soft bell notes rising, then a rest. 3 seconds, mono. */
    static short[] chime() {
        double[] notes = { 523.25, 659.25, 783.99, 1046.5 };
        int n = RATE * 3;
        double[] mix = new double[n];
        for (int k = 0; k < notes.length; k++) {
            int start = (int) (k * 0.35 * RATE);
            for (int i = start; i < n; i++) {
                double t = (i - start) / (double) RATE;
                double env = Math.min(1, t / 0.01) * Math.exp(-t * 2.2);
                mix[i] += env * (Math.sin(2 * Math.PI * notes[k] * t) + 0.3 * Math.sin(2 * Math.PI * notes[k] * 2.01 * t)) * 0.22;
            }
        }
        // Fade the very end to silence so the bar repeats with no click.
        for (int i = n - RATE / 10; i < n; i++) mix[i] *= (n - i) / (RATE / 10.0);
        short[] out = new short[n];
        for (int i = 0; i < n; i++) out[i] = (short) Math.max(-32767, Math.min(32767, mix[i] * 32767));
        return out;
    }

    private void play() {
        short[] bar = chime();
        int min = AudioTrack.getMinBufferSize(RATE, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT);
        AudioTrack track = new AudioTrack.Builder()
            .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
            .setAudioFormat(new AudioFormat.Builder().setSampleRate(RATE).setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                .setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
            .setBufferSizeInBytes(Math.max(min, RATE))
            .setTransferMode(AudioTrack.MODE_STREAM)
            .build();
        long t0 = SystemClock.elapsedRealtime();
        short[] chunk = new short[RATE / 10];
        try {
            track.play();
            int pos = 0;
            while (run) {
                long ms = SystemClock.elapsedRealtime() - t0;
                if (ms > MAX_MS) break;
                // Quiet, then louder: from 4% to full volume over two minutes, on a curve the ear hears as even.
                float g = (float) Math.min(1.0, 0.04 + 0.96 * Math.pow(ms / (double) RAMP_MS, 2));
                level = g;
                for (int i = 0; i < chunk.length; i++) {
                    chunk[i] = (short) (bar[pos] * g);
                    pos = (pos + 1) % bar.length;
                }
                track.write(chunk, 0, chunk.length);
            }
        } catch (Exception e) {
            Log.w(TAG, "alarm sound stopped: " + e.getMessage());
        } finally {
            try { track.stop(); } catch (Exception ignored) {}
            track.release();
            level = 0f;
        }
        if (run) {
            SleepPlugin.emit("stopped", 0);
            finish();
        }
    }

    private void finish() {
        run = false;
        ringing = false;
        level = 0f;
        if (wake != null && wake.isHeld()) wake.release();
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    @Override
    public void onDestroy() {
        run = false;
        ringing = false;
        if (wake != null && wake.isHeld()) wake.release();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
