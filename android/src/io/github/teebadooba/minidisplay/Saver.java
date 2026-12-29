package io.github.teebadooba.minidisplay;

import android.service.dreams.DreamService;

/** The screensaver: the same display, picture only. Any key on the remote ends it, as with every screensaver. */
public class Saver extends DreamService {
    private Web web;

    @Override public void onAttachedToWindow() {
        super.onAttachedToWindow();
        setInteractive(false);
        setFullscreen(true);
        setScreenBright(true);
        web = new Web(this, true, null);
        setContentView(web.view);
        web.load();
    }

    @Override public void onDreamingStarted() { super.onDreamingStarted(); web.resume(); }
    @Override public void onDreamingStopped() { web.pause(); super.onDreamingStopped(); }
    @Override public void onDetachedFromWindow() { web.destroy(); web = null; super.onDetachedFromWindow(); }
}
