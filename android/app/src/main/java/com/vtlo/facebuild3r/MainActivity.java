package com.vtlo.facebuild3r;

import android.Manifest;
import android.app.Activity;
import android.content.ContentValues;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import java.io.IOException;
import java.io.OutputStream;
import java.util.Collections;

/** Offline shell around the bundled web app. */
public class MainActivity extends Activity {
    private static final int PICK = 1, CAMERA = 2;
    /* A reserved host that never resolves. Pages are answered from the APK, and the camera needs a secure origin. */
    private static final String HOST = "appassets.androidplatform.net";
    private PermissionRequest camera;
    private WebView web;
    private ValueCallback<Uri[]> pending;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(0xFF07070D);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowContentAccess(true); // picked photos arrive as content: URIs
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return true; // the app never leaves its own page
            }
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                return asset(r.getUrl());
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (pending != null) pending.onReceiveValue(null);
                pending = callback;
                boolean images = String.join(",", params.getAcceptTypes()).startsWith("image/");
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType(images ? "image/*" : "*/*")
                        .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                startActivityForResult(i, PICK);
                return true;
            }

            @Override
            public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> askCamera(request));
            }

            @Override
            public void onPermissionRequestCanceled(PermissionRequest request) {
                if (camera == request) camera = null;
            }
        });
        web.addJavascriptInterface(new Saver(), "FaceBuild3rAndroid");

        // Android 15 draws edge to edge, so keep the page clear of the system bars.
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(0xFF07070D);
        root.addView(web);
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            if (android.os.Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets b = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                v.setPadding(b.left, b.top, b.right, b.bottom);
            }
            return insets;
        });
        setContentView(root);
        web.loadUrl("https://" + HOST + "/web/index.html");
    }

    /* Serves the bundled files. Anything else gets an empty 404: nothing goes to the network. */
    private WebResourceResponse asset(Uri url) {
        String path = url.getPath();
        if ("https".equals(url.getScheme()) && HOST.equals(url.getHost()) && path != null && !path.contains("..")) {
            String type = path.endsWith(".html") ? "text/html" : path.endsWith(".js") ? "text/javascript"
                    : path.endsWith(".css") ? "text/css" : path.endsWith(".svg") ? "image/svg+xml" : "application/octet-stream";
            try {
                return new WebResourceResponse(type, "utf-8", getAssets().open(path.substring(1)));
            } catch (IOException e) {
                // fall through to 404
            }
        }
        if ("blob".equals(url.getScheme()) || "data".equals(url.getScheme())) return null;
        WebResourceResponse none = new WebResourceResponse("text/plain", "utf-8", null);
        none.setStatusCodeAndReasonPhrase(404, "Not found");
        none.setResponseHeaders(Collections.emptyMap());
        return none;
    }

    /* The page may only ever have the camera, and only after Android asks the user. */
    private void askCamera(PermissionRequest request) {
        boolean video = java.util.Arrays.asList(request.getResources()).contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE);
        if (!video || !HOST.equals(request.getOrigin().getHost())) {
            request.deny();
        } else if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
            request.grant(new String[] {PermissionRequest.RESOURCE_VIDEO_CAPTURE});
        } else {
            if (camera != null) camera.deny();
            camera = request;
            requestPermissions(new String[] {Manifest.permission.CAMERA}, CAMERA);
        }
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        if (code != CAMERA || camera == null) return;
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) {
            camera.grant(new String[] {PermissionRequest.RESOURCE_VIDEO_CAPTURE});
        } else {
            camera.deny();
        }
        camera = null;
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        if (request != PICK || pending == null) return;
        Uri[] picked = null;
        if (result == RESULT_OK && data != null) {
            ClipData clip = data.getClipData();
            if (clip != null) {
                picked = new Uri[clip.getItemCount()];
                for (int i = 0; i < picked.length; i++) picked[i] = clip.getItemAt(i).getUri();
            } else if (data.getData() != null) {
                picked = new Uri[] {data.getData()};
            }
        }
        pending.onReceiveValue(picked);
        pending = null;
    }

    @Override
    protected void onPause() { super.onPause(); web.onPause(); }

    @Override
    protected void onResume() { super.onResume(); web.onResume(); }

    /** Writes an export to Downloads/FaceBuild3r. */
    private class Saver {
        @JavascriptInterface
        public String save(String name, String mime, String base64) {
            try {
                ContentValues v = new ContentValues();
                v.put(MediaStore.MediaColumns.DISPLAY_NAME, name.replaceAll("[^A-Za-z0-9._-]", "_"));
                v.put(MediaStore.MediaColumns.MIME_TYPE, mime.isEmpty() ? "application/octet-stream" : mime);
                v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/FaceBuild3r");
                Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                    out.write(Base64.decode(base64, Base64.DEFAULT));
                }
                return "Saved to Downloads/FaceBuild3r";
            } catch (Exception e) {
                return "Could not save the file";
            }
        }
    }
}
