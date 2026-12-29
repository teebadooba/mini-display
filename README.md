# Mini display

A tiny desk display that runs in a browser: the day at a glance, planes overhead, storm radar, scores, headlines,
a day and night world map, plus pixel art and self-playing games. Made to sit on an iPad in a dock.

## Put it on an iPad

1. Open the site in Safari.
2. Tap Share, then Add to Home Screen. The icon opens it full screen, with no browser bars.
3. In Settings, under Display & Brightness, set Auto-Lock to Never while it sits in the dock.
4. Tap the left or right half of the picture to change mode. Tap Close for the controls, including Sound.

## How it gets its data

The page reads the feeds itself, from the device it runs on, so nothing needs to stay running elsewhere:
the National Weather Service, ESPN's scoreboards, the US Geological Survey and Iowa State's radar pictures.
Headlines (NPR) and planes (adsb.fi) do not allow a web page on another site to read them, so the job in
`.github/workflows/feeds.yml` reads those two every few minutes and leaves them in `live.json` on the `data` branch.
The same job reads more for the Now showing, New uploads, Chicago, L trains, World news and Lake Michigan modes (`relay/extra.py`):
movies in theaters with their review scores, new uploads from the YouTube channels listed in `relay/extra.json`,
Block Club Chicago's headlines, the CTA's status for each L line, world and environment headlines (BBC when it answers, otherwise NPR),
the National Weather Service's nearshore forecast and harbor wind, and where the newest hourly NPR newscast is, for the bulletin option under Sound.
GitHub's timer never started the job, so a run keeps reading every four minutes for five and a half hours and then starts the next run itself.
To follow other channels, edit `relay/extra.json`.

## Files

- `index.html` is the page. `modes.js` is the display itself, compiled from C++ (the same code runs on a small ESP32 screen).
  It is a built file: change the source and rebuild rather than editing it.
- `relay/snap.py` and `relay/urls.json` are what the job runs.
- `manifest.webmanifest` and the icons make Add to Home Screen behave like an app.
