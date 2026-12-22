package com.mailpro.secure;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

import java.util.Map;

// Band / killed app par bhi FCM message yahan aata hai aur notification dikha deta hai.
public class MailFcmService extends FirebaseMessagingService {

    private static final String CHANNEL_ID = "mail_messages";

    @Override
    public void onNewToken(String token) {
        getSharedPreferences("cfg", MODE_PRIVATE).edit().putString("fcm", token).apply();
    }

    private void post(String url, String body) {
        try {
            java.net.HttpURLConnection c = (java.net.HttpURLConnection) new java.net.URL(url).openConnection();
            c.setRequestMethod("POST");
            c.setConnectTimeout(5000);
            c.setReadTimeout(5000);
            c.setDoOutput(true);
            c.getOutputStream().write(body.getBytes("UTF-8"));
            c.getResponseCode();
            c.disconnect();
        } catch (Exception ignored) {
        }
    }

    @Override
    public void onMessageReceived(RemoteMessage msg) {
        try {
            Map<String, String> d = msg.getData();
            String id = d.get("id");
            if (id != null && id.startsWith("ping-")) {   // sirf net check, koi notification nahi
                post("https://mail-hub.softwareowner.workers.dev/beat?id=" + id, "");
                return;
            }
            if (id != null && id.length() > 0 && d.get("ack") != null) {   // double tick
                post(d.get("ack"), new org.json.JSONObject().put("room", d.get("room")).put("id", id).toString());
            }
            String title = d.get("title");
            String body = d.get("body");
            if (title == null || title.length() == 0) title = getString(R.string.app_name);
            if (body == null || body.length() == 0) body = "New email";

            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            Notification.Builder b;
            if (Build.VERSION.SDK_INT >= 26) {
                NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "Messages",
                        NotificationManager.IMPORTANCE_HIGH);
                nm.createNotificationChannel(ch);
                b = new Notification.Builder(this, CHANNEL_ID);
            } else {
                b = new Notification.Builder(this);
                b.setPriority(Notification.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL);
            }
            Intent open = new Intent(this, MainActivity.class);
            open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            PendingIntent pi = PendingIntent.getActivity(this, 0, open,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            b.setSmallIcon(R.drawable.ic_stat_mail)
                    .setContentTitle(title)
                    .setContentText(body)
                    .setStyle(new Notification.BigTextStyle().bigText(body))
                    .setAutoCancel(true)
                    .setContentIntent(pi);
            nm.notify("dc-push".hashCode(), b.build());
        } catch (Exception ignored) {
        }
    }
}
