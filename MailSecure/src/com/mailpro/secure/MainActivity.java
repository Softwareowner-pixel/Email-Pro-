package com.mailpro.secure;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.text.InputType;
import android.view.View;
import android.view.WindowManager;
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

import java.util.ArrayList;
import java.util.List;

public class MainActivity extends Activity {

    private static final int REQ_FILE = 101;
    private static final int REQ_PERM = 102;

    private WebView web;
    private String appUrl;
    private String appHost;
    private ValueCallback<Uri[]> fileCallback;
    private PermissionRequest pendingWebPermission;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Main feature: blocks screenshots, screen recording and the recent-apps preview.
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE,
                WindowManager.LayoutParams.FLAG_SECURE);

        web = new WebView(this);
        setContentView(web);
        setupWebView();

        String url = savedUrl();
        if (url == null) {
            askForUrl(null);
        } else {
            start(url);
        }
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

        web.setWebViewClient(new WebViewClient() {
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
        requestPermissions(needed.toArray(new String[0]), REQ_PERM);
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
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
        if (web != null) {
            web.destroy();
        }
        super.onDestroy();
    }
}
