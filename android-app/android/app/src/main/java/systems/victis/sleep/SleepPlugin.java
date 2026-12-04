package systems.victis.sleep;

import android.Manifest;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * The page's way to the phone for the night: keep sounds playing with the screen off, set the wake alarm, snooze or
 * stop it, and set the bedtime reminder. Events to the page: "alarm" with { state: ringing | snoozed | stopped },
 * "night" with { state: ended }, and "wake" when the app is opened from the alarm.
 */
@CapacitorPlugin(
    name = "VictisSleep",
    permissions = { @Permission(alias = "notifications", strings = { "android.permission.POST_NOTIFICATIONS" }) }
)
public class SleepPlugin extends Plugin {
    private static SleepPlugin live;
    private static volatile boolean openedForWake = false;

    @Override
    public void load() {
        live = this;
        SleepAlarms.channels(getContext());
        Intent i = getActivity() != null ? getActivity().getIntent() : null;
        if (i != null && i.getBooleanExtra(SleepAlarms.EXTRA_WAKE, false)) openedForWake = true;
    }

    /** Sends an event to the page if it's open. Safe to call from any thread or service. */
    static void emit(String what, int value) {
        SleepPlugin p = live;
        if (p == null) return;
        JSObject o = new JSObject();
        if ("nightEnded".equals(what)) {
            o.put("state", "ended");
            p.notifyListeners("night", o);
            return;
        }
        o.put("state", what);
        o.put("minutes", value);
        p.notifyListeners("alarm", o);
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (intent != null && intent.getBooleanExtra(SleepAlarms.EXTRA_WAKE, false)) {
            openedForWake = true;
            notifyListeners("wake", new JSObject());
        }
    }

    private boolean notificationsOn() {
        return NotificationManagerCompat.from(getContext()).areNotificationsEnabled();
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSObject r = new JSObject();
        r.put("nightRunning", SleepSoundService.running);
        r.put("nightEndsAt", SleepSoundService.endsAt);
        r.put("alarmAt", SleepAlarms.alarmAt(getContext()));
        r.put("ringing", AlarmService.ringing);
        r.put("alarmLevel", AlarmService.level);
        r.put("notifications", notificationsOn());
        r.put("exactAlarms", SleepAlarms.canExact(getContext()));
        r.put("snoozeMinutes", SleepAlarms.snoozeMinutes(getContext()));
        android.content.SharedPreferences p = SleepAlarms.prefs(getContext());
        r.put("reminderOn", p.getBoolean("remOn", false));
        r.put("reminderHour", p.getInt("remH", 22));
        r.put("reminderMinute", p.getInt("remM", 0));
        r.put("openedForWake", openedForWake);
        call.resolve(r);
    }

    /** Clears the "opened from the alarm" flag once the page has shown the wake screen. */
    @PluginMethod
    public void wakeShown(PluginCall call) {
        openedForWake = false;
        call.resolve();
    }

    @PluginMethod
    public void askNotifications(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "notificationsAnswered");
            return;
        }
        notificationsAnswered(call);
    }

    @PermissionCallback
    private void notificationsAnswered(PluginCall call) {
        JSObject r = new JSObject();
        r.put("notifications", notificationsOn());
        call.resolve(r);
    }

    @PluginMethod
    public void startNight(PluginCall call) {
        long endsAt = call.getLong("endsAt", 0L);
        Intent i = new Intent(getContext(), SleepSoundService.class).putExtra(SleepSoundService.EXTRA_ENDS_AT, endsAt);
        try {
            if (Build.VERSION.SDK_INT >= 26) getContext().startForegroundService(i);
            else getContext().startService(i);
            call.resolve();
        } catch (RuntimeException e) {
            // Android only lets the app start this while it's on screen. The sounds keep playing either way; the
            // page tries again the next time it's in front.
            call.reject("Couldn't keep sounds going with the screen off: open the app and try again.");
        }
    }

    @PluginMethod
    public void stopNight(PluginCall call) {
        getContext().stopService(new Intent(getContext(), SleepSoundService.class));
        call.resolve();
    }

    @PluginMethod
    public void setAlarm(PluginCall call) {
        long at = call.getLong("at", 0L);
        Integer snooze = call.getInt("snoozeMinutes");
        if (snooze != null) SleepAlarms.prefs(getContext()).edit().putInt("snoozeMin", Math.max(1, Math.min(30, snooze))).apply();
        if (at <= System.currentTimeMillis()) {
            call.reject("Pick a wake time later than now.");
            return;
        }
        JSObject r = new JSObject();
        r.put("set", SleepAlarms.setAlarm(getContext(), at));
        r.put("at", at);
        call.resolve(r);
    }

    @PluginMethod
    public void cancelAlarm(PluginCall call) {
        SleepAlarms.cancelAlarm(getContext());
        call.resolve();
    }

    @PluginMethod
    public void snooze(PluginCall call) {
        getContext().startService(new Intent(getContext(), AlarmService.class).setAction(AlarmService.ACTION_SNOOZE));
        call.resolve();
    }

    @PluginMethod
    public void stopAlarm(PluginCall call) {
        if (AlarmService.ringing) {
            getContext().startService(new Intent(getContext(), AlarmService.class).setAction(AlarmService.ACTION_STOP));
        }
        call.resolve();
    }

    @PluginMethod
    public void setReminder(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        int h = call.getInt("hour", 22), m = call.getInt("minute", 0);
        SleepAlarms.setReminder(getContext(), on, Math.max(0, Math.min(23, h)), Math.max(0, Math.min(59, m)));
        call.resolve();
    }

    /** Opens Android's page where exact alarms can be allowed (only ever needed on Android 12). */
    @PluginMethod
    public void openAlarmSettings(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 31) {
            Intent i = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:" + getContext().getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
        }
        call.resolve();
    }

    /** Debug builds only: ring the alarm right now, for the emulator checks. */
    @PluginMethod
    public void testRing(PluginCall call) {
        if ((getContext().getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) == 0) {
            call.reject("Not available.");
            return;
        }
        getContext().sendBroadcast(new Intent(getContext(), AlarmReceiver.class).setAction(AlarmReceiver.ACTION_FIRE));
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        if (live == this) live = null;
    }
}
