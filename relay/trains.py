#!/usr/bin/env python3
"""Where every L train is and when it reaches its next stops, boiled down for the live map (l/index.html) and the Oak Park slide.

  trains.py once OUT.json            reads the trains one time
  trains.py loop DIR SECONDS         reads them every minute for SECONDS, writes DIR/NN.json (NN = the minute of the hour) and DIR/now.json,
                                     and after each one runs `git add/commit/push` inside DIR (the workflow prepares DIR as a checkout of the branch "trains")

  {"at": seconds since 1970 when read,
   "tr": [[line, run, destination, lat, lon, 0 moving / 1 delayed, [station, minutes, station, minutes, ...]], ...]   line: R B G T(brown) P V(pink) O Y
   "op": [{"id", "n": name, "l": "G"/"B", "e": [[arrives at (seconds since 1970), 0 live / 1 timetable], ...] toward the city, "w": [...] toward Harlem/Lake or Forest Park}],
   "mt": Metra trains, shaped like "tr" but with no position: the list starts with the station the train last left. A train Metra's live feed knows
         about has an eighth value, its minutes late; the others run on the timetable (see metra.py),
   "ml": when Metra's live feed was made (only there when it was read: it needs the key in METRA_KEY),
   "rd": expressway traffic, one letter per piece of road in roads.json (see roads.py), read every three minutes,
   "dr": the drive on the Eisenhower between Harlem and downtown, each way: [minutes, mph]}
The last entry of "op" is Metra's Oak Park station ("l": "M"); its live times carry a third value, minutes late.

The source is the feed behind the CTA's own train map. It does not let a web page on another site read it, which is why this copy exists.
Trains that have not left Harlem/Lake or Forest Park yet are not in it, so those come from the timetable (oakpark-sched.json, made from the CTA's
schedule download; when it runs out the timetable trains simply stop showing). Uses only Python's standard library and curl."""
import datetime, json, os, re, subprocess, sys, time
from zoneinfo import ZoneInfo
import metra, roads

URL = "https://www.transitchicago.com/traintracker/PredictionMap/tmTrains.aspx?line=R,P,Y,B,V,G,T,O&MaxPredictions=40"
OP = [("40020", "HARLEM/LAKE", "G"), ("41350", "OAK PARK", "G"), ("40610", "RIDGELAND", "G"), ("41260", "AUSTIN", "G"),
      ("40390", "FOREST PARK", "B"), ("40980", "HARLEM", "B"), ("40180", "OAK PARK", "B"), ("40010", "AUSTIN", "B")]
WEST = {"G": "Harlem/Lake", "B": "Forest Park"}   # a train bound there is heading away from the city
HERE = os.path.dirname(os.path.abspath(__file__))
KEPT = []   # the last good reading of Metra's live feed, for the minutes when its server does not answer
ROAD = {"r": None, "tried": 0, "dr": None, "drat": 0, "saved": None}   # expressway traffic, kept between minutes

def traffic(doc, d=None):
    """adds the expressways to this minute's file; the shapes go to roads.json in folder d whenever they change"""
    now = time.time(); r = ROAD["r"]
    try:
        if r is None or now - r.at > 1500:   # nothing yet, or the small request has failed for a while: read everything again, at most every ten minutes
            if now - ROAD["tried"] > 600: ROAD["tried"] = now; r = ROAD["r"] = roads.Roads()
        elif now - r.at > 170: r.refresh()
        if now - ROAD["drat"] > 170: ROAD["drat"] = now; ROAD["dr"] = roads.drive() or ROAD["dr"]
    except Exception as x: print("roads: skipped (%s)" % x)
    r = ROAD["r"]
    if r and now - r.at < 900:
        doc["rd"] = r.feed()
        if d and ROAD["saved"] != r.v: json.dump(r.shapes(), open(os.path.join(d, "roads.json"), "w"), separators=(",", ":")); ROAD["saved"] = r.v
    if ROAD["dr"] and now - ROAD["dr"]["at"] < 1500: doc["dr"] = ROAD["dr"]

def get(url):
    r = subprocess.run(["curl", "-s", "-m", "20", "--fail", "-A", "mini-display relay", url], capture_output=True)
    return r.stdout if r.returncode == 0 and r.stdout else None

def minutes(s):
    s = re.sub(r"<.*?>", "", s or "").strip().lower()
    if s.startswith("due"): return 0.5
    m = re.match(r"(\d+)\s*min", s)
    return float(m.group(1)) if m else None

def trains(body):
    out = []
    for grp in json.loads(body)["dataObject"]:
        for m in grp.get("Markers") or []:
            pos, late, pr = m.get("Position") or {}, 0, []
            for p in m.get("Predictions") or []:
                mins = minutes(p[2])
                if mins is None: late = 1; continue
                if pr and mins < pr[-1]: continue
                pr += [str(int(p[0])), mins]
            dest = re.sub(r"<.*?>|&nbsp;", "", m.get("DestName") or "").strip()
            if pos.get("Lat") and pr: out.append([grp["Line"], str(m.get("RunNumber") or ""), dest, round(pos["Lat"], 5), round(pos["Lng"], 5), late, pr])
    return out

def timetable(now, sched):
    """{station: [[arrives, leaves the terminal]]} for yesterday's and today's service days, in seconds since 1970"""
    tz, out = ZoneInfo("America/Chicago"), {}
    today = datetime.datetime.fromtimestamp(now, tz).date()
    for d in (today - datetime.timedelta(days=1), today):
        i = sched.get("days", {}).get(d.strftime("%Y%m%d"))
        if i is None: continue
        noon = datetime.datetime(d.year, d.month, d.day, 12, tzinfo=tz).timestamp()   # timetable seconds count from noon minus twelve hours
        for st, v in sched["sig"][i].items(): out.setdefault(st, []).extend([noon - 43200 + a, noon - 43200 + b] for a, b in v)
    return out

def oakpark(tr, now, sched):
    tt, out = timetable(now, sched), []
    for sid, name, line in OP:
        e, w = [], []
        for t in tr:
            if t[0] != line: continue
            pr = t[6]
            for k in range(0, len(pr), 2):
                if pr[k] == sid: (w if t[2].startswith(WEST[line]) else e).append([int(now + pr[k + 1] * 60), 0])
        # timetable trains that should still be at the terminal (a late one is kept for three minutes), unless a live train is already due about then
        for at, leaves in tt.get(sid, []):
            if leaves > now - 180 and at > now and at < now + 5400 and not any(abs(at - x[0]) < 150 for x in e if not x[1]): e.append([int(at), 1])
        out.append({"id": sid, "n": name, "l": line, "e": sorted(e)[:4], "w": sorted(w)[:4]})
    return out

def read(sched, mt=None):
    lv = None
    if mt:   # Metra first: its server sometimes needs asking a few times, and the L's minutes count from the moment the CTA is read
        lv = metra.live(os.environ.get("METRA_KEY", "").strip())
        if lv: KEPT[:] = [lv]
        elif KEPT and time.time() - KEPT[0].at < 240: lv = KEPT[0]; print("metra: using the reading from %d s ago" % (time.time() - lv.at))
    body = get(URL)
    if not body: return None
    try: tr = trains(body)
    except Exception as x: print("trains: could not read the answer (%s)" % x); return None
    now = int(time.time())
    doc = {"at": now, "tr": tr, "op": oakpark(tr, now, sched)}
    if mt:
        try:
            doc["mt"] = mt.trains(now, lv); doc["op"].append(mt.oakpark(now, lv))
            if lv and abs(now - lv.at) < 300: doc["ml"] = lv.at
        except Exception as x:
            print("metra: live feed skipped (%s)" % x)
            try: doc["mt"] = mt.trains(now); doc["op"] = doc["op"][:len(OP)] + [mt.oakpark(now)]
            except Exception as y: print("metra: skipped (%s)" % y)
    return doc

def main():
    try: sched = json.load(open(os.path.join(HERE, "oakpark-sched.json")))
    except Exception: sched = {}
    mt = metra.load()   # Metra's timetable, downloaded afresh by every run
    if sys.argv[1] == "once":
        doc = read(sched, mt)
        if not doc: sys.exit("no answer")
        traffic(doc, os.path.dirname(os.path.abspath(sys.argv[2])))
        json.dump(doc, open(sys.argv[2], "w"), separators=(",", ":")); print(len(doc["tr"]), "trains"); return
    d, end = sys.argv[2], time.time() + int(sys.argv[3])
    git = lambda *a: subprocess.run(("git", "-C", d) + a, capture_output=True, text=True)
    while time.time() < end:
        try:
            doc = read(sched, mt)
            if doc:
                traffic(doc, d)
                s = json.dumps(doc, separators=(",", ":"))
                for f in ("%02d.json" % (doc["at"] // 60 % 60), "now.json"): open(os.path.join(d, f), "w").write(s)
                git("add", "-A"); git("commit", "-q", "--amend", "-m", "Latest trains")
                r = git("push", "-q", "-f", "origin", "HEAD:trains")
                print(time.strftime("%H:%M:%S"), len(doc["tr"]), "trains,", len(doc.get("mt", [])), "Metra" + (" live" if "ml" in doc else "") + (", roads" if "rd" in doc else ""), "pushed" if r.returncode == 0 else "push failed: " + r.stderr.strip()[:200], flush=True)
            else: print(time.strftime("%H:%M:%S"), "no answer", flush=True)
        except Exception as x: print(time.strftime("%H:%M:%S"), "skipped a minute (%s)" % x, flush=True)
        time.sleep(max(5, 60 - time.time() % 60 + 2))   # just after the top of each minute

if __name__ == "__main__": main()
