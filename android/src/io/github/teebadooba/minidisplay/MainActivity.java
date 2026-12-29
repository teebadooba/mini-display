package io.github.teebadooba.minidisplay;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.DialogInterface;
import android.content.Intent;
import android.os.Bundle;
import android.provider.Settings;
import android.view.KeyEvent;
import android.view.WindowManager;

/** The home screen icon: the display, full screen, kept awake, driven by the remote. */
public class MainActivity extends Activity implements Web.Asks {
    private Web web;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);  // an idle screen must not be put to sleep by the TV
        web = new Web(this, false, this);
        setContentView(web.view);
        web.load();
    }

    @Override protected void onResume() { super.onResume(); web.resume(); }
    @Override protected void onPause() { web.pause(); super.onPause(); }
    @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }

    private static String name(int code) {
        switch (code) {
            case KeyEvent.KEYCODE_DPAD_LEFT: return "left";
            case KeyEvent.KEYCODE_DPAD_RIGHT: return "right";
            case KeyEvent.KEYCODE_DPAD_UP: return "up";
            case KeyEvent.KEYCODE_DPAD_DOWN: return "down";
            case KeyEvent.KEYCODE_DPAD_CENTER: case KeyEvent.KEYCODE_ENTER: case KeyEvent.KEYCODE_NUMPAD_ENTER: case KeyEvent.KEYCODE_BUTTON_A: return "ok";
            case KeyEvent.KEYCODE_BACK: case KeyEvent.KEYCODE_ESCAPE: case KeyEvent.KEYCODE_BUTTON_B: return "back";
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE: case KeyEvent.KEYCODE_MEDIA_PLAY: case KeyEvent.KEYCODE_MEDIA_PAUSE: return "play";
            case KeyEvent.KEYCODE_MENU: return "menu";
            default: return null;
        }
    }

    /** The remote's keys go to the page by name, so they work the same whatever the web view makes of each key. */
    @Override public boolean dispatchKeyEvent(KeyEvent e) {
        String n = name(e.getKeyCode());
        if (n == null) return super.dispatchKeyEvent(e);
        boolean held = e.getRepeatCount() > 0, arrow = "up".equals(n) || "down".equals(n);
        if (e.getAction() == KeyEvent.ACTION_DOWN && (!held || arrow))
            web.key(n, new Runnable() { public void run() { finish(); } });
        return true;
    }

    /** The page's menu row "Use this as the TV screensaver". */
    @Override public void screensaver() {
        new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
            .setTitle(R.string.saver_title).setMessage(R.string.saver_text)
            .setPositiveButton(R.string.saver_open, new DialogInterface.OnClickListener() {
                public void onClick(DialogInterface d, int w) {
                    try { startActivity(new Intent(Settings.ACTION_DREAM_SETTINGS)); }
                    catch (Exception x) { new AlertDialog.Builder(MainActivity.this, android.R.style.Theme_DeviceDefault_Dialog_Alert).setMessage(R.string.saver_none).setPositiveButton(R.string.close, null).show(); }
                }
            }).setNegativeButton(R.string.close, null).show();
    }
}
