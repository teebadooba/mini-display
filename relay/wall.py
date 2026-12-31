#!/usr/bin/env python3
"""Nightly job for the data wall. Adds yesterday's column (Chicago time).

  python3 log.py                    yesterday, repairs of the last 10 days, and any days missed since the newest one logged
  python3 log.py --date 2026-12-31  one chosen day
  python3 log.py --dir DIR          where the year files live (default: ./data)

Weather comes from the Iowa Environmental Mesonet, all five teams from ESPN's scoreboard.

Safe to run twice. A failed source leaves its cells empty and listed under
"missing"; a later run fills them. It never replaces a known value with nothing.
A year file that cannot be read is left untouched and reported (exit code 1).
Standard library only.
"""
import argparse, contextlib, csv, datetime as dt, fcntl, gzip, io, json, math, os, sys, tempfile, time, urllib.error, urllib.request
from zoneinfo import ZoneInfo

LAT, LON, ZONE = 41.885, -87.785, ZoneInfo("America/Chicago")
TEAMS = ("bears", "blackhawks", "bulls", "cubs", "whitesox")
ESPN = {"bears": ("football/nfl", "3"), "blackhawks": ("hockey/nhl", "4"), "bulls": ("basketball/nba", "4"),
        "cubs": ("baseball/mlb", "16"), "whitesox": ("baseball/mlb", "4")}  # league, and ESPN's number for the team
PERIODS = {"football/nfl": 4, "hockey/nhl": 3, "basketball/nba": 4, "baseball/mlb": 9}
BACKLOG = 45  # the most days one run will go back to catch up after a long silence
WEATHER = ("tmax", "tmin", "precip", "snow")
SETTLED = 5  # Chicago hour by which the airport's daily summary for the day before is taken as final
SANE = {"tmax": (-40, 115), "tmin": (-40, 115), "precip": (0, 15), "snow": (0, 40)}


def daylight(d):
    """Hours from sunrise to sunset (upper limb, standard refraction)."""
    t = (d.toordinal() + 1721424.5 + 0.75 - 2451545.0) / 36525  # near local noon
    r = math.radians
    mean = 280.46646 + 36000.76983 * t
    anom = r(357.52911 + 35999.05029 * t)
    centre = (1.914602 - 0.004817 * t) * math.sin(anom) + 0.019993 * math.sin(2 * anom)
    lon = r(mean + centre - 0.00569 - 0.00478 * math.sin(r(125.04 - 1934.136 * t)))
    tilt = r(23.439291 - 0.0130042 * t + 0.00256 * math.cos(r(125.04 - 1934.136 * t)))
    dec = math.asin(math.sin(tilt) * math.sin(lon))
    c = math.cos(r(90.833)) / (math.cos(r(LAT)) * math.cos(dec)) - math.tan(r(LAT)) * math.tan(dec)
    return round(2 * math.degrees(math.acos(c)) / 15, 3)


def moon(d, hour=26.0):
    """Phase from 0 to 1 (0 new, 0.25 first quarter, 0.5 full) at 02:00 UTC next day, evening in Chicago."""
    t = (d.toordinal() + 1721424.5 + hour / 24 - 2451545.0) / 36525
    s = lambda x: math.sin(math.radians(x))
    D = 297.8501921 + 445267.1114034 * t
    M = 357.5291092 + 35999.0502909 * t
    A = 134.9633964 + 477198.8675055 * t
    e = D + 6.289 * s(A) - 2.100 * s(M) + 1.274 * s(2 * D - A) + 0.658 * s(2 * D) + 0.214 * s(2 * A) + 0.110 * s(D)
    return round((e % 360) / 360, 3) % 1


def get(url, tries=3, wait=4):
    req = urllib.request.Request(url, headers={"User-Agent": "mini-display-wall"})
    for left in range(tries - 1, -1, -1):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                body = r.read()
            return (gzip.decompress(body) if body[:2] == b"\x1f\x8b" else body).decode("utf-8")
        except urllib.error.HTTPError as err:
            if not left or err.code < 500 and err.code != 429:  # asking again will not change a refusal
                raise
        except OSError:
            if not left:
                raise
        time.sleep(wait)


def weather(d, get=get):
    """O'Hare daily summary from the Iowa Environmental Mesonet: deg F and inches."""
    ymd = "&year{0}=%d&month{0}=%d&day{0}=%d" % (d.year, d.month, d.day)
    text = get("https://mesonet.agron.iastate.edu/cgi-bin/request/daily.py?network=IL_ASOS&stations=ORD"
               + ymd.format(1) + ymd.format(2)
               + "&var=max_temp_f,min_temp_f,precip_in,snow_in&format=csv&na=blank")
    out = dict.fromkeys(WEATHER)
    for row in csv.DictReader(io.StringIO(text)):
        if row.get("day") != d.isoformat():
            continue
        for key, col in zip(WEATHER, ("max_temp_f", "min_temp_f", "precip_in", "snow_in")):
            raw = (row.get(col) or "").strip()
            try:
                v = 0.0 if raw == "T" and key in ("precip", "snow") else float(raw)
            except ValueError:
                continue
            # -99, 999 and the like are "unknown" codes, not weather
            if math.isfinite(v) and SANE[key][0] <= v <= SANE[key][1]:
                out[key] = round(v) if key[0] == "t" else (0 if v < 0.005 else round(v, 2))
    if out["tmax"] is not None and out["tmin"] is not None and out["tmin"] > out["tmax"]:
        raise ValueError("low above high")
    return out


def listing(data, key):
    """The list of games. A reply without one is a fault, not a day off."""
    if not isinstance(data, dict) or not isinstance(data.get(key), list):
        raise ValueError(f'reply has no "{key}" list')
    return data[key]


def score(us, them, *notes):
    mark = "W" if us > them else "L" if us < them else "T"
    return " ".join([f"{mark} {us}-{them}", *[n for n in notes if n]])


class Pending(Exception):
    """A game is on the schedule for that day but is not final yet."""


def scoreboard(d, league, get=get):
    """Every game ESPN lists for one day. An empty day counts only if the league's own calendar agrees."""
    data = json.loads(get("https://site.api.espn.com/apis/site/v2/sports/%s/scoreboard?dates=%s" % (league, d.strftime("%Y%m%d"))))
    games, about = listing(data, "events"), (listing(data, "leagues") or [{}])[0]
    if about.get("slug") != league.split("/")[1]:
        raise ValueError("reply is for another league")
    games = [(dt.datetime.fromisoformat(g["date"].replace("Z", "+00:00")).astimezone(ZONE), g) for g in games]
    if games and all(abs((when.date() - d).days) > 1 for when, _ in games):
        raise ValueError("reply is for another day")
    days = [str(c)[:10] for c in about.get("calendar") or []]
    if not games and days and about.get("calendarType") == "day":
        # The calendar lists either the days with games, or (baseball) the days without any inside the season.
        inside = about.get("calendarStartDate", "9")[:10] <= d.isoformat() < about.get("calendarEndDate", "0")[:10]
        if (d.isoformat() in days) if about.get("calendarIsWhitelist") else (inside and d.isoformat() not in days):
            raise ValueError("no games in the reply, but the league's calendar has some that day")
    return [g for when, g in sorted(games, key=lambda x: (x[0], str(x[1].get("id")))) if when.date() == d]


def espn(d, team, get=get):
    league, me = ESPN[team]
    out = []
    for ev in scoreboard(d, league, get):
        comp = ev["competitions"][0]
        sides = comp["competitors"]
        if me not in [s["team"]["id"] for s in sides]:
            continue
        kind = ev["season"]["type"]  # 1 preseason, 2 regular season, 3 playoffs, 5 basketball's play-in
        if kind == 1:
            continue
        if kind not in (2, 3, 5):
            raise ValueError(f"unknown season type {kind}")
        st = comp["status"]
        if st["type"]["name"] in ("STATUS_POSTPONED", "STATUS_CANCELED"):
            continue
        if not st["type"]["completed"]:  # not started, being played, or suspended
            raise Pending(f"{team}: {st['type']['name']}")
        us, them = sorted(sides, key=lambda s: s["team"]["id"] != me)
        a, b, note = int(us["score"]), int(them["score"]), ""
        if us.get("winner", a > b) != (a > b) or them.get("winner", b > a) != (b > a):
            raise ValueError("score and winner disagree")
        if league == "baseball/mlb":
            if us["homeAway"] == "home" and a > b:
                # A home side bats in the ninth or later only if it is not ahead, so scoring there and winning ends the game.
                last = max(us["linescores"], key=lambda i: i["period"])
                note = "walk-off" if last["period"] >= PERIODS[league] and last["value"] > 0 else ""
        elif st["period"] > PERIODS[league]:
            shootout = league == "hockey/nhl" and kind != 3 and st["period"] == 5
            note = "SO" if shootout else "OT"
        out.append(score(a, b, note, "" if kind == 2 else "playoff"))
    return "; ".join(out) or None


def collect(d, get=get, only=None):
    """Returns one day's column. `only` limits the lookups to cells still missing."""
    day = {**dict.fromkeys(WEATHER), "daylight": daylight(d), "moon": moon(d), "teams": {}, "missing": []}
    want = set(only or ("weather",) + TEAMS)
    seen = {}  # both baseball teams are in the same reply

    def once(url):
        if url not in seen:
            seen[url] = get(url)
        return seen[url]
    jobs = {"weather": lambda: weather(d, get)}
    jobs.update({t: (lambda t=t: espn(d, t, once)) for t in ESPN})
    for name in ("weather",) + TEAMS:
        if name not in want:
            continue
        try:
            got = jobs[name]()
        except Exception as err:  # one broken feed must not stop the others
            print(f"{d} {name}: {type(err).__name__}: {err}", file=sys.stderr)
            day["missing"].append(name)
            continue
        if name == "weather":
            day.update(got)
            if any(got[k] is None for k in WEATHER):
                day["missing"].append("weather")
        elif got:
            day["teams"][name] = got
    return day


def merge(old, new, asked):
    """New facts win; nothing known is lost; a cell leaves "missing" only when its source answered."""
    out = {**old, "daylight": new["daylight"], "moon": new["moon"], "teams": {**old.get("teams", {}), **new["teams"]}}
    for k in WEATHER:
        out[k] = new[k] if new[k] is not None else old.get(k)
    left = [m for m in old.get("missing", []) if m not in asked] + new["missing"]
    if "weather" in left and "provisional" not in old and all(out[k] is not None for k in WEATHER):
        left.remove("weather")
    left = [m for m in left if m not in out["teams"]]
    out["missing"] = [m for m in ("weather",) + TEAMS if m in left]
    if "weather" in asked and "weather" not in new["missing"]:
        out.pop("provisional", None)
    return out


def load(path, year):
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    return {"year": year, "place": "Oak Park, Illinois (weather measured at O'Hare airport)", "units": {"temperature": "F", "precip": "in", "snow": "in", "daylight": "h"}, "days": {}}


def save(path, data):
    data["days"] = dict(sorted(data["days"].items()))
    head = json.dumps({k: v for k, v in data.items() if k != "days"}, indent=1)[:-2]
    rows = ",\n".join(f"  {json.dumps(k)}: {json.dumps(v)}" for k, v in data["days"].items())
    body = f'{head},\n "days": {{\n{rows}\n }}\n}}\n'
    json.loads(body)
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(os.path.abspath(path)), suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(body)
            f.flush()
            os.fsync(f.fileno())
        os.chmod(tmp, 0o644)
        os.replace(tmp, path)
    except BaseException:
        with contextlib.suppress(OSError):
            os.unlink(tmp)
        raise


@contextlib.contextmanager
def only_one(folder):
    """Two runs at once would each write back their own copy and lose the other's day, so the second waits."""
    os.makedirs(folder, exist_ok=True)
    with open(os.path.join(folder, ".lock"), "w") as f:
        fcntl.flock(f, fcntl.LOCK_EX)
        yield


def run(dates, folder, get=get, now=None):
    """Returns the number of year files that could not be read or written."""
    now = now or dt.datetime.now(ZONE)
    broken = set()
    with only_one(folder):
        for d in dates:
            path = os.path.join(folder, f"{d.year}.json")
            if path in broken:
                continue
            try:
                data = load(path, d.year)
                old = data["days"].get(d.isoformat())
            except (OSError, ValueError, KeyError, TypeError, AttributeError) as err:
                print(f"{path} cannot be read, left untouched: {err}", file=sys.stderr)
                broken.add(path)
                continue
            ask = list(dict.fromkeys(old.get("missing", []) + (["weather"] if "provisional" in old else []))) if old else None
            if old and not ask:
                continue
            new = collect(d, get, ask)
            if old:
                new = merge(old, new, ask)
            # Before the summary settles, a full-looking row can still be a partial day. Keep it, but ask again.
            settles = dt.datetime.combine(d + dt.timedelta(days=1), dt.time(SETTLED), ZONE)
            if now < settles and (not ask or "weather" in ask) and new["tmax"] is not None:
                new["provisional"] = "weather was read before the daily summary settled"
            if new == old:
                continue
            data["days"][d.isoformat()] = new
            try:
                save(path, data)
            except OSError as err:
                print(f"{path} cannot be written: {err}", file=sys.stderr)
                broken.add(path)
                continue
            print(d, "saved", "missing: " + ", ".join(new["missing"]) if new["missing"] else "complete")
    return len(broken)


def newest(folder, today):
    """The last day logged, looking in this year's file and last year's."""
    for year in (today.year, today.year - 1):
        with contextlib.suppress(OSError, ValueError, KeyError, TypeError, AttributeError):
            return dt.date.fromisoformat(max(load(os.path.join(folder, f"{year}.json"), year)["days"]))
    return None


def main(argv=None, get=get, now=None):
    p = argparse.ArgumentParser(description="Add yesterday's column to the data wall.")
    p.add_argument("--date", type=dt.date.fromisoformat)
    p.add_argument("--dir", "--data-dir", dest="data_dir", default=os.path.join(os.path.dirname(os.path.abspath(__file__)), "data"))
    a = p.parse_args(argv)
    now = (now or dt.datetime.now(ZONE)).astimezone(ZONE)
    yesterday = now.date() - dt.timedelta(days=1)
    if a.date and a.date > yesterday:
        p.error("that day is not over yet in Chicago")
    back, last = 10, newest(a.data_dir, yesterday)
    if last:  # after a long silence, go back to the first day that was missed
        back = min(max(back, (yesterday - last).days - 1), BACKLOG)
    dates = [a.date] if a.date else [yesterday - dt.timedelta(days=n) for n in range(back, -1, -1)]
    return 1 if run(dates, a.data_dir, get, now) else 0


if __name__ == "__main__":
    sys.exit(main())
