#!/usr/bin/env python3
"""What is on nearby, and the trains through two street crossings, for relay/extra.py.

Events, soonest first (kinds: L library, V village, P park district, C county government, T things to do around Chicago, F forest preserves), as {"t": title, "p": place, "s": start in seconds since 1970, "m": minutes it lasts (0 unknown), "a": 1 all day, "k": kind letter}:
  oak park   the public library's programs (its calendar's JSON), the village's calendar page and the park district's special events page
  county     Cook County government's calendar page (board meetings, clinics, fairs) and Choose Chicago's festivals and special events
  forest     the Forest Preserves of Cook County's events (The Events Calendar's JSON)

Trains: Metra's published timetable for the BNSF line (its GTFS download), worked out for the moment each train reaches the
crossings at Oak Park Avenue (beside Berwyn station) and Harlem Avenue (beside Harlem Ave. station). Trains that do not stop are
placed between the stops either side by distance. Freight and Amtrak are not in any timetable, so they are not here.
  {"day": local midnight in seconds since 1970, "p": [[minutes after that midnight at Oak Park Ave, at Harlem Ave, flags, train number], ...]}
  flags: 1 toward Chicago, 2 stops at Berwyn, 4 stops at Harlem Ave.
"""
import csv, datetime, html, io, json, math, re, zipfile
from zoneinfo import ZoneInfo

TZ = ZoneInfo("America/Chicago")
MONTHS = {m: i + 1 for i, m in enumerate("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split())}

def stamp(text):
    """'2026-12-29 10:30:00' on Chicago's clock to seconds since 1970."""
    return int(datetime.datetime.strptime(text[:19].replace("T", " "), "%Y-%m-%d %H:%M:%S").replace(tzinfo=TZ).timestamp())

def tidy(events, now, n):
    """Drops what is over, sorts, and keeps the first n (one of each title a day)."""
    out, seen = [], set()
    for e in sorted(events, key=lambda e: (e["s"], e["t"])):
        over = e["s"] + (86400 if e["a"] else max(e["m"], 60) * 60)
        key = (e["t"], (e["s"] - 21600) // 86400)
        if over < now or not e["t"] or key in seen: continue
        seen.add(key); out.append(e)
        if len(out) == n: break
    return out

def tribe(body, clean, kind, once=False, now=0):
    """Any calendar kept with WordPress's The Events Calendar. once: one entry a title, for a listing that repeats a festival every day.
    now: when given, what is already over is passed by first, and something that runs for days and has begun counts as on all day today."""
    out, seen = [], set()
    for e in json.loads(body).get("events", []):
        try: s, f = stamp(e["start_date"]), stamp(e["end_date"])
        except Exception: continue
        v = e.get("venue") if isinstance(e.get("venue"), dict) else {}
        place = clean(re.sub(r"\s+\d{2,5}\s+[NSEW]\.?\s.*", "", html.unescape(v.get("venue") or "")), 29)   # some venues have their street address tacked on
        t = clean(e.get("title") or "", 61); a = int(bool(e.get("all_day")))
        if now and f - s > 86400 and s < now < f:   # days long and under way
            today = datetime.datetime.fromtimestamp(now, TZ).date()
            s, a = int(datetime.datetime(today.year, today.month, today.day, tzinfo=TZ).timestamp()), 1
        if now and s + (86400 if a else max((f - s) // 60, 60) * 60) < now: continue   # over: tomorrow's showing of the same thing may follow
        if once and t in seen: continue
        seen.add(t)
        out.append({"t": t, "p": place or clean(v.get("city") or "", 29), "s": s, "m": max(0, min(1440, (f - s) // 60)), "a": a, "k": kind})
    return out

def forest(body, clean, now, n=12):
    return tidy(tribe(body, clean, "F", now=now), now, n)

def parks(page, clean):
    """The park district's special events, from the cards on its page."""
    out = []
    for c in re.split(r'<[a-z]+ class="pdop_event_card"', page)[1:]:
        t = re.search(r"pdop_event_card_title[^>]*>(.*?)</h", c, re.S)
        m = [html.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", k)).strip()) for k in re.findall(r"pdop_event_card_meta_item[^>]*>(.*?)</(?:div|li|span|p)>", c, re.S)]
        d = re.search(r"([A-Z][a-z]+) (\d{1,2}),? (\d{4})", m[0]) if m else None
        if not t or not d or d.group(1)[:3] not in MONTHS: continue   # "Stay tuned for dates!"
        day = "%s-%02d-%02d" % (d.group(3), MONTHS[d.group(1)[:3]], int(d.group(2)))
        h = re.findall(r"(\d{1,2}):(\d\d)\s*(?:([ap])\.?m)?", m[1], re.I) if len(m) > 1 else []
        clock = lambda x: (int(x[0]) % 12 + (12 if x[2].lower() == "p" else 0)) * 60 + int(x[1])
        if len(h) > 1 and not h[0][2] and h[1][2]:   # "6:00 - 8:00 pm": the first time takes the second's half of the day, unless that puts it later
            h[0] = (h[0][0], h[0][1], h[1][2])
            if clock(h[0]) > clock(h[1]): h[0] = (h[0][0], h[0][1], "a")
        h = [x for x in h if x[2]]
        if h: s, mins, allday = stamp("%s %02d:%02d:00" % (day, clock(h[0]) // 60, clock(h[0]) % 60)), (max(0, clock(h[1]) - clock(h[0])) if len(h) > 1 else 0), 0
        else: s, mins, allday = stamp(day + " 00:00:00"), 0, 1
        place = m[2] if len(m) > 2 and not re.search(r"\d:\d\d|stay tuned", m[2], re.I) else "Park District"
        out.append({"t": clean(re.sub(r"<[^>]+>", "", t.group(1)), 61), "p": clean(place, 29), "s": s, "m": mins, "a": allday, "k": "P"})
    return out

def library(body, clean, now):
    out = []
    for e in json.loads(body):
        if e.get("type") != "lc_event" or not e.get("public") or not e.get("published"): continue
        try: s, f = stamp(e["start_date"]), stamp(e["end_date"])
        except Exception: continue
        if f - s > 86400 or re.match(r"\s*art exhibit", e.get("title") or "", re.I): continue   # month-long displays are not events
        b = e.get("branch"); b = list(b.values()) if isinstance(b, dict) else []
        place = b[0] if len(b) == 1 else "Library"
        place = "Online, the library" if place == "Virtual" else place.replace("Branch Library", "Branch")
        out.append({"t": clean(re.sub(r"^virtual:\s*", "", e.get("title") or "", flags=re.I), 61), "p": clean(place, 29), "s": s, "m": max(0, min(1440, (f - s) // 60)), "a": 0, "k": "L"})
    return out

def village(page, clean):
    out = []
    for a in re.findall(r"<article>(.*?)</article>", page, re.S):
        t = re.search(r'list-item-title">(.*?)</h2>', a, re.S)
        d = re.search(r'part-date">(\d+)</span>\s*<span class="part-month">(\w+)</span>\s*<span class="part-year">(\d+)', a)
        tags = re.sub(r"<[^>]+>|&nbsp;", "", (re.search(r'class="text">(.*?)</p>', a, re.S) or [0, ""])[1])
        if not t or not d or d.group(2)[:3] not in MONTHS or "Holidays" in tags: continue   # holidays are dates, not events
        desc = re.sub(r"<[^>]+>", " ", (re.search(r'list-item-block-desc">(.*?)</span>', a, re.S) or [0, ""])[1])
        day = "%s-%02d-%02d" % (d.group(3), MONTHS[d.group(2)[:3]], int(d.group(1)))
        h = re.search(r"\b(\d{1,2})(?::(\d\d))?\s*([ap])\.?m\b", desc, re.I)   # "scheduled to meet at 6:30 p.m."
        if h: hour = int(h.group(1)) % 12 + (12 if h.group(3).lower() == "p" else 0); s, allday = stamp("%s %02d:%s:00" % (day, hour, h.group(2) or "00")), 0
        else: s, allday = stamp(day + " 00:00:00"), 1
        out.append({"t": clean(t.group(1), 61), "p": "VILLAGE OF OAK PARK", "s": s, "m": 0, "a": allday, "k": "V"})
    return out

def oakpark(lib, vil, clean, now, n=12, park=()):
    """Mostly the library, which has something most days, but the next few from the village and the park district always get a place."""
    v = tidy(vil, now, 3) + tidy(list(park), now, 3); l = tidy(lib, now, n - len(v))
    return sorted(l + v, key=lambda e: (e["s"], e["t"]))

def around(gov, city, now, n=12):
    """The county tab: the county government's next few, and festivals and special events around Chicago from the city's visitor bureau."""
    g = tidy(gov, now, 4); c = tidy(city, now, n - len(g))
    return sorted(g + c, key=lambda e: (e["s"], e["t"]))

def county(page, clean, now, n=12):
    i = page.find("calendar_options")
    a, b = page.rfind(">", 0, i) + 1, page.find("</script>", i)
    opts = json.loads(json.loads(page[a:b])["fullCalendarView"][0]["calendar_options"])
    out = []
    for e in opts.get("events", []):
        try: s = stamp(e["start"])
        except Exception: continue
        try: f = stamp(e.get("end") or e["start"])
        except Exception: f = s
        t = re.sub(r"^Cook County Board of Commissioners", "County Board", html.unescape(e.get("title") or ""))
        t = re.sub(r"^Forest Preserve District of Cook County", "Forest Preserve Board", t)
        out.append({"t": clean(t, 61), "p": "COOK COUNTY", "s": s, "m": max(0, min(1440, (f - s) // 60)), "a": int(str(e.get("allDay")).lower() == "true"), "k": "C"})
    return tidy(out, now, n)

# ---- the trains through the crossings ----
def rows(z, name):
    return [{k.strip(): (v or "").strip() for k, v in r.items()} for r in csv.DictReader(io.TextIOWrapper(z.open(name), encoding="utf-8-sig"))]

def secs(t):
    h, m, s = t.split(":"); return int(h) * 3600 + int(m) * 60 + int(s)

def km(a, b):
    p = math.pi / 180; x = (b[1] - a[1]) * p * math.cos((a[0] + b[0]) / 2 * p); y = (b[0] - a[0]) * p
    return 6371 * math.hypot(x, y)

def running(cal, dates, day):
    """The service ids that run on a date."""
    d, w = day.strftime("%Y%m%d"), "monday tuesday wednesday thursday friday saturday sunday".split()[day.weekday()]
    on = {c["service_id"] for c in cal if c["start_date"] <= d <= c["end_date"] and c[w] == "1"}
    for x in dates:
        if x["date"] == d: (on.add if x["exception_type"] == "1" else on.discard)(x["service_id"])
    return on

def crossings(blob, now, route="BNSF", at=(("BERWYN", 0.0), ("HARLEM", 0.13))):
    """at: the station beside each crossing and how far beyond it, away from Chicago, the street is, in km."""
    z = zipfile.ZipFile(io.BytesIO(blob))
    stops = {s["stop_id"]: (float(s["stop_lat"]), float(s["stop_lon"])) for s in rows(z, "stops.txt")}
    trips = {t["trip_id"]: t for t in rows(z, "trips.txt") if t["route_id"] == route}
    times = {}
    for s in rows(z, "stop_times.txt"):
        if s["trip_id"] in trips: times.setdefault(s["trip_id"], []).append((int(s["stop_sequence"]), s["stop_id"], secs(s["departure_time"] or s["arrival_time"])))
    for t in times.values(): t.sort()
    # how far along the line each station is: the trip with the most stops gives the order, measured from its Chicago end
    longest = max(times.values(), key=len); order = [s[1] for s in longest]
    if trips[next(k for k, v in times.items() if v is longest)]["direction_id"] == "1": order.reverse()   # 1 runs toward Chicago
    far = {order[0]: 0.0}
    for a, b in zip(order, order[1:]): far[b] = far[a] + km(stops[a], stops[b])
    for trip in times.values():   # a station only the odd train uses: put it by its nearest neighbour on that trip
        for i, (_, sid, _) in enumerate(trip):
            if sid not in far and sid in stops:
                near = [x[1] for x in trip[max(0, i - 1):i + 2] if x[1] in far]
                if near: far[sid] = far[near[0]] + (km(stops[near[0]], stops[sid]) if far[near[0]] < far.get(near[-1], 1e9) or len(near) == 1 else -km(stops[near[0]], stops[sid]))
    spots = [far[s] + off for s, off in at]
    cal, dates = rows(z, "calendar.txt"), rows(z, "calendar_dates.txt")
    today = datetime.datetime.fromtimestamp(now, TZ).date()
    midnight = int(datetime.datetime(today.year, today.month, today.day, 12, tzinfo=TZ).timestamp()) - 43200   # timetable times count from twelve hours before noon, which matters on the two days the clocks change
    out = []
    for shift in (-1, 0, 1):
        on = running(cal, dates, today + datetime.timedelta(days=shift))
        for tid, trip in times.items():
            if trips[tid]["service_id"] not in on: continue
            pts = [(far[sid], t) for _, sid, t in trip if sid in far]
            mins = []
            for spot in spots:
                m = None
                for (d0, t0), (d1, t1) in zip(pts, pts[1:]):
                    lo, hi = min(d0, d1), max(d0, d1)
                    if lo - 0.2 <= spot <= hi + 0.2 and hi > lo: m = t0 + (t1 - t0) * min(1, max(0, (spot - d0) / (d1 - d0))); break
                mins.append(m)
            if None in mins: continue
            a, b = (round(m / 60) + shift * 1440 for m in mins)
            if a < -120 or a > 1440 + 420: continue   # from two hours before midnight's worth of yesterday to seven in the morning tomorrow
            ids = {sid for _, sid, _ in trip}
            num = re.search(r"(\d{3,4})", tid.split("_")[1] if "_" in tid else tid)
            out.append([a, b, (1 if trips[tid]["direction_id"] == "1" else 0) | (2 if at[0][0] in ids else 0) | (4 if at[1][0] in ids else 0), int(num.group(1)) if num else 0])
    out.sort()
    return {"day": midnight, "p": out[:160]}
