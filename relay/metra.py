#!/usr/bin/env python3
"""Metra trains for the live map: Metra's timetable (its schedule download, no key needed), moved to where the trains really are
when Metra's live feeds can be read (they need the key Metra gives out; the workflow hands it over as METRA_KEY and it is never written anywhere).

  Timetable(zip bytes, stations the map knows)
    .trains(now, live)  -> [[line, train number, headed for, 0, 0, 0, [station it last left, minutes since, next station, minutes, ...], minutes late], ...]
                           "minutes late" is only there for a train Metra's live feed knows about; without it the times are the timetable's.
    .oakpark(now, live) -> {"id": "OAKPARK", "n": "OAK PARK", "l": "M", "e": [[leaves at, 0 live / 1 timetable, minutes late], ...] toward Chicago, "w": [...] away}
  live(key) -> Live, or None when the feeds do not answer. Without it everything is the timetable: a late train still shows on time.

Only trains that are between two stations the map knows are given, so a train appears as it comes into the picture."""
import csv, datetime, io, json, math, os, re, struct, subprocess, time, zipfile
from zoneinfo import ZoneInfo

URL = "https://schedules.metrarail.com/gtfs/schedule.zip"
FEEDS = "https://gtfspublic.metrarr.com/gtfs/public/"   # positions, tripupdates: the usual transit "GTFS realtime" format
TZ = ZoneInfo("America/Chicago")
DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]

def fetch():
    r = subprocess.run(["curl", "-s", "-L", "-m", "60", "--fail", "-A", "mini-display relay", URL], capture_output=True)
    return r.stdout if r.returncode == 0 and r.stdout[:2] == b"PK" else None

def secs(t):
    h, m, s = t.split(":"); return int(h) * 3600 + int(m) * 60 + int(s)

def fields(b):
    """the numbered fields of one protobuf message, in order: (number, value). Whole numbers come as int, everything else as bytes."""
    i, n, out = 0, len(b), []
    def num():
        nonlocal i
        v = s = 0
        while True:
            c = b[i]; i += 1; v |= (c & 127) << s; s += 7
            if c < 128: return v
    while i < n:
        k = num(); w = k & 7
        if w == 0: v = num()
        elif w == 1: v = b[i:i + 8]; i += 8
        elif w == 2: l = num(); v = b[i:i + l]; i += l
        elif w == 5: v = b[i:i + 4]; i += 4
        else: raise ValueError("unknown field kind")
        if i > n: raise ValueError("cut short")
        out.append((k >> 3, v))
    return out

def one(m, f, d=None):
    for k, v in m:
        if k == f: return v
    return d

def ask(name, key, tries=3):
    # the key goes to curl on its standard input, so it is not on the command line or in any log.
    # Metra's server answers about one request in ten with an error, sometimes for half a minute, so ask again a few times
    for n in range(tries):
        if n: time.sleep(4)
        r = subprocess.run(["curl", "-s", "-m", "8", "--fail", "-A", "mini-display relay", "-K", "-"], capture_output=True,
                           input=('header = "Authorization: Bearer %s"\nurl = "%s%s"\n' % (key, FEEDS, name)).encode())
        if r.returncode == 0 and r.stdout: return r.stdout
    return None

class Live:
    """at: when Metra made the feed. pos: {(trip, day): (lat, lon, when seen)}. upd: {(trip, day): {stop number: predicted arrival}}. off: cancelled trips."""
    def __init__(self, positions, updates):
        self.pos, self.upd, self.off = {}, {}, set()
        top = fields(positions); self.at = one(fields(one(top, 1, b"")), 3, 0)
        for f, e in top:
            if f != 2: continue
            v = fields(one(fields(e), 4, b"")); t = fields(one(v, 1, b"")); p = fields(one(v, 2, b""))
            trip, day, la, lo = one(t, 1), one(t, 3), one(p, 1), one(p, 2)
            if not (trip and day and la and lo): continue   # equipment standing in a yard has no trip
            la, lo = struct.unpack("<f", la)[0], struct.unpack("<f", lo)[0]
            if 41 < la < 43.5 and -89.5 < lo < -87: self.pos[(trip.decode(), day.decode())] = (la, lo, one(v, 5, self.at))
        for f, e in fields(updates) if updates else []:
            if f != 2: continue
            u = fields(one(fields(e), 3, b"")); t = fields(one(u, 1, b"")); trip, day = one(t, 1), one(t, 3)
            if not (trip and day): continue
            key = (trip.decode(), day.decode())
            if one(t, 4, 0) == 3: self.off.add(key); continue
            for g, sv in u:
                if g != 2: continue
                sv = fields(sv); when = one(fields(one(sv, 2, b"")), 2) or one(fields(one(sv, 3, b"")), 2)
                if when and not one(sv, 5, 0) and one(sv, 1) is not None: self.upd.setdefault(key, {})[one(sv, 1)] = when

def live(key):
    if not key: return None
    try:
        p = ask("positions", key)
        if not p: print("metra: the live feed did not answer"); return None
        return Live(p, ask("tripupdates", key, 2))
    except Exception as x: print("metra: could not read the live feed (%s)" % x); return None

def place(c, at, la, lo):
    """where a train seen at (la, lo) is along its stops: (index of the stop behind it, share of the way to the next, metres off the line)"""
    kx = 111320 * math.cos(math.radians(la)); best = (0, 0.0, 1e9)
    for i in range(len(c) - 1):
        a, b = at.get(c[i][0]), at.get(c[i + 1][0])
        if not a or not b: continue
        ax, ay, bx, by = (a[1] - lo) * kx, (a[0] - la) * 111320, (b[1] - lo) * kx, (b[0] - la) * 111320
        dx, dy = bx - ax, by - ay; L = dx * dx + dy * dy
        f = 0.0 if L == 0 else max(0.0, min(1.0, -(ax * dx + ay * dy) / L)); d = math.hypot(ax + f * dx, ay + f * dy)
        if d < best[2]: best = (i, f, d)
    return best

class Timetable:
    def __init__(self, body, known):
        z = zipfile.ZipFile(io.BytesIO(body)); self.known = set(known)
        def rows(name):
            rd = csv.reader(io.TextIOWrapper(z.open(name), encoding="utf-8-sig")); head = [x.strip() for x in next(rd)]
            for r in rd:
                if r: yield dict(zip(head, [x.strip() for x in r]))
        self.cal, self.exc = list(rows("calendar.txt")), list(rows("calendar_dates.txt"))
        self.at = {r["stop_id"]: (float(r["stop_lat"]), float(r["stop_lon"])) for r in rows("stops.txt") if r.get("stop_lat")}
        calls = {}
        for r in rows("stop_times.txt"): calls.setdefault(r["trip_id"], []).append((int(r["stop_sequence"]), r["stop_id"], secs(r["arrival_time"]), secs(r["departure_time"])))
        self.by = {}   # service -> [(line, number, headed for, toward Chicago?, [(station, arrives, leaves, stop number)], trip)]
        for r in rows("trips.txt"):
            c = sorted(calls.get(r["trip_id"], []))
            if len(c) < 2: continue
            m = re.search(r"_[A-Za-z]*(\d+)_", r["trip_id"])
            self.by.setdefault(r["service_id"], []).append((r["route_id"], m.group(1) if m else r["trip_id"][-6:], r["trip_headsign"].replace("Chicago ", ""),
                                                            "Chicago" in r["trip_headsign"] or r["direction_id"] == "1", [(s, a, d, q) for q, s, a, d in c], r["trip_id"]))

    def running(self, now):
        """every train of yesterday's and today's timetable day, with the second its times count from"""
        today = datetime.datetime.fromtimestamp(now, TZ).date()
        for d in (today - datetime.timedelta(days=1), today):
            ds, wd = d.strftime("%Y%m%d"), DAYS[d.weekday()]
            on = {r["service_id"] for r in self.cal if r["start_date"] <= ds <= r["end_date"] and r[wd] == "1"}
            for r in self.exc:
                if r["date"] == ds: (on.add if r["exception_type"] == "1" else on.discard)(r["service_id"])
            base = datetime.datetime(d.year, d.month, d.day, 12, tzinfo=TZ).timestamp() - 43200
            for s in on:
                for t in self.by.get(s, []): yield base, ds, t

    def follow(self, now, lv=None):
        """every train of the day as it really runs: (line, number, headed for, toward Chicago?, [[station, arrives, leaves]] in real seconds,
        index of the station it last left (-1 before it starts, the last one when it has arrived), the second it left that station (for drawing),
        seconds late, or None when only the timetable is known)"""
        fresh = lv is not None and abs(now - lv.at) < 300
        for base, day, (line, num, dest, inbound, c, trip) in self.running(now):
            key = (trip, day)
            if fresh and key in lv.off: continue
            c = [[s, base + a, base + d, q] for s, a, d, q in c]; n = len(c)
            p = lv.pos.get(key) if fresh else None; u = lv.upd.get(key, {}) if fresh else {}
            i = f = late = None
            if p and lv.at - p[2] < 300:
                i, f, off = place(c, self.at, p[0], p[1])
                if off > 2500: i = f = None
                else:
                    if f > 0.97: i, f = i + 1, 0.0
                    # a train that has finished keeps its number while it stands at the terminal or rolls to the yard: Metra predicts nothing more for it
                    if (not u and now > c[-1][1]) or (i == n - 2 and u.get(c[-1][3], now) < now - 120): i, f = n - 1, 0.0
                    late = max(0, p[2] - c[i][2]) if f < 0.03 else p[2] - (c[i][2] + f * (c[i + 1][1] - c[i][2]))   # late when it was seen
                    if i == n - 1: late = max(0, p[2] - c[i][1])
                    late = max(-600, min(4 * 3600, late))
                    # far behind with no prediction from Metra: most often a train set standing in a yard under a train's number, so do not believe it
                    if late > 600 and not u and i < n - 1: i = f = late = None
                    if late is not None and now - p[2] > 75 and i < n - 1: i = f = None   # seen a while ago (a reading kept from an earlier minute): go by the clock from how late it was
            if late is None and u:
                for s in c:
                    if s[3] in u: late = u[s[3]] - s[1]; break
            if late is None:   # nothing live about this train: the timetable
                i = max([k for k in range(n) if c[k][2] <= now], default=-1)
                if now > c[-1][1]: i = n - 1
                yield line, num, dest, inbound, c, i, c[i][2] if i >= 0 else None, None; continue
            # how late it is at each stop still ahead: Metra's own prediction where it gives one, carried on to the stops after it
            cur = late
            for k in range(n):
                if (i is None or k > i) and c[k][3] in u: cur = u[c[k][3]] - c[k][1]
                c[k][1] += cur; c[k][2] += cur
            if i is None:   # predictions but no position: go by the clock
                i = max([k for k in range(n) if c[k][2] <= now], default=-1)
                if now > c[-1][1]: i = n - 1
                left = c[i][2] if i >= 0 else None
            elif i == n - 1: left = None
            else:
                for k in range(i + 1, n):   # the stops ahead are still ahead, and in order
                    c[k][1] = max(c[k][1], now + 20 if k == i + 1 else c[k - 1][2] + 30); c[k][2] = max(c[k][2], c[k][1])
                if f < 0.03: left = max(c[i][2], now) if late == 0 and c[i][2] > now else now   # standing at a station
                else:
                    # the page eases a train out of one station and into the next; pick the leaving time that puts it where it was seen
                    x = min(0.95, 0.5 - math.sin(math.asin(1 - 2 * f) / 3)); left = (now - x * c[i + 1][1]) / (1 - x)
            yield line, num, dest, inbound, c, i, left, late

    def trains(self, now, lv=None):
        out, seen = [], set()
        for line, num, dest, _, c, i, left, late in self.follow(now, lv):
            if i < 0 or i >= len(c) - 1 or (line, num) in seen or c[i][0] not in self.known: continue   # not started, arrived, or outside the picture
            if late is None and left > now: continue
            if i == 0 and left > now + 120: continue   # still waiting at its first station
            pr = [(c[i][0], (left - now) / 60 if late is not None else min(0.0, (left - now) / 60))] + [(s, (a - now) / 60) for s, a, _, _ in c[i + 1:] if s in self.known]
            if len(pr) < 2: continue
            seen.add((line, num)); flat = []
            for s, m in pr: flat += [s, round(m, 1)]
            out.append([line, num, dest, 0, 0, 0, flat] + ([] if late is None else [round(late / 60)]))
        return out

    def oakpark(self, now, lv=None):
        e, w = [], []
        for line, num, dest, inbound, c, i, left, late in self.follow(now, lv):
            for k, (s, a, d, _) in enumerate(c[:-1] if not inbound else c):
                if s != "OAKPARK" or not now - 30 < d < now + 4 * 3600: continue
                if late is not None and (i > k or (i == k and left is not None and left < now - 30)): continue   # it has already left Oak Park
                (e if inbound else w).append([int(d), 1] if late is None else [int(d), 0, round(late / 60)])
        return {"id": "OAKPARK", "n": "OAK PARK", "l": "M", "e": sorted(e)[:4], "w": sorted(w)[:4]}

def load():
    body = fetch()
    if not body: print("metra: the timetable did not download"); return None
    try: return Timetable(body, json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "metra-stations.json"))))
    except Exception as x: print("metra: could not read the timetable (%s)" % x); return None

if __name__ == "__main__":
    import sys
    t = load(); now = int(sys.argv[1]) if len(sys.argv) > 1 else int(time.time()); lv = live(os.environ.get("METRA_KEY", "")); tr = t.trains(now, lv)
    print(len(tr), "trains,", sum(1 for x in tr if len(x) > 7), "of them live,", len(json.dumps(tr, separators=(",", ":"))), "bytes"); print(tr[:2]); o = t.oakpark(now, lv)
    for k in "ew": print(k, [datetime.datetime.fromtimestamp(x[0], TZ).strftime("%H:%M") + ("" if x[1] else " live, %d late" % x[2]) for x in o[k]])
