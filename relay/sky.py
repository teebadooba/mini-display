"""Space weather for the mini display: NOAA's Space Weather Prediction Center, boiled down to a few numbers.
Called from extra.py. Every reader takes the raw body of one file, so they can be tried on saved copies."""
import calendar, json, re, time

def stamp(s):
    """'2026-12-29T17:41:00Z' or '2026-12-29 17:41:00' as seconds since 1970 (these files are all in UTC)."""
    m = re.match(r"(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d)", s or "")
    return calendar.timegm(tuple(int(x) for x in m.groups()) + (0,)) if m else 0

def num(v, lo, hi, d=0):
    try: x = float(v)
    except (TypeError, ValueError): return d
    return d if x != x else max(lo, min(hi, x))

def scales(body):
    """The storm scales now (radio blackouts R, radiation S, geomagnetic G, each 0 to 5) and the chances for the day ahead."""
    d = json.loads(body); cur, nxt = d.get("0", {}), d.get("1", {}); s = lambda o, k: int(num((o.get(k) or {}).get("Scale"), 0, 5))
    out = {"r": s(cur, "R"), "s": s(cur, "S"), "g": s(cur, "G")}
    out["fm"] = int(num((nxt.get("R") or {}).get("MinorProb"), 0, 100)); out["fx"] = int(num((nxt.get("R") or {}).get("MajorProb"), 0, 100)); out["pp"] = int(num((nxt.get("S") or {}).get("Prob"), 0, 100))
    out["gd"] = [s(d.get(k, {}), "G") for k in ("1", "2", "3")]   # the geomagnetic storm level expected today, tomorrow and the day after
    return out

def kp(body, now):
    """The planetary K index (0 calm to 9 extreme): the latest measured value, the next eight three-hour forecasts, and the highest expected in each of the next three days."""
    rows = [(stamp(r.get("time_tag")), num(r.get("kp"), 0, 9, -1), r.get("observed") or "") for r in json.loads(body)]
    rows = [r for r in rows if r[0] and r[1] >= 0]; seen = [r for r in rows if r[2] == "observed"]; ahead = [r for r in rows if r[0] + 3 * 3600 > now and r[2] != "observed"]
    out = {}
    if seen: out["kp"] = round(seen[-1][1], 2)
    elif ahead: out["kp"] = round(ahead[0][1], 2)
    out["kf"] = [round(r[1], 2) for r in ahead[:8]]
    out["kd"] = [round(max([r[1] for r in ahead if now + i * 86400 <= r[0] + 3 * 3600 and r[0] < now + (i + 1) * 86400] or [0]), 2) for i in range(3)]
    return out

def one(body, key, lo, hi):
    d = json.loads(body); d = d[-1] if isinstance(d, list) else d
    return int(round(num(d.get(key), lo, hi)))

def daily(text):
    """The latest line of the daily solar indices: radio flux at 10.7 cm and the sunspot number."""
    rows = [l.split() for l in text.splitlines() if re.match(r"\d{4} \d\d \d\d ", l)]
    if not rows: return {}
    r = rows[-1]; return {"f": int(num(r[3], 0, 999)), "n": int(num(r[4], 0, 999))}

def regions(body):
    """The spot groups on the sun's face today: degrees north, degrees toward the right-hand (western) edge, and a size from 1 (small) to 5 (huge)."""
    d = json.loads(body); days = sorted({r.get("observed_date") or "" for r in d})
    if not days: return []
    out = []
    for r in d:
        if r.get("observed_date") != days[-1] or not r.get("area") or r.get("latitude") is None or r.get("longitude") is None: continue
        lat, lon, a = int(num(r["latitude"], -90, 90)), int(num(r["longitude"], -90, 90)), num(r["area"], 0, 9999)
        out.append([lat, -lon, 1 if a < 50 else 2 if a < 150 else 3 if a < 300 else 4 if a < 600 else 5])   # the file counts east as positive; east is the left-hand edge
    out.sort(key=lambda s: -s[2]); return out[:12]

def flare(body):
    """The X-ray level now as a flare class, such as B6.3, C1.2, M5.0 or X1.1."""
    d = json.loads(body); d = d[-1] if isinstance(d, list) and d else {}
    c = str(d.get("current_class") or ""); return c if re.fullmatch(r"[ABCMX]\d{1,2}(\.\d)?", c) else ""

def build(get, src, now, old=None):
    """src: the address of each file. A file that cannot be read keeps its numbers from the last result (old) for about three hours, then they
    are left out; nothing at all raises."""
    out, old, kept = {}, old or {}, []
    def add(fn, keys):
        try: out.update(fn())
        except Exception as e:
            print("sky: a space weather file failed (%s)" % e)
            if old.get("c", 0) < 12:
                for k in keys:
                    if k in old: out[k] = old[k]; kept.append(k)
    txt = lambda k: get(src[k]).decode("utf-8", "replace")
    add(lambda: scales(get(src["scales"])), ["r", "s", "g", "fm", "fx", "pp", "gd"])
    add(lambda: kp(get(src["kp"]), now), ["kp", "kf", "kd"])
    add(lambda: {"w": one(get(src["wind"]), "proton_speed", 0, 3000)}, ["w"])
    add(lambda: {"bz": one(get(src["mag"]), "bz_gsm", -99, 99)}, ["bz"])
    add(lambda: daily(txt("daily")), ["f", "n"])
    add(lambda: {"sp": regions(get(src["regions"]))}, ["sp"])
    add(lambda: {"x": flare(get(src["flare"]))}, ["x"])
    if not out.get("w"): out.pop("w", None)   # a speed of nothing is a file that could not be understood
    if "kp" not in out and "w" not in out: raise ValueError("no space weather")
    if kept: out["c"] = old.get("c", 0) + 1   # how many readings in a row have leaned on the last one
    out["at"] = now; return out
