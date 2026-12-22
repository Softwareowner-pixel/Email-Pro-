package com.mailpro.secure;

import android.Manifest;
import android.app.Activity;
import android.app.ActivityManager;
import android.app.AlertDialog;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.provider.Settings;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.text.InputType;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.Toast;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

public class MainActivity extends Activity {

    private static final int REQ_FILE = 101;
    private static final int REQ_PERM = 102;
    private static final int REQ_NOTIF = 103;
    private static final int REQ_MIC = 104;
    private static final String CHANNEL_ID = "mail_messages";
    private static final String POST_NOTIF = "android.permission.POST_NOTIFICATIONS";

    private WebView web;
    private String appUrl;
    private String appHost;
    private ValueCallback<Uri[]> fileCallback;
    private PermissionRequest pendingWebPermission;
    // keepAlive: file chooser / permission / browser khulte waqt true (tab app band nahi hoti)
    private boolean keepAlive = false;
    private boolean leaving = false;

    // ---- Voice lock ("mail lock" bolo) ----
    private SpeechRecognizer speech;
    private boolean voiceWanted = false;
    private boolean mutedNotif = false;
    private boolean mutedSys = false;
    private final Handler voiceH = new Handler();
    private final Runnable voiceRestart = new Runnable() {
        @Override
        public void run() {
            if (voiceWanted) voiceListen();
        }
    };

    // Kuch phones par adjustResize kaam nahi karta: keyboard jitni jagah neeche chhor do
    private void keepAboveKeyboard() {
        final android.view.View content = findViewById(android.R.id.content);
        content.getViewTreeObserver().addOnGlobalLayoutListener(
                new android.view.ViewTreeObserver.OnGlobalLayoutListener() {
            @Override
            public void onGlobalLayout() {
                android.graphics.Rect r = new android.graphics.Rect();
                content.getWindowVisibleDisplayFrame(r);
                int[] loc = new int[2];
                content.getLocationOnScreen(loc);
                int overlap = loc[1] + content.getHeight() - r.bottom;
                int pad = overlap > 150 * getResources().getDisplayMetrics().density ? overlap : 0;
                if (content.getPaddingBottom() != pad) content.setPadding(0, 0, 0, pad);
            }
        });
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        restoreBeepIfStuck();

        // Main feature: blocks screenshots, screen recording and the recent-apps preview.
        if (!getSharedPreferences("cfg", MODE_PRIVATE).getBoolean("shot", false)) {
            getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE,
                    WindowManager.LayoutParams.FLAG_SECURE);
        }

        // App recent apps (pending apps) list mein bilkul nazar nahi aayegi.
        hideFromRecents();

        web = new WebView(this);
        setContentView(web);
        keepAboveKeyboard();
        setupWebView();

        String url = savedUrl();
        if (url == null) {
            askForUrl(null);
        } else {
            start(url);
        }

        // Page ka load pehle shuru ho chuka, ye kaam uske baad (app jaldi khulti hai).
        web.post(new Runnable() {
            @Override
            public void run() {
                ensureChannel();
                askNotifPermissionFirstTime();
                fetchFcmToken();
            }
        });
    }

    // Recent apps list se app ko hamesha chhupata hai (manifest ke saath double safety,
    // kyunke kuch phones sirf manifest ko ignore kar dete hain).
    private void hideFromRecents() {
        try {
            ActivityManager am = (ActivityManager) getSystemService(ACTIVITY_SERVICE);
            List<ActivityManager.AppTask> tasks = am.getAppTasks();
            if (tasks != null) {
                for (ActivityManager.AppTask t : tasks) {
                    t.setExcludeFromRecents(true);
                }
            }
        } catch (Throwable ignored) {
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        keepAlive = false;
        leaving = false;
        hideFromRecents();
    }

    // User Home ya Recents dabaye to app poori band + recents list se gayab
    // (kuch phones sirf manifest wali setting ko nahi maante).
    @Override
    protected void onUserLeaveHint() {
        super.onUserLeaveHint();
        if (!keepAlive && leaveClose()) {
            leaving = true;
            // Dost ko "App ko band kiya gaya" message (JS option on ho to hi bhejti hai)
            try {
                web.evaluateJavascript("window.dcLeaveNotice&&window.dcLeaveNotice()", null);
            } catch (Throwable ignored) {
            }
        }
    }

    @Override
    protected void onStop() {
        super.onStop();
        voiceStopNow();
        if (leaving && !keepAlive && !isFinishing() && !isChangingConfigurations()) {
            // Message jane ke liye thoda waqt, phir app band + recents se gayab
            web.postDelayed(new Runnable() {
                @Override
                public void run() {
                    if (leaving && !keepAlive && !isFinishing()) {
                        finishAndRemoveTask();
                    }
                }
            }, 1200);
        }
    }

    // Settings: "Home / 3-line dabane par app band" on ya off (default on)
    private boolean leaveClose() {
        return getSharedPreferences("cfg", MODE_PRIVATE).getBoolean("leaveClose", true);
    }

    private String savedUrl() {
        String saved = getSharedPreferences("cfg", MODE_PRIVATE).getString("url", null);
        if (saved != null) {
            return saved;
        }
        String def = getString(R.string.app_url).trim();
        if (def.startsWith("https://") && !def.contains("YOUR-SITE")) {
            return def;
        }
        return null;
    }

    private boolean askingUrl = false;

    private void askForUrl(String why) {
        if (askingUrl) {
            return;
        }
        askingUrl = true;
        final EditText input = new EditText(this);
        input.setHint("https://yourname.github.io/Email-Pro-/");
        input.setSingleLine(true);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        if (appUrl != null) {
            input.setText(appUrl);
        }

        new AlertDialog.Builder(this)
                .setTitle("App ka link daalo")
                .setMessage(why != null ? why : "Apni website ka poora https link sirf ek baar likho.")
                .setView(input)
                .setCancelable(false)
                .setPositiveButton("Open", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        askingUrl = false;
                        String u = input.getText().toString().trim();
                        if (u.length() == 0) {
                            finish();
                            return;
                        }
                        if (u.startsWith("http://")) {
                            Toast.makeText(MainActivity.this, "Sirf https link chalega", Toast.LENGTH_LONG).show();
                            askForUrl(null);
                            return;
                        }
                        if (!u.startsWith("https://")) {
                            u = "https://" + u;
                        }
                        getSharedPreferences("cfg", MODE_PRIVATE).edit().putString("url", u).apply();
                        start(u);
                    }
                })
                .setNegativeButton("Close", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        askingUrl = false;
                        finish();
                    }
                })
                .show();
    }

    private void start(String url) {
        appUrl = url;
        appHost = Uri.parse(url).getHost();
        web.loadUrl(url);
    }

    private void setupWebView() {
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.addJavascriptInterface(new NotifyBridge(), "AndroidNotify");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                injectNotifyShim(view, url);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                injectNotifyShim(view, url);
            }

            // Called for main-frame and sub-frame navigations on API 24+.
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (!request.isForMainFrame()) {
                    return false;
                }
                Uri u = request.getUrl();
                String scheme = u.getScheme();
                if ("about".equals(scheme) || "data".equals(scheme)
                        || "blob".equals(scheme) || "javascript".equals(scheme)) {
                    return false;
                }
                String host = u.getHost();
                if (host != null && host.equals(appHost)) {
                    return false;
                }
                try {
                    keepAlive = true;
                    startActivity(new Intent(Intent.ACTION_VIEW, u));
                } catch (Exception ignored) {
                }
                return true;
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request,
                                            android.webkit.WebResourceResponse response) {
                if (request.isForMainFrame() && response.getStatusCode() >= 400) {
                    askForUrl("Ye link nahi khula (error " + response.getStatusCode()
                            + "). Sahi https link likho.");
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    showOffline();
                }
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                if (fileCallback != null) {
                    fileCallback.onReceiveValue(null);
                }
                fileCallback = callback;
                try {
                    keepAlive = true;
                    startActivityForResult(params.createIntent(), REQ_FILE);
                } catch (Exception e) {
                    fileCallback = null;
                    return false;
                }
                return true;
            }

            @Override
            public void onPermissionRequest(PermissionRequest request) {
                handleWebPermission(request);
            }
        });
    }

    private void showOffline() {
        String safeUrl = appUrl == null ? "" : appUrl.replace("'", "%27");
        String html = "<html><head><meta name='viewport' content='width=device-width,initial-scale=1'></head>"
                + "<body style='font-family:sans-serif;text-align:center;padding:48px 20px;color:#333'>"
                + "<h3>Connection nahi hai</h3>"
                + "<p>Internet check karo, phir dobara try karo.</p>"
                + "<button style='padding:12px 28px;font-size:16px;border:0;border-radius:24px;"
                + "background:#008069;color:#fff' onclick=\"location.href='" + safeUrl + "'\">Retry</button>"
                + "</body></html>";
        web.loadDataWithBaseURL(null, html, "text/html", "utf-8", null);
    }


    // ---- Notifications (WebView ki Notification API yahan native bana di gayi hai) ----

    private void ensureChannel() {
        if (Build.VERSION.SDK_INT < 26) {
            return;
        }
        try {
            Class<?> chCls = Class.forName("android.app.NotificationChannel");
            Object ch = chCls.getConstructor(String.class, CharSequence.class, int.class)
                    .newInstance(CHANNEL_ID, "Messages", 4); // 4 = IMPORTANCE_HIGH
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            NotificationManager.class.getMethod("createNotificationChannel", chCls).invoke(nm, ch);
        } catch (Exception ignored) {
        }
    }

    // FCM token le kar SharedPreferences mein rakhta hai (JS isay AndroidNotify.fcmToken() se leta hai)
    private void fetchFcmToken() {
        try {
            com.google.firebase.messaging.FirebaseMessaging.getInstance().getToken()
                    .addOnCompleteListener(new com.google.android.gms.tasks.OnCompleteListener<String>() {
                        @Override
                        public void onComplete(com.google.android.gms.tasks.Task<String> task) {
                            if (task.isSuccessful() && task.getResult() != null) {
                                getSharedPreferences("cfg", MODE_PRIVATE).edit()
                                        .putString("fcm", task.getResult()).apply();
                            }
                        }
                    });
        } catch (Throwable ignored) {
        }
    }

    private String notifState() {
        if (Build.VERSION.SDK_INT < 33 || hasPerm(POST_NOTIF)) {
            return "granted";
        }
        boolean asked = getSharedPreferences("cfg", MODE_PRIVATE).getBoolean("notif_asked", false);
        return asked ? "denied" : "default";
    }

    private void askNotifPermissionFirstTime() {
        if (Build.VERSION.SDK_INT >= 33 && !hasPerm(POST_NOTIF)
                && !getSharedPreferences("cfg", MODE_PRIVATE).getBoolean("notif_asked", false)) {
            keepAlive = true;
            requestPermissions(new String[]{POST_NOTIF}, REQ_NOTIF);
        }
    }

    private void openNotifSettings() {
        try {
            Intent i = new Intent("android.settings.APP_NOTIFICATION_SETTINGS");
            i.putExtra("android.provider.extra.APP_PACKAGE", getPackageName());
            keepAlive = true;
            startActivity(i);
            Toast.makeText(this, "Notifications ko Allow karo", Toast.LENGTH_LONG).show();
        } catch (Exception ignored) {
        }
    }

    private void showNotification(String title, String body, String tag) {
        if (!"granted".equals(notifState())) {
            return;
        }
        try {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            Notification.Builder b;
            if (Build.VERSION.SDK_INT >= 26) {
                try {
                    b = Notification.Builder.class.getConstructor(Context.class, String.class)
                            .newInstance(this, CHANNEL_ID);
                } catch (Exception e) {
                    b = new Notification.Builder(this);
                }
            } else {
                b = new Notification.Builder(this);
            }
            Intent open = new Intent(this, MainActivity.class);
            open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            PendingIntent pi = PendingIntent.getActivity(this, 0, open,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            String t = (title == null || title.length() == 0) ? getString(R.string.app_name) : title;
            String text = body == null ? "" : body;
            b.setSmallIcon(R.drawable.ic_stat_mail)
                    .setContentTitle(t)
                    .setContentText(text)
                    .setStyle(new Notification.BigTextStyle().bigText(text))
                    .setAutoCancel(true)
                    .setContentIntent(pi)
                    .setPriority(Notification.PRIORITY_HIGH)
                    .setDefaults(Notification.DEFAULT_ALL);
            int id = (tag != null && tag.length() > 0)
                    ? tag.hashCode()
                    : (int) (System.currentTimeMillis() & 0x7fffffff);
            nm.notify(id, b.build());
        } catch (Exception ignored) {
        }
    }

    // JavaScript se call hota hai: window.AndroidNotify.show(...)
    private class NotifyBridge {
        @JavascriptInterface
        public void setScreenshot(final boolean on) {
            getSharedPreferences("cfg", MODE_PRIVATE).edit().putBoolean("shot", on).apply();
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (on) getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
                    else getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
                }
            });
        }

        // Gallery se photo/video phone mein save
        @JavascriptInterface
        public boolean saveFile(String base64, String name, String mime) {
            try {
                byte[] data = android.util.Base64.decode(base64, android.util.Base64.DEFAULT);
                boolean video = mime.startsWith("video/");
                String dir = video ? android.os.Environment.DIRECTORY_MOVIES : android.os.Environment.DIRECTORY_PICTURES;
                if (android.os.Build.VERSION.SDK_INT >= 29) {
                    android.content.ContentValues v = new android.content.ContentValues();
                    v.put("_display_name", name);
                    v.put("mime_type", mime.split(";")[0]);
                    v.put("relative_path", dir);
                    Uri target = video ? android.provider.MediaStore.Video.Media.EXTERNAL_CONTENT_URI
                            : android.provider.MediaStore.Images.Media.EXTERNAL_CONTENT_URI;
                    Uri uri = getContentResolver().insert(target, v);
                    if (uri == null) return false;
                    java.io.OutputStream out = getContentResolver().openOutputStream(uri);
                    out.write(data);
                    out.close();
                } else {
                    if (!hasPerm(Manifest.permission.WRITE_EXTERNAL_STORAGE)) {
                        keepAlive = true;
                        requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, REQ_MIC);
                        return false;
                    }
                    java.io.File file = new java.io.File(android.os.Environment.getExternalStoragePublicDirectory(dir), name);
                    file.getParentFile().mkdirs();
                    java.io.FileOutputStream out = new java.io.FileOutputStream(file);
                    out.write(data);
                    out.close();
                    android.media.MediaScannerConnection.scanFile(MainActivity.this, new String[]{file.getPath()}, null, null);
                }
                return true;
            } catch (Throwable t) {
                return false;
            }
        }

        @JavascriptInterface
        public String state() {
            return notifState();
        }

        @JavascriptInterface
        public String request() {
            final String st = notifState();
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if ("default".equals(st)) {
                        keepAlive = true;
                        requestPermissions(new String[]{POST_NOTIF}, REQ_NOTIF);
                    } else if ("denied".equals(st)) {
                        openNotifSettings();
                    }
                }
            });
            return st;
        }

        @JavascriptInterface
        public String fcmToken() {
            return getSharedPreferences("cfg", MODE_PRIVATE).getString("fcm", "");
        }

        // ---- Voice lock ----
        @JavascriptInterface
        public boolean voiceStart() {
            if (!hasPerm(Manifest.permission.RECORD_AUDIO)) return false;
            if (voiceWanted) return true;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    voiceWanted = true;
                    muteBeep(true);
                    voiceH.removeCallbacks(voiceRestart);
                    voiceListen();
                }
            });
            return true;
        }

        @JavascriptInterface
        public void voiceStop() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    voiceStopNow();
                }
            });
        }

        @JavascriptInterface
        public boolean voiceActive() {
            return voiceWanted;
        }

        @JavascriptInterface
        public void voicePerm() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (!hasPerm(Manifest.permission.RECORD_AUDIO)) {
                        keepAlive = true;
                        requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_MIC);
                    }
                }
            });
        }

        // "Only this time" chunne par Android khud hi app band hote hi ijazat bhula deta hai.
        // Is button se seedha app ki Settings khulti hai: wahan "Allow all the time" lagane se
        // phir kabhi nahi poochega. (Yeh app khud is choice ko control nahi kar sakti — Android ka apna niyam hai.)
        @JavascriptInterface
        public void openAppSettings() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        keepAlive = true;
                        Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                        i.setData(Uri.parse("package:" + getPackageName()));
                        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(i);
                    } catch (Throwable ignored) {
                    }
                }
            });
        }

        @JavascriptInterface
        public void setLeaveClose(boolean on) {
            getSharedPreferences("cfg", MODE_PRIVATE).edit().putBoolean("leaveClose", on).apply();
        }

        // Phone hilane / ulta rakhne par: app poori band + recents (pending) list se gayab
        @JavascriptInterface
        public void closeApp() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        hideFromRecents();
                        leaving = false;
                        finishAndRemoveTask();
                    } catch (Throwable t) {
                        finish();
                    }
                }
            });
        }

        @JavascriptInterface
        public void show(String title, String body, String tag) {
            showNotification(title, body, tag);
        }
    }

    private static final String NOTIFY_SHIM =
            "(function(){"
            + "var B=window.AndroidNotify;if(!B||window.__nativeNotify)return;window.__nativeNotify=true;"
            + "function N(t,o){o=o||{};this.title=String(t);this.body=String(o.body||'');this.tag=String(o.tag||'');"
            + "this.data=o.data;this.onclick=null;this.onclose=null;this.onerror=null;this.onshow=null;"
            + "try{B.show(this.title,this.body,this.tag);}catch(e){}}"
            + "N.prototype.close=function(){};N.prototype.addEventListener=function(){};N.prototype.removeEventListener=function(){};"
            + "Object.defineProperty(N,'permission',{get:function(){return B.state();}});"
            + "N.maxActions=0;"
            + "N.requestPermission=function(cb){return new Promise(function(res){"
            + "var s=B.request();if(s!=='default'){if(cb)cb(s);return res(s);}"
            + "var n=0;var t=setInterval(function(){var c=B.state();"
            + "if(c!=='default'||++n>60){clearInterval(t);if(cb)cb(c);res(c);}},500);});};"
            + "try{Object.defineProperty(window,'Notification',{value:N,writable:true,configurable:true});}catch(e){window.Notification=N;}"
            + "try{if(window.ServiceWorkerRegistration){ServiceWorkerRegistration.prototype.showNotification="
            + "function(t,o){new N(t,o);return Promise.resolve();};}}catch(e){}"
            + "try{var q=navigator.permissions&&navigator.permissions.query;if(q){"
            + "navigator.permissions.query=function(d){if(d&&d.name==='notifications'){var s=B.state();"
            + "return Promise.resolve({state:s==='default'?'prompt':s,onchange:null});}"
            + "return q.apply(navigator.permissions,arguments);};}}catch(e){}"
            + "})();";

    private void injectNotifyShim(WebView view, String url) {
        if (url == null || appHost == null) {
            return;
        }
        String host = Uri.parse(url).getHost();
        if (host != null && host.equals(appHost)) {
            view.evaluateJavascript(NOTIFY_SHIM, null);
        }
    }

    // ---- Voice lock: SpeechRecognizer lagatar sunta hai, "mail lock" milne par JS ko batata hai ----

    private void voiceListen() {
        try {
            if (!voiceWanted) return;
            if (!SpeechRecognizer.isRecognitionAvailable(this)) {
                voiceStopNow();
                return;
            }
            if (speech == null) {
                speech = SpeechRecognizer.createSpeechRecognizer(this);
                speech.setRecognitionListener(new RecognitionListener() {
                    @Override public void onReadyForSpeech(Bundle params) { }
                    @Override public void onBeginningOfSpeech() { }
                    @Override public void onRmsChanged(float rmsdB) { }
                    @Override public void onBufferReceived(byte[] buffer) { }
                    @Override public void onEndOfSpeech() { }
                    @Override public void onEvent(int eventType, Bundle params) { }

                    @Override
                    public void onPartialResults(Bundle partialResults) {
                        voiceSend(partialResults);
                    }

                    @Override
                    public void onResults(Bundle results) {
                        voiceSend(results);
                        voiceH.removeCallbacks(voiceRestart);
                        voiceH.postDelayed(voiceRestart, 30);
                    }

                    @Override
                    public void onError(int error) {
                        if (error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) {
                            voiceStopNow();
                            return;
                        }
                        // khamoshi / koi match nahi: jaldi dobara; busy / network: thoda ruk kar
                        boolean quiet = error == SpeechRecognizer.ERROR_NO_MATCH
                                || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT;
                        voiceH.removeCallbacks(voiceRestart);
                        voiceH.postDelayed(voiceRestart, quiet ? 30 : 600);
                    }
                });
            }
            Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-IN");
            i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
            i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3);
            i.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getPackageName());
            speech.startListening(i);
        } catch (Throwable t) {
            voiceH.removeCallbacks(voiceRestart);
            voiceH.postDelayed(voiceRestart, 2000);
        }
    }

    private void voiceSend(Bundle b) {
        try {
            ArrayList<String> l = b == null ? null : b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
            if (l == null || l.isEmpty() || web == null) return;
            StringBuilder sb = new StringBuilder();
            for (String t : l) {
                if (sb.length() > 0) sb.append(" | ");
                sb.append(t);
            }
            web.evaluateJavascript("window.dcVoiceHeard&&window.dcVoiceHeard("
                    + JSONObject.quote(sb.toString()) + ")", null);
        } catch (Throwable ignored) {
        }
    }

    private void voiceStopNow() {
        voiceWanted = false;
        voiceH.removeCallbacks(voiceRestart);
        if (speech != null) {
            try {
                speech.cancel();
                speech.destroy();
            } catch (Throwable ignored) {
            }
            speech = null;
        }
        muteBeep(false);
    }

    // Recogniser har baar beep karta hai; sunte waqt sirf system/notification awaaz band (media nahi)
    private void muteBeep(boolean on) {
        try {
            AudioManager am = (AudioManager) getSystemService(AUDIO_SERVICE);
            if (am == null) return;
            if (on) {
                if (!mutedNotif && !am.isStreamMute(AudioManager.STREAM_NOTIFICATION)) {
                    am.adjustStreamVolume(AudioManager.STREAM_NOTIFICATION, AudioManager.ADJUST_MUTE, 0);
                    mutedNotif = true;
                }
                if (!mutedSys && !am.isStreamMute(AudioManager.STREAM_SYSTEM)) {
                    am.adjustStreamVolume(AudioManager.STREAM_SYSTEM, AudioManager.ADJUST_MUTE, 0);
                    mutedSys = true;
                }
            } else {
                if (mutedNotif) {
                    am.adjustStreamVolume(AudioManager.STREAM_NOTIFICATION, AudioManager.ADJUST_UNMUTE, 0);
                    mutedNotif = false;
                }
                if (mutedSys) {
                    am.adjustStreamVolume(AudioManager.STREAM_SYSTEM, AudioManager.ADJUST_UNMUTE, 0);
                    mutedSys = false;
                }
            }
            getSharedPreferences("cfg", MODE_PRIVATE).edit()
                    .putBoolean("beepMuted", mutedNotif || mutedSys).apply();
        } catch (Throwable ignored) {
        }
    }

    // Agar app mute hone ke dauran band ho gayi thi to awaaz wapas karo
    private void restoreBeepIfStuck() {
        try {
            if (getSharedPreferences("cfg", MODE_PRIVATE).getBoolean("beepMuted", false)) {
                mutedNotif = true;
                mutedSys = true;
                muteBeep(false);
            }
        } catch (Throwable ignored) {
        }
    }

    // ---- Mic / camera for voice messages and calls ----

    private boolean hasPerm(String perm) {
        return checkSelfPermission(perm) == PackageManager.PERMISSION_GRANTED;
    }

    private String[] allowedResources(PermissionRequest request) {
        List<String> ok = new ArrayList<String>();
        for (String res : request.getResources()) {
            if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res) && hasPerm(Manifest.permission.RECORD_AUDIO)) {
                ok.add(res);
            } else if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res) && hasPerm(Manifest.permission.CAMERA)) {
                ok.add(res);
            }
        }
        return ok.toArray(new String[0]);
    }

    private void handleWebPermission(PermissionRequest request) {
        Uri origin = request.getOrigin();
        if (origin == null || appHost == null || !appHost.equals(origin.getHost())) {
            request.deny();
            return;
        }
        List<String> needed = new ArrayList<String>();
        for (String res : request.getResources()) {
            if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res) && !hasPerm(Manifest.permission.RECORD_AUDIO)) {
                needed.add(Manifest.permission.RECORD_AUDIO);
            } else if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res) && !hasPerm(Manifest.permission.CAMERA)) {
                needed.add(Manifest.permission.CAMERA);
            }
        }
        if (needed.isEmpty()) {
            String[] ok = allowedResources(request);
            if (ok.length > 0) {
                request.grant(ok);
            } else {
                request.deny();
            }
            return;
        }
        if (pendingWebPermission != null) {
            pendingWebPermission.deny();
        }
        pendingWebPermission = request;
        keepAlive = true;
        requestPermissions(needed.toArray(new String[0]), REQ_PERM);
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        if (requestCode == REQ_NOTIF) {
            getSharedPreferences("cfg", MODE_PRIVATE).edit().putBoolean("notif_asked", true).apply();
            return;
        }
        if (requestCode == REQ_MIC) {
            return; // JS thodi der mein dobara voiceStart() bulati hai
        }
        if (requestCode == REQ_PERM && pendingWebPermission != null) {
            String[] ok = allowedResources(pendingWebPermission);
            if (ok.length > 0) {
                pendingWebPermission.grant(ok);
            } else {
                pendingWebPermission.deny();
            }
            pendingWebPermission = null;
            return;
        }
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
    }

    // ---- Gallery / file upload ----

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_FILE) {
            if (fileCallback != null) {
                fileCallback.onReceiveValue(
                        WebChromeClient.FileChooserParams.parseResult(resultCode, data));
                fileCallback = null;
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) {
            web.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        voiceStopNow();
        if (web != null) {
            web.destroy();
        }
        super.onDestroy();
    }
}
