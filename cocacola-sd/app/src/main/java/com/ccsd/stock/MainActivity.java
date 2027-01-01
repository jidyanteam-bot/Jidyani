package com.ccsd.stock;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.Environment;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.os.PowerManager;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.util.Log;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import androidx.core.content.FileProvider;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Android shell around the page built in /ccsd-app: files, sharing, printing, fingerprint, camera and backups. */
public class MainActivity extends Activity {

    private static final int FILE_CHOOSER = 1001;
    private static final int CAMERA = 1002;
    private static final int ASKED = 1003;
    private static final int KEEP_BACKUPS = 30;
    private static final String PAGE = "file:///android_asset/index.html";

    private WebView web;
    private FrameLayout root;
    private ValueCallback<Uri[]> fileCallback;
    private PermissionRequest cameraRequest;
    private final ExecutorService network = Executors.newCachedThreadPool();
    private final Map<Integer, String> answers = new ConcurrentHashMap<>();
    private final Map<String, Runnable> asked = new ConcurrentHashMap<>();
    private Speech speech;
    private volatile Uri lastUri;
    private volatile String lastMime;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        root = new FrameLayout(this);
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 35) {
            // Android 15 draws apps behind the system bars: keep the page clear of them and of the keyboard.
            root.setOnApplyWindowInsetsListener((v, in) -> {
                Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(i.left, i.top, i.right, i.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        createWeb();
        applyBars(getPreferences(MODE_PRIVATE).getBoolean("dark", false));
        speech = new Speech(this);
        Hub hub = Hub.get(this);
        hub.onChange = () -> runOnUiThread(() -> js("window.__hub&&window.__hub()"));
        if (hub.enabled()) HubService.start(this);
        Daily.schedule(this);
    }

    /** Asks for a permission the first time it is needed, then continues with or without it. */
    private void ask(String permission, Runnable then) {
        runOnUiThread(() -> {
            if (checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED) { then.run(); return; }
            asked.put(permission, then);
            requestPermissions(new String[]{permission}, ASKED);
        });
    }

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    private void createWeb() {
        web = new WebView(this);
        root.addView(web, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);           // bundled assets stay readable, other files do not
        s.setAllowContentAccess(true);         // the file chosen for a restore is a content: address
        s.setMediaPlaybackRequiresUserGesture(false); // the camera preview of the QR scanner
        s.setTextZoom(100);

        web.addJavascriptInterface(new Bridge(), "AndroidBridge");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest r) {
                return !PAGE.equals(r.getUrl().buildUpon().fragment(null).clearQuery().build().toString());
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail d) {
                // Android reclaimed the page's memory: open it again instead of closing the app.
                root.removeView(view);
                view.destroy();
                createWeb();
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                try {
                    startActivityForResult(Intent.createChooser(i, null), FILE_CHOOSER);
                    return true;
                } catch (Exception e) {
                    fileCallback = null;
                    return false;
                }
            }

            @Override
            public void onPermissionRequest(PermissionRequest r) {
                // Camera only, for scanning a connection code.
                if (!Arrays.equals(r.getResources(), new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE})) { r.deny(); return; }
                if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) { r.grant(r.getResources()); return; }
                if (cameraRequest != null) cameraRequest.deny();
                cameraRequest = r;
                requestPermissions(new String[]{Manifest.permission.CAMERA}, CAMERA);
            }
        });
        web.loadUrl(PAGE);
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        if (code == ASKED) for (String p : permissions) { Runnable r = asked.remove(p); if (r != null) r.run(); }
        if (code != CAMERA || cameraRequest == null) return;
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) cameraRequest.grant(cameraRequest.getResources());
        else cameraRequest.deny();
        cameraRequest = null;
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == FILE_CHOOSER && fileCallback != null) {
            fileCallback.onReceiveValue(resultCode == RESULT_OK && data != null && data.getData() != null ? new Uri[]{data.getData()} : null);
            fileCallback = null;
        }
    }

    @Override
    protected void onPause() {
        // the last typed value is written to the database before the app goes to the background
        js("window.flushSave&&window.flushSave()");
        network.execute(speech::stop);
        super.onPause();
    }

    @Override
    public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        if (level >= TRIM_MEMORY_UI_HIDDEN && !network.isShutdown()) network.execute(speech::release);
    }

    @Override
    protected void onDestroy() {
        speech.stop();
        Hub.get(this).onChange = () -> { };
        network.shutdownNow();
        root.removeAllViews();
        web.destroy();
        super.onDestroy();
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        web.evaluateJavascript("(window.onAndroidBack&&window.onAndroidBack())?'1':'0'", v -> {
            if (v == null || !v.contains("1")) moveTaskToBack(true);
        });
    }

    private void js(String code) {
        if (web != null) web.evaluateJavascript(code, null);
    }

    @SuppressWarnings("deprecation")
    private void applyBars(boolean dark) {
        Window w = getWindow();
        int bg = Color.parseColor(dark ? "#111214" : "#F6F5F4");
        w.setStatusBarColor(bg);
        w.setNavigationBarColor(bg);
        w.getDecorView().setSystemUiVisibility(dark ? 0 : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        root.setBackgroundColor(bg);
        web.setBackgroundColor(bg);
    }

    private File backupDir() {
        File d = new File(getFilesDir(), "backups");
        d.mkdirs();
        return d;
    }

    private File backupFile(String name) {
        if (!name.matches("[A-Za-z0-9_.-]+\\.json")) throw new IllegalArgumentException("name");
        return new File(backupDir(), name);
    }

    private File[] backups() {
        File[] f = backupDir().listFiles((d, n) -> n.endsWith(".json"));
        if (f == null) return new File[0];
        Arrays.sort(f, (a, b) -> Long.compare(b.lastModified(), a.lastModified()));
        return f;
    }

    /** Methods callable from the page as window.AndroidBridge.* (they run on a background thread). */
    private class Bridge {

        @JavascriptInterface
        public void setDark(boolean dark) {
            getPreferences(MODE_PRIVATE).edit().putBoolean("dark", dark).apply();
            runOnUiThread(() -> applyBars(dark));
        }

        @JavascriptInterface
        public void haptic() {
            runOnUiThread(() -> web.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP));
        }

        @JavascriptInterface
        public void copy(String text) {
            ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
            if (cm != null) cm.setPrimaryClip(ClipData.newPlainText("CCSD", text));
        }

        @JavascriptInterface
        public void shareText(String text) {
            send(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text));
        }

        /** Shares the file saved last, e.g. to WhatsApp or e-mail. */
        @JavascriptInterface
        public void shareLast() {
            if (lastUri == null) return;
            Intent i = new Intent(Intent.ACTION_SEND).setType(lastMime).putExtra(Intent.EXTRA_STREAM, lastUri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            i.setClipData(ClipData.newRawUri("", lastUri));
            send(i);
        }

        private void send(Intent i) {
            runOnUiThread(() -> startActivity(Intent.createChooser(i, null)));
        }

        @JavascriptInterface
        public void openUrl(String url) {
            Uri u = Uri.parse(url);
            if (!"https".equals(u.getScheme())) return;
            runOnUiThread(() -> {
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { /* no browser installed */ }
            });
        }

        /** The system print screen: a printer, or "Save as PDF". */
        @JavascriptInterface
        public void print(String title) {
            runOnUiThread(() -> {
                PrintManager pm = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                if (pm == null) return;
                PrintAttributes a = new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4.asLandscape()).build();
                pm.print(title, web.createPrintDocumentAdapter(title), a);
            });
        }

        /** Saves an exported file to Downloads/CocaCola SD. */
        @JavascriptInterface
        public boolean saveFile(String name, String mime, String base64) {
            String safe = name.replaceAll("[\\\\/:*?\"<>|]", "_");
            try {
                byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
                Uri uri;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.Downloads.DISPLAY_NAME, safe);
                    v.put(MediaStore.Downloads.MIME_TYPE, mime);
                    v.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/CocaCola SD");
                    v.put(MediaStore.Downloads.IS_PENDING, 1);
                    uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                    if (uri == null) return false;
                    try (OutputStream os = getContentResolver().openOutputStream(uri)) {
                        if (os == null) return false;
                        os.write(bytes);
                    }
                    v.clear();
                    v.put(MediaStore.Downloads.IS_PENDING, 0);
                    getContentResolver().update(uri, v, null, null);
                } else {
                    File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                    if (dir == null) return false;
                    File f = new File(dir, safe);
                    try (FileOutputStream os = new FileOutputStream(f)) { os.write(bytes); }
                    uri = FileProvider.getUriForFile(MainActivity.this, getPackageName() + ".files", f);
                }
                lastUri = uri;
                lastMime = mime;
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        /** Daily copy in the app's private storage; the newest 30 are kept. */
        @JavascriptInterface
        public boolean autoBackup(String name, String text) {
            try {
                File f = backupFile(name), tmp = new File(getCacheDir(), name + ".tmp");
                Files.write(tmp.toPath(), text.getBytes(StandardCharsets.UTF_8));
                if (!tmp.renameTo(f)) return false;
                File[] all = backups();
                for (int i = KEEP_BACKUPS; i < all.length; i++) all[i].delete();
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public String listBackups() {
            JSONArray out = new JSONArray();
            try {
                for (File f : backups()) out.put(new JSONObject().put("name", f.getName()).put("size", f.length()).put("at", f.lastModified()));
            } catch (Exception ignored) { /* an empty list is shown */ }
            return out.toString();
        }

        @JavascriptInterface
        public String readBackup(String name) {
            try {
                return new String(Files.readAllBytes(backupFile(name).toPath()), StandardCharsets.UTF_8);
            } catch (Exception e) {
                return "";
            }
        }

        /** One question to the linked PC; window.__link(id) is called when linkTake(id) has the answer. */
        @JavascriptInterface
        public void link(int id, String config, String text) {
            network.execute(() -> {
                answers.put(id, Link.ask(config, text));
                runOnUiThread(() -> js("window.__link&&window.__link(" + id + ")"));
            });
        }

        /** Longer work, answered like link(): the hub on this phone, reading a photo, the microphone. */
        @JavascriptInterface
        public void call(int id, String op, String arg) {
            network.execute(() -> {
                String a;
                try { a = work(op, arg); } catch (Exception e) { Log.w("CCSD", op, e); a = failure(e); }
                done(id, a);
            });
        }

        private String failure(Exception e) {
            try { return new JSONObject().put("err", String.valueOf(e.getMessage())).toString(); } catch (JSONException x) { return "{\"err\":\"?\"}"; }
        }

        private void done(int id, String a) {
            answers.put(id, a);
            runOnUiThread(() -> js("window.__link&&window.__link(" + id + ")"));
        }

        private String work(String op, String arg) throws Exception {
            Hub hub = Hub.get(MainActivity.this);
            Object v = JSONObject.NULL;
            switch (op) {
                case "hub": return hub.answer(new JSONObject(arg), true);
                case "hubStart":
                    hub.start();
                    HubService.start(MainActivity.this);
                    if (Build.VERSION.SDK_INT >= 33) ask(Manifest.permission.POST_NOTIFICATIONS, () -> HubService.start(MainActivity.this)); // the "running" notice
                    v = hub.info();
                    break;
                case "hubStop": hub.stop(); stopService(new Intent(MainActivity.this, HubService.class)); break;
                case "hubRotate": hub.rotate(); v = hub.info(); break;
                case "hubInfo": v = hub.info(); break;
                case "read": v = Vision.read(Base64.decode(arg, Base64.DEFAULT)); break;
                case "codes": v = Vision.codes(Base64.decode(arg, Base64.DEFAULT)); break;
                default: throw new IllegalArgumentException(op);
            }
            return new JSONObject().put("v", v).toString();
        }

        /** Starts listening. Everything heard arrives in window.__voice(type, text). */
        @JavascriptInterface
        public void voice(boolean on) {
            if (!on) { network.execute(speech::stop); return; }
            ask(Manifest.permission.RECORD_AUDIO, () -> {
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) { js("window.__voice&&window.__voice('denied','')"); return; }
                network.execute(() -> speech.start((type, text) -> runOnUiThread(() -> js("window.__voice&&window.__voice('" + type + "'," + JSONObject.quote(text) + ")"))));
            });
        }

        /** What the widget and the reminder show. */
        @JavascriptInterface
        public void status(String json) { Daily.report(MainActivity.this, json); }

        @JavascriptInterface
        public String reminder() { return Daily.time(MainActivity.this); }

        @JavascriptInterface
        public void setReminder(String hhmm) {
            Daily.setTime(MainActivity.this, hhmm);
            if (!hhmm.isEmpty() && Build.VERSION.SDK_INT >= 33) ask(Manifest.permission.POST_NOTIFICATIONS, () -> { });
        }

        /** The system's own question: may this app keep working while the screen is off? */
        @SuppressLint("BatteryLife")
        @JavascriptInterface
        public void allowBackground() {
            runOnUiThread(() -> {
                try { startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName()))); } catch (Exception ignored) { /* not offered on this phone */ }
            });
        }

        @JavascriptInterface
        public boolean backgroundAllowed() { return getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(getPackageName()); }

        @JavascriptInterface
        public String linkTake(int id) {
            String a = answers.remove(id);
            return a == null ? "{\"err\":\"OFFLINE\"}" : a;
        }

        @JavascriptInterface
        public String deviceName() {
            return Build.MANUFACTURER + " " + Build.MODEL;
        }

        @JavascriptInterface
        public boolean canBiometric() {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return false;
            BiometricManager m = getSystemService(BiometricManager.class);
            return m != null && m.canAuthenticate() == BiometricManager.BIOMETRIC_SUCCESS;
        }

        /** Answers through window.__bio(true|false). */
        @JavascriptInterface
        public void biometric(String title, String cancel) {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q || !canBiometric()) { js("window.__bio&&window.__bio(false)"); return; }
                new BiometricPrompt.Builder(MainActivity.this).setTitle(title)
                        .setNegativeButton(cancel, getMainExecutor(), (d, w) -> js("window.__bio&&window.__bio(false)"))
                        .build()
                        .authenticate(new CancellationSignal(), getMainExecutor(), new BiometricPrompt.AuthenticationCallback() {
                            @Override
                            public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult r) { js("window.__bio&&window.__bio(true)"); }

                            @Override
                            public void onAuthenticationError(int code, CharSequence msg) { js("window.__bio&&window.__bio(false)"); }
                        });
            });
        }
    }
}
