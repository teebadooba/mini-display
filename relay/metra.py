#!/usr/bin/env python3
"""Metra trains for the live map, worked out from Metra's timetable (its schedule download, no key needed).

  Timetable(zip bytes, stations the map knows)
    .trains(now)  -> [[line, train number, headed for, 0, 0, 0, [station it last left, minutes (zero or less), next station, minutes, ...]], ...]
    .oakpark(now) -> {"id": "OAKPARK", "n": "OAK PARK", "l": "M", "e": [[leaves at, 1], ...] toward Chicago, "w": [...] away from it}

Only trains that are between two stations the map knows are given, so a train appears as it comes into the picture.
These are timetable times: a late train still shows on time. Live positions need Metra's key and are not read here."""
import csv, datetime, io, json, os, re, subprocess, zipfile
from zoneinfo import ZoneInfo

URL = "https://schedules.metrarail.com/gtfs/schedule.zip"
TZ = ZoneInfo("America/Chicago")
DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]

def fetch():
    r = subprocess.run(["curl", "-s", "-L", "-m", "60", "--fail", "-A", "mini-display relay", URL], capture_output=True)
    return r.stdout if r.returncode == 0 and r.stdout[:2] == b"PK" else None

def secs(t):
    h, m, s = t.split(":"); return int(h) * 3600 + int(m) * 60 + int(s)

class Timetable:
    def __init__(self, body, known):
        z = zipfile.ZipFile(io.BytesIO(body)); self.known = set(known)
        def rows(name):
            rd = csv.reader(io.TextIOWrapper(z.open(name), encoding="utf-8-sig")); head = [x.strip() for x in next(rd)]
            for r in rd:
                if r: yield dict(zip(head, [x.strip() for x in r]))
        self.cal, self.exc = list(rows("calendar.txt")), list(rows("calendar_dates.txt"))
        calls = {}
        for r in rows("stop_times.txt"): calls.setdefault(r["trip_id"], []).append((int(r["stop_sequence"]), r["stop_id"], secs(r["arrival_time"]), secs(r["departure_time"])))
        self.by = {}   # service -> [(line, number, headed for, toward Chicago?, [(station, arrives, leaves)])]
        for r in rows("trips.txt"):
            c = sorted(calls.get(r["trip_id"], []))
            if len(c) < 2: continue
            m = re.search(r"_[A-Za-z]*(\d+)_", r["trip_id"])
            self.by.setdefault(r["service_id"], []).append((r["route_id"], m.group(1) if m else r["trip_id"][-6:], r["trip_headsign"].replace("Chicago ", ""),
                                                            "Chicago" in r["trip_headsign"] or r["direction_id"] == "1", [(s, a, d) for _, s, a, d in c]))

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
                for t in self.by.get(s, []): yield base, t

    def trains(self, now):
        out, seen = [], set()
        for base, (line, num, dest, _, c) in self.running(now):
            if not (base + c[0][2] <= now <= base + c[-1][1]) or (line, num) in seen: continue
            i = max(k for k in range(len(c)) if base + c[k][2] <= now)
            if i >= len(c) - 1: continue   # standing at its last stop
            pr = [(c[i][0], min(0.0, (base + c[i][2] - now) / 60))] + [(s, (base + a - now) / 60) for s, a, _ in c[i + 1:]]
            pr = [(s, m) for s, m in pr if s in self.known]
            if len(pr) < 2 or pr[0][1] > 0: continue   # not in the picture yet, or already out of it
            seen.add((line, num)); flat = []
            for s, m in pr: flat += [s, round(m, 1)]
            out.append([line, num, dest, 0, 0, 0, flat])
        return out

    def oakpark(self, now):
        e, w = [], []
        for base, (line, num, dest, inbound, c) in self.running(now):
            for s, a, d in c[:-1] if not inbound else c:
                if s == "OAKPARK" and now - 30 < base + d < now + 4 * 3600: (e if inbound else w).append([int(base + d), 1])
        return {"id": "OAKPARK", "n": "OAK PARK", "l": "M", "e": sorted(e)[:4], "w": sorted(w)[:4]}

def load():
    body = fetch()
    if not body: print("metra: the timetable did not download"); return None
    try: return Timetable(body, json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "metra-stations.json"))))
    except Exception as x: print("metra: could not read the timetable (%s)" % x); return None

if __name__ == "__main__":
    import sys, time
    t = load(); now = int(sys.argv[1]) if len(sys.argv) > 1 else int(time.time()); tr = t.trains(now)
    print(len(tr), "trains", len(json.dumps(tr, separators=(",", ":"))), "bytes"); print(tr[:2]); o = t.oakpark(now)
    for k in "ew": print(k, [datetime.datetime.fromtimestamp(a, TZ).strftime("%H:%M") for a, _ in o[k]])
