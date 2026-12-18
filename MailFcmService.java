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

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Map;

// Band / killed app par bhi FCM message yahan aata hai aur notification dikha deta hai.
public class MailFcmService extends FirebaseMessagingService {

    private static final String CHANNEL_ID = "mail_messages";

    @Override
    public void onNewToken(String token) {
        getSharedPreferences("cfg", MODE_PRIVATE).edit().putString("fcm", token).apply();
    }

    // Message phone tak pahunch gaya: Worker ko batao taake bhejne wale ko double tick mile
    private void sendAck(final String url, final String room, final String id) {
        if (url == null || !url.startsWith("https://") || room == null || room.length() == 0
                || id == null || id.length() == 0) {
            return;
        }
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                    c.setRequestMethod("POST");
                    c.setConnectTimeout(8000);
                    c.setReadTimeout(8000);
                    c.setDoOutput(true);
                    String json = "{\"room\":\"" + room.replace("\"", "") + "\",\"id\":\"" + id.replace("\"", "") + "\"}";
                    OutputStream os = c.getOutputStream();
                    os.write(json.getBytes("UTF-8"));
                    os.close();
                    c.getResponseCode();
                    c.disconnect();
                } catch (Exception ignored) {
                }
            }
        }).start();
    }

    @Override
    public void onMessageReceived(RemoteMessage msg) {
        try {
            sendAck(msg.getData().get("ack"), msg.getData().get("room"), msg.getData().get("id"));
        } catch (Exception ignored) {
        }
        try {
            Map<String, String> d = msg.getData();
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
