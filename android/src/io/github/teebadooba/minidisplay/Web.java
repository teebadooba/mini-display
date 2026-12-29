package io.github.teebadooba.minidisplay;

import android.content.Context;
import android.graphics.Color;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.webkit.ValueCallback;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/**
 * The web view both the app and the screensaver show. It only ever shows the mini display's own site.
 * The page does all the work; this class loads it, keeps it on that site, and tries again when the network is down.
 */
final class Web {
    static final String HOST = "teebadooba.github.io";
    static final String PAGE = "https://" + HOST + "/mini-display/tv/?app=1";

    /** Told when the page asks for something only the app can do. */
    interface Asks { void screensaver(); }

    final WebView view;
    private final String url;
    private final Asks asks;
    private final String waiting;
    private final Handler later = new Handler(Looper.getMainLooper());
    private boolean down, failed, gone;  // down: the waiting notice is showing. failed: the load now under way hit an error.
    private final Runnable again = new Runnable() { public void run() { if (!gone) load(); } };

    Web(Context c, boolean saver, Asks a) {
        url = saver ? PAGE + "&saver=1" : PAGE;
        asks = a;
        waiting = c.getString(R.string.waiting);
        view = new WebView(c);
        view.setBackgroundColor(Color.BLACK);
        view.setOverScrollMode(View.OVER_SCROLL_NEVER);
        view.setVerticalScrollBarEnabled(false);
        view.setHorizontalScrollBarEnabled(false);
        WebSettings s = view.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);                    // the page remembers its settings there
        s.setMediaPlaybackRequiresUserGesture(false);    // a remote has no tap, so let the chimes and the bulletin play
        view.setWebViewClient(new WebViewClient() {
            // No @Override: this form arrived in Android 7, one release after the library this is compiled against. Newer TVs call it.
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return leave(r.getUrl()); }
            @SuppressWarnings("deprecation")
            @Override public boolean shouldOverrideUrlLoading(WebView v, String u) { return leave(Uri.parse(u)); }
            @Override public void onPageStarted(WebView v, String u, android.graphics.Bitmap icon) { if (u != null && u.startsWith("https://")) failed = false; }
            @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame() && !gone) { failed = true; offline(); }
            }
            @Override public void onPageFinished(WebView v, String u) { if (u != null && u.startsWith("https://") && !failed) down = false; }
        });
    }

    /** True means "do not go there". Anything off the display's own site is refused. */
    private boolean leave(Uri u) {
        if ("minidisplay".equals(u.getScheme())) { if (asks != null && "screensaver".equals(u.getHost())) asks.screensaver(); return true; }
        return !("https".equals(u.getScheme()) && HOST.equals(u.getHost()));
    }

    void load() { later.removeCallbacks(again); view.loadUrl(url); }

    private void offline() {
        down = true;  // show the notice in place of the web view's own error page, and try again in twenty seconds, for as long as it takes
        later.post(new Runnable() { public void run() {  // once the failed load has finished unwinding
            if (!gone && down) view.loadDataWithBaseURL(null, "<body style='margin:0;background:#000;color:#8a8a94;font:3vw sans-serif;display:flex;height:100vh;align-items:center;justify-content:center'>"
                + android.text.TextUtils.htmlEncode(waiting) + "</body>", "text/html", "utf-8", null);
        } });
        later.removeCallbacks(again);
        later.postDelayed(again, 20000);
    }

    /** Hands a remote key to the page. The page answers "exit" when Back had nothing left to close. */
    void key(final String name, final Runnable exit) {
        if (down) { if ("back".equals(name)) exit.run(); else load(); return; }
        view.evaluateJavascript("(function(){return window.miniTV?miniTV.key('" + name + "'):'nopage'})()", new ValueCallback<String>() {
            public void onReceiveValue(String r) {
                if ("\"exit\"".equals(r) || ("\"nopage\"".equals(r) && "back".equals(name))) exit.run();
            }
        });
    }

    void resume() { view.onResume(); view.resumeTimers(); }
    void pause() { view.onPause(); }
    void destroy() { gone = true; later.removeCallbacks(again); view.stopLoading(); view.destroy(); }
}
