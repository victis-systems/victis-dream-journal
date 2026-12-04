package systems.victis.sleep;

import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import androidx.core.app.NotificationCompat;

/** The daily bedtime reminder: one gentle notification, then the next one is scheduled for tomorrow. */
public class ReminderReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        SleepAlarms.channels(context);
        Intent open = new Intent(context, MainActivity.class).putExtra("victis_night", true)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(context, 31, open, SleepAlarms.immutable());
        NotificationManager nm = context.getSystemService(NotificationManager.class);
        nm.notify(3, new NotificationCompat.Builder(context, SleepAlarms.CH_REMINDER)
            .setSmallIcon(R.drawable.ic_stat_moon)
            .setContentTitle("Time to wind down")
            .setContentText("Put on a sound, set your wake time, and let the day go.")
            .setAutoCancel(true)
            .setContentIntent(pi)
            .build());
        SleepAlarms.scheduleReminder(context);
    }
}
