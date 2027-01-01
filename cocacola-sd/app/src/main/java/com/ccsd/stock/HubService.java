package com.ccsd.stock;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.util.Log;

/** Keeps the phone reachable for the linked devices while the app is in the background or closed. */
public class HubService extends Service {

    private PowerManager.WakeLock cpu;
    private WifiManager.WifiLock wifi;

    static void start(Context c) { c.startForegroundService(new Intent(c, HubService.class)); }

    @Override
    public int onStartCommand(Intent intent, int flags, int id) {
        boolean ar = !"en".equals(getSharedPreferences("daily", MODE_PRIVATE).getString("lang", "ar"));
        NotificationManager nm = getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel("link", ar ? "الربط المباشر" : "Direct link", NotificationManager.IMPORTANCE_LOW));
        Notification n = new Notification.Builder(this, "link").setSmallIcon(R.drawable.ic_stat).setOngoing(true)
                .setContentTitle(ar ? "الربط المباشر يعمل" : "The direct link is running")
                .setContentText(ar ? "تصل الأجهزة الأخرى إلى بيانات المخزون عبر هذا الهاتف" : "Other devices reach the stock data through this phone")
                .setContentIntent(PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE)).build();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE);
        else startForeground(1, n);
        Hub hub = Hub.get(this);
        if (!hub.enabled()) { stopSelf(); return START_NOT_STICKY; }
        if (cpu == null) {
            cpu = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "ccsd:link");
            cpu.acquire();
            wifi = ((WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE)).createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "ccsd:link");
            wifi.acquire();
        }
        new Thread(() -> { try { if (!hub.running()) hub.start(); } catch (Exception e) { Log.w("CCSD", "hub", e); } }).start();
        return START_STICKY;
    }
    @Override
    public void onDestroy() {
        if (cpu != null) { cpu.release(); wifi.release(); }
        super.onDestroy();
    }
    @Override
    public IBinder onBind(Intent i) { return null; }
}
