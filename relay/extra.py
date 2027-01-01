#!/usr/bin/env python3
"""Movies in theaters with their review scores, new uploads from a few YouTube channels, local headlines and
the state of the L lines, boiled down to one small JSON object the screen reads (feed::extra in feeds/feeds.cpp).

  {"mat": when the movies were read, "movies": [{"t": title, "c": critics 0-100 or -1, "a": audience or -1, "f": 1 fresh, "k": 1 certified, "w": "DEC 25"}],
   "clips": [{"w": channel, "t": title, "at": seconds since 1970}],
   "lat": when the headlines were read, "by": whose they are, "local": [headline, ...],
   "lines": [{"n": "RED", "c": "c60c30", "s": 0 normal / 1 planned work or a note / 2 delays or disruption, "m": the status in words}],
   "world": [headline from abroad, ...], "wby": whose, "planet": [environment and climate headline, ...],
   "lake": {"w": water temperature F, "a": air F, "ws": wind mph, "wg": gust, "wd": "NE", "lv": level in feet, "al": warning in force, "days": [{"n": "TONIGHT", "lo": 1, "hi": 2, "w": "E 6-12 MPH"}]},
   "ev": {"op": [event, ...], "cc": [...], "fp": [...]}   (Oak Park, Cook County, the Forest Preserves; an event is {"t","p","s","m","a","k"}, see events.py),
   "rail": {"day": local midnight, "p": [[minutes at Oak Park Ave, at Harlem Ave, flags, train number], ...]}   (Metra's timetable at two crossings, see events.py),
   "cast": {"npr": {"u": sound file of the newest news bulletin, "at": when it went out}, ...}}   (cast is read by the page, not the screen)

Sources and the channels to follow are in extra.json beside this file. Uses only Python's standard library and curl.
    extra.py --sample DIR   writes core/sample_extra.cpp to standard output from saved answers in DIR (for the built-in copy)
"""
import calendar, datetime, email.utils, html, json, os, re, subprocess, sys, time, unicodedata

SWAP = {"\u2018": "'", "\u2019": "'", "\u201c": '"', "\u201d": '"', "\u2013": "-", "\u2014": "-", "\u2026": "...", "\u00a0": " "}

def clean(s, n):
    """Any text to the capital letters and signs the screen's font has, at most n characters."""
    s = html.unescape(html.unescape(s or ""))
    s = "".join(SWAP.get(c, c) for c in s)
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()
    s = re.sub(r"\s+", " ", s).strip().upper()
    s = "".join(c for c in s if 32 <= ord(c) <= 95)
    if len(s) > n: s = s[:n - 3].rstrip() + "..."
    return s

def get(url, tries=2):
    for i in range(tries):
        r = subprocess.run(["curl", "-s", "-m", "20", "--fail", "-A", "ESP32HTTPClient", url], capture_output=True)
        if r.returncode == 0 and r.stdout: return r.stdout
        if i + 1 < tries: time.sleep(3)
    return None

def num(v):
    try: return max(0, min(100, int(v)))
    except (TypeError, ValueError): return -1

def movies(body):
    out = []
    for m in json.loads(body)["grid"]["list"]:
        c, a = m.get("criticsScore") or {}, m.get("audienceScore") or {}
        if num(c.get("score")) < 0 or not m.get("title"): continue   # nothing to show until the critics have weighed in
        w = re.search(r"([A-Z][a-z]{2}) (\d{1,2}),", m.get("releaseDateText") or "")
        out.append({"t": clean(m["title"], 33), "c": num(c.get("score")), "a": num(a.get("score")), "f": int(c.get("sentiment") == "positive"),
                    "k": int(bool(c.get("certified"))), "w": ("%s %d" % (w.group(1).upper(), int(w.group(2)))) if w else ""})
        if len(out) == 10: break
    return out

def clips(feeds, old=()):
    """feeds: [(channel name, the channel's Atom feed as text, or "" if it did not answer)]. The newest few from each channel, newest first, ten in all.
    A channel that did not answer keeps what it had in old, the last result."""
    out, each = [], max(2, 10 // max(1, len(feeds)))
    for who, xml in feeds:
        if "<entry>" not in xml: out += [c for c in old if c.get("w") == clean(who, 15)][:each]; continue
        n = 0
        for e in re.findall(r"<entry>(.*?)</entry>", xml, re.S):
            if n == each: break
            t, p, link = re.search(r"<title>(.*?)</title>", e, re.S), re.search(r"<published>(.*?)</published>", e), re.search(r'<link rel="alternate" href="([^"]*)"', e)
            if not t or not p or (link and "/shorts/" in link.group(1)): continue
            try: at = calendar.timegm(time.strptime(p.group(1)[:19], "%Y-%m-%dT%H:%M:%S"))
            except ValueError: continue
            out.append({"w": clean(who, 15), "t": clean(t.group(1), 71), "at": at}); n += 1
    out.sort(key=lambda c: -c["at"])
    return out[:10]

def local(xml):
    items = re.findall(r"<item>(.*?)</item>", xml, re.S)
    out = []
    for it in items:
        t = re.search(r"<title>(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?</title>", it, re.S)
        if t and clean(t.group(1), 99): out.append(clean(t.group(1), 99))
        if len(out) == 10: break
    return out

def heads(xml, n=10):
    """The item titles of any RSS feed."""
    out = []
    for it in re.findall(r"<item[ >](.*?)</item>", xml, re.S):
        t = re.search(r"<title>(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?</title>", it, re.S)
        if t and clean(t.group(1), 99) and clean(t.group(1), 99) not in out: out.append(clean(t.group(1), 99))
        if len(out) == n: break
    return out

def first(sources, n):
    """sources: [[whose, feed address], ...]. The headlines of the first one that answers, and whose they are."""
    for by, url in sources:
        b = get(url)
        h = heads(b.decode("utf-8", "replace"), n) if b else []
        if len(h) >= 3: return h, clean(by, 13)
    return [], ""

def mix(feeds, n):
    """Headlines from several feeds, taken in turn."""
    lists = [heads((get(u) or b"").decode("utf-8", "replace"), n) for u in feeds]
    out = []
    for i in range(n):
        for l in lists:
            if i < len(l) and l[i] not in out: out.append(l[i])
    return out[:n]

def cast(xml, want):
    """The newest episode of a news bulletin podcast: where its sound file is, and when it went out. want: a word its title must hold."""
    ch = re.search(r"<title>(.*?)</title>", xml, re.S)
    if not ch or want.lower() not in html.unescape(ch.group(1)).lower(): return None
    it = re.search(r"<item[ >](.*?)</item>", xml, re.S)
    if not it: return None
    u, d = re.search(r'<enclosure[^>]*url="([^"]+)"', it.group(1)), re.search(r"<pubDate>(.*?)</pubDate>", it.group(1))
    if not u or not html.unescape(u.group(1)).startswith("https://"): return None
    try:
        when = email.utils.parsedate_to_datetime(d.group(1).strip())   # honours the zone the feed writes
        at = int((when if when.tzinfo else when.replace(tzinfo=datetime.timezone.utc)).timestamp())
    except Exception: at = 0
    return {"u": html.unescape(u.group(1)), "at": at}

COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"]
WORDS = {"NORTH": "N", "NORTHEAST": "NE", "EAST": "E", "SOUTHEAST": "SE", "SOUTH": "S", "SOUTHWEST": "SW", "WEST": "W", "NORTHWEST": "NW", "VARIABLE": "VAR"}

def nearshore(text, zone="Northerly Island"):
    """The nearshore forecast for Chicago's lakefront: [{"n": "TONIGHT", "lo": 1, "hi": 2, "w": "E 6-12 MPH"}, ...]"""
    block = next((b for b in text.split("$$") if zone in b), "")
    out = []
    for name, body in re.findall(r"^\.([A-Z][A-Z ]+?)\.\.\.(.*?)(?=^\.[A-Z]|\Z)", block, re.S | re.M):
        body = re.sub(r"\s+", " ", body)
        w = re.search(r"Waves (\d+) to (\d+) f", body) or re.search(r"Waves (?:around |up to )?(\d+)() f", body)
        lo, hi = (int(w.group(1)), int(w.group(2) or w.group(1))) if w else (0, 0)
        if w and not w.group(2) and "or less" in body: lo = 0
        k = re.search(r"([A-Za-z]+) winds? (?:around )?(\d+)(?: to (\d+))? kt", body)
        wind = ""
        if k:
            a, b = round(int(k.group(2)) * 1.15), round(int(k.group(3) or k.group(2)) * 1.15)
            wind = "%s %s MPH" % (WORDS.get(k.group(1).upper(), k.group(1).upper()[:3]), ("%d-%d" % (a, b)) if b != a else str(a))
        out.append({"n": clean(name.replace("REST OF ", "").replace("THIS ", ""), 13), "lo": min(lo, 99), "hi": min(hi, 99), "w": clean(wind, 17)})
        if len(out) == 4: break
    return out

def harbor(body):
    """Wind and air at the harbor station, from the weather service."""
    d = json.loads(body); rows = [f["properties"] for f in d["features"]] if "features" in d else [d["properties"]]   # newest first; the newest often has gaps
    v = lambda k: next((x for x in ((r.get(k) or {}).get("value") for r in rows) if x is not None), None)
    out = {}
    if v("temperature") is not None: out["a"] = round(v("temperature") * 1.8 + 32)
    if v("windSpeed") is not None: out["ws"] = round(v("windSpeed") / 1.609)
    if v("windGust") is not None: out["wg"] = round(v("windGust") / 1.609)
    if v("windDirection") is not None: out["wd"] = COMPASS[int((v("windDirection") + 22.5) // 45) % 8]
    return out

def gauge(body):
    """The newest reading from a NOAA water gauge, or None."""
    try: return float(json.loads(body)["data"][-1]["v"])
    except Exception: return None

def shore(url):
    """Water F at the Chicago shore from the weather service's daily bulletin (issued about 9 AM Central), or None if it is missing, odd or 36 hours old."""
    try:
        d = json.loads(get(url, 1) or b"")
        if time.time() - datetime.datetime.fromisoformat(d["issuanceTime"]).timestamp() >= 36 * 3600: return None
        m = re.search(r"^Chicago Shore\.{2,}[ \t]*(\d+(?:\.\d+)?)\.?\s*$", d["productText"], re.M)   # "M" (missing) does not match
        return float(m.group(1)) if m and 28 <= float(m.group(1)) <= 95 else None
    except Exception as e: print("extra: shore bulletin failed (%s)" % e); return None

def lake(cfg, old=None):
    """old: the last result. A piece that cannot be read keeps its last reading for about three hours."""
    out, old, kept = {}, old or {}, []
    def keep(keys):
        if old.get("c", 0) < 7:
            for k in keys:
                if k in old: out[k] = old[k]; kept.append(k)
    try:
        ids = json.loads(get(cfg["nearshore"]))["@graph"]
        out["days"] = nearshore(json.loads(get("https://api.weather.gov/products/" + ids[0]["id"]))["productText"])
    except Exception as e: print("extra: lake forecast failed (%s)" % e); keep(["days"])
    try:
        h = harbor(get(cfg["harbor"]))
        if not h: raise ValueError("empty")
        out.update(h)
    except Exception as e: print("extra: harbor failed (%s)" % e); keep(["a", "ws", "wg", "wd"])
    try: out["al"] = clean(json.loads(get(cfg["alerts"]))["features"][0]["properties"]["event"], 27)
    except Exception: pass
    for key, name in (("w", "waterTemp"), ("lv", "waterLevel")):
        v = gauge(get(cfg[name], 1) or b"") if cfg.get(name) else None
        if v is not None and -40 < v < 2000: out[key] = round(v, 1 if key == "w" else 2)
    if "w" not in out and cfg.get("shoreTemp"):   # the gauge has no water temperature in winter. Not kept from old: the bulletin itself stays good for 36 hours
        v = shore(cfg["shoreTemp"])
        if v is not None: out["w"] = round(v, 1)
    if kept: out["c"] = old.get("c", 0) + 1   # how many readings in a row have leaned on the last one
    return out if out.get("days") or "ws" in out else {}

NAMES = {"Red": "RED", "Blue": "BLUE", "Brn": "BROWN", "G": "GREEN", "Org": "ORANGE", "Pink": "PINK", "P": "PURPLE", "Y": "YELLOW"}

def lines(body):
    out = []
    for r in json.loads(body)["CTARoutes"]["RouteInfo"]:
        n = NAMES.get(r.get("ServiceId"))
        if not n: continue
        m = clean(r.get("RouteStatus") or "", 25)
        s = 0 if m.startswith("NORMAL") else 2 if re.search(r"DELAY|DISRUPT|SUBSTITUT|SUSPEND", m) else 1
        out.append({"n": n, "c": (r.get("RouteColorCode") or "888888").lower(), "s": s, "m": m})
    return out

def build(cfg, prev=None):
    """Reads the sources. prev is the last result: movies are read again only every six hours and the headlines every half hour."""
    prev, now, doc = prev or {}, int(time.time()), {}
    def part(keys, fn, age_key=None, keep=0):
        if age_key and prev.get(age_key, 0) > now - keep and all(k in prev for k in keys):
            for k in keys + [age_key]: doc[k] = prev[k]
            return
        try:
            got = fn()
            if not got or not all(got.values()): raise ValueError("empty")
            doc.update(got)
            if age_key: doc[age_key] = now
        except Exception as e:
            print("extra: %s failed (%s)" % (keys[0], e))
            for k in keys + ([age_key] if age_key else []):
                if k in prev: doc[k] = prev[k]
    part(["movies"], lambda: {"movies": movies(get(cfg["movies"]))}, "mat", 6 * 3600)
    part(["clips"], lambda: {"clips": clips([(who, (get("https://www.youtube.com/feeds/videos.xml?channel_id=" + cid) or b"").decode("utf-8", "replace")) for who, cid in cfg["channels"].items()], prev.get("clips", []))})
    part(["local", "by"], lambda: {"local": local(get(cfg["local"]).decode("utf-8", "replace")), "by": clean(cfg.get("localBy", "LOCAL"), 13)}, "lat", 1800)
    part(["lines"], lambda: {"lines": lines(get(cfg["trains"]))})
    if cfg.get("world"):
        def w():
            h, by = first(cfg["world"], 10)
            return {"world": h, "wby": by}
        part(["world", "wby"], w, "wat", 1500)
    if cfg.get("planet"): part(["planet"], lambda: {"planet": mix(cfg["planet"], 8)}, "pat", 3000)
    if cfg.get("lake"): part(["lake"], lambda: {"lake": lake(cfg["lake"], prev.get("lake"))}, "kat", 1500)
    if cfg.get("events"):
        import events
        def ev():
            day = time.strftime("%Y-%m-%d", time.gmtime(now - 6 * 3600)); later = time.strftime("%Y-%m-%d", time.gmtime(now + 13 * 86400))
            src = {k: u.replace("{today}", day).replace("{later}", later) for k, u in cfg["events"].items()}; old = prev.get("ev", {}); got = {}
            def one(key, fn):
                try: got[key] = fn()
                except Exception as e:
                    print("extra: events %s failed (%s)" % (key, e))
                    if key in old: got[key] = old[key]
            txt = lambda k: get(src[k]).decode("utf-8", "replace")
            def soft(fn, tab, kind):   # a second source that fails keeps what it gave last time
                try: return fn()
                except Exception as e: print("extra: an events source failed (%s)" % e); return [e for e in old.get(tab, []) if e.get("k") == kind]
            one("op", lambda: events.oakpark(events.library(get(src["library"]), clean, now), events.village(txt("village"), clean), clean, now,
                                             park=soft(lambda: events.parks(txt("parks"), clean), "op", "P") if "parks" in src else ()))
            one("cc", lambda: events.around(soft(lambda: events.county(txt("county"), clean, now), "cc", "C"), events.tribe(get(src["chicago"]), clean, "T", once=True, now=now) if "chicago" in src else [], now))
            one("fp", lambda: events.forest(get(src["forest"]), clean, now))
            return {"ev": got}
        part(["ev"], ev, "eat", 1500)
    if cfg.get("rail"):
        import events
        fresh = prev.get("rail", {}).get("day", 0) > now - 86400 - 3 * 3600   # yesterday's list still covers the small hours
        part(["rail"], lambda: {"rail": events.crossings(get(cfg["rail"]), now)}, "rat", 3 * 3600 if fresh else 0)
    if cfg.get("cinema"):
        import cinema
        part(["cine"], lambda: {"cine": cinema.lake(get, cfg["cinema"], clean, now)}, "nat", 1500 if prev.get("cine", {}).get("day", 0) > now - 86400 else 0)
    if cfg.get("sun"):
        import sky
        part(["sun"], lambda: {"sun": sky.build(get, cfg["sun"], now, prev.get("sun"))}, "uat", 840)
    if cfg.get("box"):   # the Chicago teams' box scores: read every time, because a game that is on moves
        import box
        try: doc["box"] = box.build(get, clean, now, prev.get("box"))
        except Exception as e:
            print("extra: box failed (%s)" % e)
            if "box" in prev: doc["box"] = prev["box"]
    if cfg.get("cast"):
        def c():
            got = {}
            for key, (want, url) in cfg["cast"].items():
                x = cast((get(url, 1) or b"").decode("utf-8", "replace"), want)
                if x: got[key] = x
                elif key in prev.get("cast", {}): got[key] = prev["cast"][key]
            return {"cast": got}
        part(["cast"], c, "cat", 540)
    return doc

def cpp(doc):
    q = lambda s: json.dumps(s)
    o = ["// A saved copy of the movies, uploads, local headlines and train lines. Written by relay/extra.py --sample; do not edit by hand.",
         '#include "world.hpp"', "void sampleExtra() {"]
    o.append("  static const Movie M[] = {" + ", ".join("{%s, %d, %d, %s, %s, %s}" % (q(m["t"]), m["c"], m["a"], "true" if m["f"] else "false", "true" if m["k"] else "false", q(m["w"])) for m in doc["movies"]) + "};")
    o.append("  now.nmovie = 0; for (auto &m : M) now.movie[now.nmovie++] = m;")
    o.append("  static const Clip K[] = {" + ", ".join("{%s, %s, %du}" % (q(c["w"]), q(c["t"]), c["at"]) for c in doc["clips"]) + "};")
    o.append("  now.nclip = 0; for (auto &c : K) now.clip[now.nclip++] = c;")
    o.append("  static const char *const L[] = {" + ", ".join(q(s) for s in doc["local"]) + "};")
    o.append("  now.nlocal = 0; for (auto s : L) snprintf(now.local[now.nlocal++], 100, \"%s\", s); snprintf(now.localBy, sizeof now.localBy, " + q(doc["by"]) + ");")
    o.append("  static const Train T[] = {" + ", ".join("{%s, rgb(0x%s), %d, %s}" % (q(t["n"]), t["c"], t["s"], q(t["m"])) for t in doc["lines"]) + "};")
    o.append("  now.ntrain = 0; for (auto &t : T) now.train[now.ntrain++] = t;")
    if doc.get("world"):
        o.append("  static const char *const W[] = {" + ", ".join(q(x) for x in doc["world"]) + "};")
        o.append("  now.nworld = 0; for (auto s : W) snprintf(now.world[now.nworld++], 100, \"%s\", s); snprintf(now.worldBy, sizeof now.worldBy, " + q(doc["wby"]) + ");")
    if doc.get("planet"):
        o.append("  static const char *const P[] = {" + ", ".join(q(x) for x in doc["planet"]) + "};")
        o.append("  now.nplanet = 0; for (auto s : P) snprintf(now.planet[now.nplanet++], 100, \"%s\", s);")
    k = doc.get("lake")
    if k:
        o.append("  LakeNow &k = now.lake; k = LakeNow(); now.lakeOk = true; k.water = %d; k.air = %d; k.wind = %d; k.gust = %d; snprintf(k.dir, sizeof k.dir, \"%%s\", %s); k.level = %sf; k.hasLevel = %s; snprintf(k.alert, sizeof k.alert, \"%%s\", %s);"
                 % (round(k.get("w", -99)), k.get("a", -99), k.get("ws", 0), k.get("wg", 0), q(k.get("wd", "")), k.get("lv", 0), "true" if "lv" in k else "false", q(k.get("al", ""))))
        o.append("  static const LakeDay D[] = {" + ", ".join("{%s, %d, %d, %s}" % (q(d["n"]), d["lo"], d["hi"], q(d["w"])) for d in k.get("days", [])) + "};")
        o.append("  for (auto &d : D) k.day[k.nday++] = d;")
    for key, slot in (("op", "EV_OAKPARK"), ("cc", "EV_COUNTY"), ("fp", "EV_FOREST")):
        l = (doc.get("ev") or {}).get(key) or []
        if l:
            o.append("  { static const Event E[] = {" + ", ".join("{%s, %s, %du, %d, %s, '%s'}" % (q(e["t"]), q(e["p"]), e["s"], e["m"], "true" if e["a"] else "false", e["k"]) for e in l) + "};")
            o.append("    now.nev[%s] = 0; for (auto &e : E) now.ev[%s][now.nev[%s]++] = e; }" % (slot, slot, slot))
    r = doc.get("rail")
    if r:
        o.append("  static const Pass R[] = {" + ", ".join("{%d, %d, %d, %d}" % tuple(x) for x in r["p"]) + "};")
        o.append("  now.npass = 0; for (auto &r : R) now.pass[now.npass++] = r; now.passDay = %du;" % r["day"])
    n = doc.get("cine")
    if n:
        o.append("  static const Film F[] = {" + ", ".join("{%s, %s, %d, {%s}, {%s}, %d}" % (q(f["t"]), q(f["r"]), f["m"], ", ".join(str(x[0]) for x in f["s"][:20]), ", ".join("'%s'" % x[1] for x in f["s"][:20]), len(f["s"][:20])) for f in n["f"]) + "};")
        o.append("  now.nfilm = 0; for (auto &f : F) now.film[now.nfilm++] = f; now.filmDay = %du;" % n["day"])
    u = doc.get("sun")
    if u:
        o.append("  SpaceWx &u = now.space; u = SpaceWx(); now.spaceOk = true; u.kp = %sf; u.wind = %d; u.flux = %d; u.spots = %d; u.bz = %d; snprintf(u.flare, sizeof u.flare, \"%%s\", %s); u.r = %d; u.s = %d; u.g = %d; u.flareM = %d; u.flareX = %d; u.proton = %d; u.at = %du;"
                 % (u.get("kp", -1), u.get("w", 0), u.get("f", 0), u.get("n", -1), u.get("bz", 0), q(u.get("x", "")), u.get("r", 0), u.get("s", 0), u.get("g", 0), u.get("fm", 0), u.get("fx", 0), u.get("pp", 0), u.get("at", 0)))
        o.append("  { static const float KF[] = {%s}, KD[] = {%s}; static const uint8_t GD[] = {%s}; for (float k : KF) if (k >= 0 && u.nkp < 8) u.kpNext[u.nkp++] = k; for (int i = 0; i < 3; i++) { u.kpDay[i] = KD[i]; u.gDay[i] = GD[i]; } }"
                 % (", ".join("%sf" % k for k in (u.get("kf") or [-1])), ", ".join("%sf" % k for k in (u.get("kd") or [0, 0, 0])[:3]), ", ".join(str(k) for k in (u.get("gd") or [0, 0, 0])[:3])))
        if u.get("sp"):
            o.append("  { static const SunSpot S[] = {" + ", ".join("{%d, %d, %d}" % tuple(x) for x in u["sp"]) + "}; for (auto &x : S) u.spot[u.nspot++] = x; }")
    bx = doc.get("box")
    if bx:
        o.append("#define PUT(d, s) snprintf(d, sizeof d, \"%s\", s)")
        for g in bx[:5]:
            l = ["  { BoxGame &g = now.box[now.nbox++]; g = BoxGame(); PUT(g.lg, %s); g.tm = %d; g.st = %d; PUT(g.det, %s); g.at = %du; g.chiHome = %d; g.nls = %d;" % (q(g["lg"]), g["tm"], g["st"], q(g["det"]), g["at"], int(g["chi"] == "h"), max(len(g["a"]["ls"]), len(g["h"]["ls"])))]
            for k, side in (("away", g["a"]), ("home", g["h"])):
                l.append("    PUT(g.%s.ab, %s); g.%s.score = %d; g.%s.col = rgb(0x%s); PUT(g.%s.rec, %s); { static const int16_t L[] = {%s}; int i = 0; for (int16_t v : L) if (i < 12) g.%s.ls[i++] = v; }" % (k, q(side["n"]), k, side["s"], k, side["c"], k, q(side["r"]), ", ".join(str(x) for x in (side["ls"] or [0])), k))
            if g.get("x"): l.append("    g.hasRhe = true; " + " ".join("g.%s.rhe[%d] = %d;" % (k, i, g["x"][j][i]) for j, k in enumerate(("away", "home")) for i in range(3)))
            for t in g["sec"][:4]:
                l.append("    { BoxSec &c = g.sec[g.nsec++]; PUT(c.title, %s); %s" % (q(t["t"]), " ".join("PUT(c.hd[c.ncol++], %s);" % q(h) for h in t["hd"][:5])))
                for r in t["r"][:9]: l.append("      { BoxRow &w = c.row[c.nrow++]; PUT(w.name, %s); %s }" % (q(r[0]), " ".join("PUT(w.v[%d], %s);" % (i, q(v)) for i, v in enumerate(r[1:6]))))
                l.append("    }")
            for x in g["n"][:4]: l.append("    PUT(g.note[g.nnote++], %s);" % q(x))
            l.append("  }")
            o += l
        o.insert(o.index("void sampleExtra() {") + 1, "  now.nbox = 0;")
    o.append("}")
    return "\n".join(o) + "\n"

if __name__ == "__main__":
    here = os.path.dirname(os.path.abspath(__file__))
    cfg = json.load(open(os.path.join(here, "extra.json")))
    if len(sys.argv) > 2 and sys.argv[1] == "--sample":
        d = sys.argv[2]; rd = lambda n: open(os.path.join(d, n), "rb").read()
        doc = {"movies": movies(rd("rtp.body")), "clips": clips([("Markiplier", rd("yt_mark.body").decode()), ("Northernlion", rd("yt_nl.body").decode())]),
               "local": local(rd("bcc.body").decode("utf-8", "replace")), "by": clean(cfg.get("localBy", "LOCAL"), 13), "lines": lines(rd("cta.body"))}
        doc.update({"world": heads(rd("world.body").decode("utf-8", "replace"), 10), "wby": "NPR", "planet": list(dict.fromkeys(x for pair in zip(heads(rd("env.body").decode("utf-8", "replace"), 5), heads(rd("clim.body").decode("utf-8", "replace"), 5)) for x in pair))[:8],
                    "lake": dict(harbor(rd("chii.body")), days=nearshore(json.loads(rd("nsh.json"))["productText"]), w=38.3, lv=578.64)})   # the water temperature and level here are stand-ins: the gauge could not be read when the sample was saved
        if os.path.exists(os.path.join(d, "ev")):   # saved 2026-12-29 about 8:50 in the morning, Chicago time
            import events
            at = 1798555800; e = lambda n: open(os.path.join(d, "ev", n), "rb").read(); t = lambda n: e(n).decode("utf-8", "replace")
            doc["ev"] = {"op": events.oakpark(events.library(e("lib_json.json"), clean, at), events.village(t("vop_cal.html"), clean), clean, at, park=events.parks(t("pd_ev.html"), clean)),
                         "cc": events.around(events.county(t("cc.html"), clean, at), events.tribe(e("cc_fest.json"), clean, "T", once=True), at), "fp": events.forest(e("fp_next.json"), clean, at)}
            doc["rail"] = events.crossings(e("metra.zip"), at)
        if os.path.exists(os.path.join(d, "cc")):   # saved 2026-12-29 about noon, Chicago time
            import cinema
            doc["cine"] = cinema.lake(lambda u: open(os.path.join(d, "cc", "today.html" if u.endswith("12-29") else "tomorrow.html"), "rb").read(), "{date}", clean, 1798567800)
        if os.path.exists(os.path.join(d, "sw")):   # saved 2026-12-29 about 11:45 in the morning, Chicago time
            import sky
            doc["sun"] = sky.build(lambda n: open(os.path.join(d, "sw", n), "rb").read(), {"scales": "scales.json", "kp": "kpf.json", "wind": "wind.json", "mag": "mag.json", "daily": "dsi.txt", "regions": "regions.json", "flare": "flare.json"}, 1798566300)
        if os.path.exists(os.path.join(d, "box", "box.json")):   # real games of late December 2026, and the Cubs' last game of the season so that baseball can be seen
            doc["box"] = json.load(open(os.path.join(d, "box", "box.json")))
        sys.stdout.write(cpp(doc))
    else:
        print(json.dumps(build(cfg), indent=1))
