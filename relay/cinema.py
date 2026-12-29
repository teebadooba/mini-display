"""Showtimes at one Classic Cinemas theatre (the Lake Theatre in Oak Park), read from the theatre's own program page.
Called from extra.py. The readers take the raw page, so they can be tried on saved copies."""
import calendar, html, re, time

MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()

def program(page, clean):
    """One day's page as [{t title, r rating, m minutes long, s [[y, mo, d, minute of the day, kind], ...]}]. kind: X for the premium XQ screen, S for an ordinary one, O for anything else."""
    out = []
    parts = re.split(r'class="movieDetailsCard__title[^"]*"', page)[1:]
    for p in parts:
        t = re.match(r"[^>]*>(.*?)</a>", p, re.S)
        if not t: continue
        title = clean(re.sub(r"<[^>]+>", "", t.group(1)), 33)
        if not title: continue
        info = [html.unescape(re.sub(r"<[^>]+>", "", x)).strip() for x in re.findall(r'<div class="px-0 px-md-2 text-capitalize">(.*?)</div>', p[:4000], re.S)]
        mins, rated = 0, ""
        for x in info:
            m = re.fullmatch(r"(?:(\d+)h)?\s*(?:(\d+)m)?", x)
            if m and (m.group(1) or m.group(2)): mins = int(m.group(1) or 0) * 60 + int(m.group(2) or 0)
            elif re.fullmatch(r"G|PG|PG-13|R|NC-17|NR|TV-[A-Z0-9]+", x.upper()): rated = x.upper()
        shows = []
        for g in re.split(r'class="gr-showtimes__wrapper', p)[1:]:
            k = re.search(r'class="gr-showtimes__template-icon[^"]*"', g); alt = re.search(r'alt="([^"]*)"[^>]*class="gr-showtimes__template-icon', g)
            name = (alt.group(1) if alt else "").upper(); kind = "X" if name.startswith("XQ") else "S" if "STANDARD" in name or not k else "O"
            for mo, d, y, hh, mm in re.findall(r"sendGA\('[^']*', '[A-Z][a-z]{2} ([A-Z][a-z]{2}) (\d{1,2}) (\d{4}) (\d\d):(\d\d):", g):   # the page writes the theatre's own clock time here
                if mo in MONTHS: shows.append([int(y), MONTHS.index(mo) + 1, int(d), int(hh) * 60 + int(mm), kind])
        if shows: out.append({"t": title, "r": rated[:5], "m": min(mins, 999), "s": shows})
    return out

def lake(get, url, clean, now, tz=-6):
    """Today's and tomorrow's films, most showings first. Times are minutes after today's local midnight (`day`), so tomorrow's run past 1440.
    tz: the theatre's hours from UTC in winter; summer time is worked out for the United States."""
    y = time.gmtime(now).tm_year
    def sunday(mo, n):   # the n-th Sunday of a month, as seconds since 1970 at 08:00 UTC (2 in the morning, Central)
        first = calendar.timegm((y, mo, 1, 8, 0, 0)); wd = time.gmtime(first).tm_wday   # Monday is 0
        return first + ((6 - wd) % 7 + 7 * (n - 1)) * 86400
    off = (tz + 1 if sunday(3, 2) <= now < sunday(11, 1) else tz) * 3600
    day = (now + off) // 86400 * 86400 - off   # today's local midnight
    films = {}
    for i in range(2):
        d = time.gmtime(day + off + i * 86400)
        try: page = get(url.replace("{date}", "%04d-%02d-%02d" % (d.tm_year, d.tm_mon, d.tm_mday))).decode("utf-8", "replace")
        except Exception as e:
            if i == 0: raise
            print("cinema: tomorrow's page failed (%s)" % e); break
        for f in program(page, clean):
            o = films.setdefault(f["t"], {"t": f["t"], "r": f["r"], "m": f["m"], "s": []})
            for yy, mo, dd, minute, kind in f["s"]:
                at = (calendar.timegm((yy, mo, dd, 0, 0, 0)) - (day + off)) // 60 + minute
                if -60 <= at < 2 * 1440 + 300 and [at, kind] not in o["s"]: o["s"].append([at, kind])
    out = [f for f in films.values() if f["s"]]
    for f in out: f["s"] = sorted(f["s"])[:20]
    out.sort(key=lambda f: (-sum(1 for s in f["s"] if s[0] < 1440), f["t"]))
    if not out: raise ValueError("no films")
    return {"day": day, "f": out[:12]}
