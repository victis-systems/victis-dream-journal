package systems.victis.sleep;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.os.Build;
import java.util.Calendar;

/**
 * Everything that needs a time: the wake alarm (AlarmManager.setAlarmClock, so Android shows it as the next alarm
 * and wakes the phone for it exactly) and the daily bedtime reminder. Both are kept in SharedPreferences so they
 * come back after a restart (BootReceiver). Nothing here touches the network.
 */
final class SleepAlarms {
    static final String PREFS = "victis_sleep";
    static final String CH_NIGHT = "night";
    static final String CH_ALARM = "alarm";
    static final String CH_REMINDER = "reminder";
    static final String EXTRA_WAKE = "victis_wake";
    private static final int RC_ALARM = 1001;
    private static final int RC_REMINDER = 1002;
    private static final int RC_SHOW = 1003;

    private SleepAlarms() {}

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static void channels(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        NotificationChannel night = new NotificationChannel(CH_NIGHT, c.getString(R.string.channel_night), NotificationManager.IMPORTANCE_LOW);
        night.setDescription(c.getString(R.string.channel_night_about));
        night.setShowBadge(false);
        nm.createNotificationChannel(night);
        NotificationChannel alarm = new NotificationChannel(CH_ALARM, c.getString(R.string.channel_alarm), NotificationManager.IMPORTANCE_HIGH);
        alarm.setDescription(c.getString(R.string.channel_alarm_about));
        alarm.setSound(null, new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build()); // the service plays the sound
        alarm.setBypassDnd(true);
        nm.createNotificationChannel(alarm);
        NotificationChannel rem = new NotificationChannel(CH_REMINDER, c.getString(R.string.channel_reminder), NotificationManager.IMPORTANCE_DEFAULT);
        rem.setDescription(c.getString(R.string.channel_reminder_about));
        nm.createNotificationChannel(rem);
    }

    static int immutable() {
        return PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
    }

    /** Opens the app on its wake screen. */
    static PendingIntent wakeScreen(Context c) {
        Intent i = new Intent(c, MainActivity.class).putExtra(EXTRA_WAKE, true)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(c, RC_SHOW, i, immutable());
    }

    private static PendingIntent alarmFire(Context c) {
        return PendingIntent.getBroadcast(c, RC_ALARM, new Intent(c, AlarmReceiver.class).setAction(AlarmReceiver.ACTION_FIRE), immutable());
    }

    static boolean canExact(Context c) {
        if (Build.VERSION.SDK_INT < 31) return true;
        return c.getSystemService(AlarmManager.class).canScheduleExactAlarms();
    }

    /** Sets (or moves) the wake alarm. Returns false if Android won't allow exact alarms for the app. */
    static boolean setAlarm(Context c, long at) {
        prefs(c).edit().putLong("alarmAt", at).apply();
        AlarmManager am = c.getSystemService(AlarmManager.class);
        if (!canExact(c)) return false;
        am.setAlarmClock(new AlarmManager.AlarmClockInfo(at, wakeScreen(c)), alarmFire(c));
        return true;
    }

    static void cancelAlarm(Context c) {
        prefs(c).edit().remove("alarmAt").apply();
        c.getSystemService(AlarmManager.class).cancel(alarmFire(c));
    }

    static long alarmAt(Context c) {
        long at = prefs(c).getLong("alarmAt", 0);
        return at > System.currentTimeMillis() - 60_000 ? at : 0;
    }

    static int snoozeMinutes(Context c) {
        return prefs(c).getInt("snoozeMin", 9);
    }

    // ---- Bedtime reminder ------------------------------------------------------------------------------------
    private static PendingIntent reminderFire(Context c) {
        return PendingIntent.getBroadcast(c, RC_REMINDER, new Intent(c, ReminderReceiver.class), immutable());
    }

    static void setReminder(Context c, boolean on, int hour, int minute) {
        prefs(c).edit().putBoolean("remOn", on).putInt("remH", hour).putInt("remM", minute).apply();
        scheduleReminder(c);
    }

    /** Schedules the next bedtime reminder from the saved setting, or clears it when it's off. */
    static void scheduleReminder(Context c) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        PendingIntent pi = reminderFire(c);
        am.cancel(pi);
        SharedPreferences p = prefs(c);
        if (!p.getBoolean("remOn", false)) return;
        Calendar next = Calendar.getInstance();
        next.set(Calendar.HOUR_OF_DAY, p.getInt("remH", 22));
        next.set(Calendar.MINUTE, p.getInt("remM", 0));
        next.set(Calendar.SECOND, 0);
        next.set(Calendar.MILLISECOND, 0);
        if (next.getTimeInMillis() <= System.currentTimeMillis()) next.add(Calendar.DAY_OF_MONTH, 1);
        if (canExact(c)) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.getTimeInMillis(), pi);
        else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.getTimeInMillis(), pi);
    }

    /** After a restart, put back the alarm and the reminder. */
    static void restore(Context c) {
        long at = alarmAt(c);
        if (at > System.currentTimeMillis()) setAlarm(c, at);
        scheduleReminder(c);
    }
}
