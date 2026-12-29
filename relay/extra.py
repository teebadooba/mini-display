#!/usr/bin/env python3
"""Movies in theaters with their review scores, new uploads from a few YouTube channels, local headlines and
the state of the L lines, boiled down to one small JSON object the screen reads (feed::extra in feeds/feeds.cpp).

  {"mat": when the movies were read, "movies": [{"t": title, "c": critics 0-100 or -1, "a": audience or -1, "f": 1 fresh, "k": 1 certified, "w": "DEC 25"}],
   "clips": [{"w": channel, "t": title, "at": seconds since 1970}],
   "lat": when the headlines were read, "by": whose they are, "local": [headline, ...],
   "lines": [{"n": "RED", "c": "c60c30", "s": 0 normal / 1 planned work or a note / 2 delays or disruption, "m": the status in words}]}

Sources and the channels to follow are in extra.json beside this file. Uses only Python's standard library and curl.
    extra.py --sample DIR   writes core/sample_extra.cpp to standard output from saved answers in DIR (for the built-in copy)
"""
import calendar, html, json, os, re, subprocess, sys, time, unicodedata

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
    o.append("}")
    return "\n".join(o) + "\n"

if __name__ == "__main__":
    here = os.path.dirname(os.path.abspath(__file__))
    cfg = json.load(open(os.path.join(here, "extra.json")))
    if len(sys.argv) > 2 and sys.argv[1] == "--sample":
        d = sys.argv[2]; rd = lambda n: open(os.path.join(d, n), "rb").read()
        doc = {"movies": movies(rd("rtp.body")), "clips": clips([("Markiplier", rd("yt_mark.body").decode()), ("Northernlion", rd("yt_nl.body").decode())]),
               "local": local(rd("bcc.body").decode("utf-8", "replace")), "by": clean(cfg.get("localBy", "LOCAL"), 13), "lines": lines(rd("cta.body"))}
        sys.stdout.write(cpp(doc))
    else:
        print(json.dumps(build(cfg), indent=1))
