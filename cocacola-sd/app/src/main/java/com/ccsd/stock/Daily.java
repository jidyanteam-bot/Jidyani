package com.ccsd.stock;

import android.Manifest;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.util.Log;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONObject;

import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;

/** The home-screen widget and the daily reminder. Both show what the page last reported, so they work while the app is closed. */
public class Daily extends AppWidgetProvider {

    private static final String REMIND = "com.ccsd.stock.REMIND";

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("daily", Context.MODE_PRIVATE); }

    /** {date, lang, big, sub, left, leftLabel, low, lowLabel, title, text}: text is empty when there is nothing to remind about. */
    static void report(Context c, String json) {
        try {
            JSONObject o = new JSONObject(json);
            prefs(c).edit().putString("status", json).putString("lang", o.optString("lang", "ar")).apply();
            draw(c);
        } catch (Exception e) { Log.w("CCSD", "status", e); }
    }
    static String time(Context c) { return prefs(c).getString("time", ""); }
    static void setTime(Context c, String hhmm) { prefs(c).edit().putString("time", hhmm).apply(); schedule(c); }

    static void schedule(Context c) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        PendingIntent p = PendingIntent.getBroadcast(c, 7, new Intent(c, Daily.class).setAction(REMIND), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        am.cancel(p);
        if (!time(c).matches("\\d\\d:\\d\\d")) return;
        ZonedDateTime t = LocalDate.now().atTime(LocalTime.parse(time(c))).atZone(ZoneId.systemDefault());
        if (!t.isAfter(ZonedDateTime.now())) t = t.plusDays(1);
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, t.toInstant().toEpochMilli(), p);
    }

    @Override
    public void onReceive(Context c, Intent i) {
        String a = i.getAction();
        if (REMIND.equals(a)) { remind(c); schedule(c); draw(c); }
        else if (Intent.ACTION_BOOT_COMPLETED.equals(a) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(a) || Intent.ACTION_TIMEZONE_CHANGED.equals(a) || Intent.ACTION_TIME_CHANGED.equals(a)) {
            schedule(c);
            if (Hub.get(c).enabled()) try { HubService.start(c); } catch (Exception e) { Log.w("CCSD", "hub", e); } // starts when the app is opened instead
        } else super.onReceive(c, i);
    }
    private static JSONObject status(Context c) { try { return new JSONObject(prefs(c).getString("status", "{}")); } catch (Exception e) { return new JSONObject(); } }

    static void remind(Context c) {
        JSONObject s = status(c);
        boolean ar = !"en".equals(s.optString("lang")), today = LocalDate.now().toString().equals(s.optString("date"));
        String title = today ? s.optString("title") : ar ? "لم يُسجل مخزون اليوم" : "Today's stock is not entered";
        String text = today ? s.optString("text") : ar ? "افتح التطبيق وأدخل أرصدة اليوم." : "Open the app and enter today's balances.";
        if (title.isEmpty()) return;
        if (Build.VERSION.SDK_INT >= 33 && c.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel("daily", ar ? "التذكير اليومي" : "Daily reminder", NotificationManager.IMPORTANCE_DEFAULT));
        nm.notify(2, new Notification.Builder(c, "daily").setSmallIcon(R.drawable.ic_stat).setColor(0xFFC8102E).setContentTitle(title).setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(text)).setAutoCancel(true).setContentIntent(open(c)).build());
    }
    private static PendingIntent open(Context c) { return PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE); }

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) { draw(c); }

    private static void draw(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] ids = m == null ? new int[0] : m.getAppWidgetIds(new ComponentName(c, Daily.class));
        if (ids.length == 0) return;
        JSONObject s = status(c);
        boolean ar = !"en".equals(s.optString("lang")), some = s.has("date");
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget);
        v.setInt(R.id.w_root, "setLayoutDirection", ar ? View.LAYOUT_DIRECTION_RTL : View.LAYOUT_DIRECTION_LTR);
        v.setTextViewText(R.id.w_sub, some ? s.optString("sub") : ar ? "افتح التطبيق لعرض الرصيد" : "Open the app to show the stock");
        v.setTextViewText(R.id.w_big, some ? s.optString("big") : "—");
        v.setTextViewText(R.id.w_left, s.optString("left"));
        v.setTextViewText(R.id.w_low, s.optString("low"));
        v.setOnClickPendingIntent(R.id.w_root, open(c));
        m.updateAppWidget(ids, v);
    }
}
