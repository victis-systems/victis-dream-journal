package systems.victis.sleep;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

/** The wake alarm went off: start the alarm sound (AlarmService), which also shows the wake screen. */
public class AlarmReceiver extends BroadcastReceiver {
    static final String ACTION_FIRE = "systems.victis.sleep.ALARM";

    @Override
    public void onReceive(Context context, Intent intent) {
        SleepAlarms.prefs(context).edit().remove("alarmAt").apply();
        Intent svc = new Intent(context, AlarmService.class).setAction(AlarmService.ACTION_RING);
        try {
            if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(svc);
            else context.startService(svc);
        } catch (RuntimeException e) {
            // Only possible if this wasn't started by the alarm itself (exact alarms may start the alarm sound).
            android.util.Log.w("VictisAlarm", "couldn't start the alarm sound: " + e.getMessage());
        }
    }
}
