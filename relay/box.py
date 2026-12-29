"""Box scores for the Chicago teams, for the mini display: ESPN's public game pages, boiled down to what one small screen can show.
Called from extra.py. Every reader takes the raw body of one file, so they can be tried on saved copies.

One entry a team that is playing now or has played in the last four days (a week for football):
  {"id": the game, "tm": which team (0 Bears, 1 Blackhawks, 2 Bulls, 3 Cubs, 4 White Sox), "lg": "NHL", "st": 1 on now or 2 final,
   "det": "FINAL" or where the game stands, "at": when it began, "chi": "a" or "h" (which side the Chicago team is),
   "a": away and "h": home, each {"n": "PHI", "s": score, "c": colour, "r": record, "ls": [score by period, quarter or inning]},
   "x": baseball only, [[runs, hits, errors] away, the same home],
   "sec": up to four tables of the Chicago team's players, each {"t": "PASSING", "hd": [column heads], "r": [[name, value, ...], ...]},
   "n": up to four short lines: the goals, the touchdowns, the home runs}
"""
import calendar, json, re, time

TEAMS = [("NFL", "football/nfl", "chi"), ("NHL", "hockey/nhl", "chi"), ("NBA", "basketball/nba", "chi"), ("MLB", "baseball/mlb", "chc"), ("MLB", "baseball/mlb", "chw")]
BASE = "https://site.api.espn.com/apis/site/v2/sports/"

def stamp(s):
    m = re.match(r"(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)", s or "")
    return calendar.timegm(tuple(int(x) for x in m.groups()) + (0,)) if m else 0

def pick(body, now, days=4):
    """From a team's schedule: the game on now, or else the last one finished in the last few days. Returns (id, state 1 or 2, start) or None."""
    best = None
    for e in json.loads(body).get("events", []):
        try: st = e["competitions"][0]["status"]["type"]; at = stamp(e["date"])
        except Exception: continue
        if st.get("state") == "in": return (str(e["id"]), 1, at)
        if st.get("completed") and st.get("state") == "post" and now - days * 86400 < at <= now and (not best or at > best[2]): best = (str(e["id"]), 2, at)
    return best

def last(name):
    """'T. Bertuzzi' or 'Pete Crow-Armstrong' to the family name."""
    w = re.sub(r"\s+(Jr\.?|Sr\.?|II|III|IV)$", "", (name or "").strip()).split()
    return " ".join(w[1:]) if len(w) > 1 else (w[0] if w else "")

def table(group, heads, rows, key=None, want=None):
    """One table from a group of a team's players. heads: the columns to keep, by ESPN's label. key: sorts the rows; want: keeps a row."""
    lab = group.get("labels") or []; ix = [lab.index(h) if h in lab else -1 for h in heads]; out = []
    for a in group.get("athletes", []):
        s = a.get("stats") or []
        if not s: continue
        v = {h: (s[i] if 0 <= i < len(s) else "") for h, i in zip(heads, ix)}; full = {l: (s[i] if i < len(s) else "") for i, l in enumerate(lab)}
        if want and not want(full): continue
        out.append((key(full) if key else 0, [last((a.get("athlete") or {}).get("shortName") or (a.get("athlete") or {}).get("displayName"))] + [str(v[h]) for h in heads]))
    if key: out.sort(key=lambda r: r[0])
    return [r[1] for r in out[:rows]]

def n(v):
    try: return float(str(v).split("-")[0].split("/")[0])
    except ValueError: return 0.0

def game(body, lg, team, clean, pid=""):
    """One game's summary to the entry described above. team: ESPN's short name of the Chicago team's page, such as 'chc'."""
    d = json.loads(body); comp = d["header"]["competitions"][0]; side = {}; ids = {}
    for c in comp["competitors"]:
        t = c["team"]; ids[str(t.get("id"))] = t.get("abbreviation", "")
        rec = (c.get("record") or [{}])[0].get("summary") or ""
        side[c["homeAway"][0]] = {"n": clean(t.get("abbreviation") or "", 3), "s": int(n(c.get("score") or 0)), "c": (t.get("color") or "888888").lower()[:6], "r": clean(rec, 9),
                                  "ls": [int(n(l.get("displayValue") or 0)) for l in c.get("linescores", [])][:12], "_id": str(t.get("id")), "_h": c.get("hits"), "_e": c.get("errors")}
    want = "CHC" if team == "chc" else "CHW" if team == "chw" else "CHI"
    chi = next((k for k in "ha" if side[k]["n"] == want), None)
    if not chi: raise ValueError("not a %s game" % want)
    st = comp["status"]["type"]; state = 2 if st.get("completed") else 1 if st.get("state") == "in" else 0
    out = {"id": pid or str(d["header"].get("id", "")), "lg": lg, "st": state, "det": clean(st.get("shortDetail") or st.get("description") or "", 13), "at": stamp(comp.get("date")), "chi": chi}
    mine = next((p for p in d.get("boxscore", {}).get("players", []) if p["team"].get("abbreviation") == want), {"statistics": []})
    grp = {(g.get("name") or g.get("type") or "all"): g for g in mine["statistics"]}; sec, notes = [], []
    plays = d.get("plays") or []
    if lg == "NBA":
        g = next(iter(grp.values()), {})
        sec.append({"t": "PLAYERS", "hd": ["PTS", "REB", "AST", "MIN"], "r": table(g, ["PTS", "REB", "AST", "MIN"], 8, key=lambda s: -n(s.get("PTS")), want=lambda s: n(s.get("MIN")) > 0)})
    elif lg == "NHL":
        both = {"labels": (grp.get("forwards") or grp.get("skaters") or {}).get("labels"), "athletes": sum((grp.get(k, {}).get("athletes", []) for k in ("forwards", "defenses", "skaters")), [])}
        sec.append({"t": "SKATERS", "hd": ["G", "A", "SH", "TOI"], "r": table(both, ["G", "A", "S", "TOI"], 7, key=lambda s: (-(n(s.get("G")) + n(s.get("A"))), -n(s.get("G")), -n(s.get("S"))))})   # ESPN's S is shots; its SOG is shootout goals
        sec.append({"t": "IN GOAL", "hd": ["SA", "SV", "SV%"], "r": table(grp.get("goalies", {}), ["SA", "SV", "SV%"], 2, want=lambda s: n(s.get("SA")) > 0)})
        for p in plays:
            if (p.get("type") or {}).get("text") == "Goal" and p.get("scoringPlay"):
                who = last(((p.get("participants") or [{}])[0].get("athlete") or {}).get("shortName") or (p.get("text") or "").split(" Goal")[0])
                notes.append("%s %s %s %s" % ((p.get("period") or {}).get("displayValue", ""), (p.get("clock") or {}).get("displayValue", ""), ids.get(str((p.get("team") or {}).get("id")), ""), who))
    elif lg == "NFL":
        sec.append({"t": "PASSING", "hd": ["C/ATT", "YDS", "TD", "INT"], "r": table(grp.get("passing", {}), ["C/ATT", "YDS", "TD", "INT"], 2)})
        sec.append({"t": "RUSHING", "hd": ["CAR", "YDS", "TD"], "r": table(grp.get("rushing", {}), ["CAR", "YDS", "TD"], 3, key=lambda s: -n(s.get("YDS")))})
        sec.append({"t": "RECEIVING", "hd": ["REC", "YDS", "TD"], "r": table(grp.get("receiving", {}), ["REC", "YDS", "TD"], 4, key=lambda s: -n(s.get("YDS")))})
        for p in d.get("scoringPlays") or []:
            if (p.get("team") or {}).get("abbreviation") != want: continue
            text = re.split(r"\s+\(|\s+from\s", p.get("text") or "")[0]
            notes.append("Q%s %s %s" % ((p.get("period") or {}).get("number", ""), (p.get("type") or {}).get("abbreviation", ""), text))
    elif lg == "MLB":
        sec.append({"t": "BATTING", "hd": ["AB", "R", "H", "RBI", "HR"], "r": table(grp.get("batting", {}), ["AB", "R", "H", "RBI", "HR"], 9, want=lambda s: n(s.get("AB")) > 0 or n(s.get("R")) > 0)})
        sec.append({"t": "PITCHING", "hd": ["IP", "H", "ER", "K"], "r": table(grp.get("pitching", {}), ["IP", "H", "ER", "K"], 5)})
        out["x"] = [[side[k]["s"], int(n(side[k]["_h"] or 0)), int(n(side[k]["_e"] or 0))] for k in "ah"]
        hr = []
        for p in plays:
            if p.get("scoringPlay") and re.search(r"homered|home run|grand slam", p.get("text") or "", re.I):
                hr.append("%s %s" % (ids.get(str((p.get("team") or {}).get("id")), ""), (p.get("text") or "").split(" ")[0]))
        for i in range(0, len(hr), 2): notes.append("HR: " + ", ".join(hr[i:i + 2]))
    for k in "ah":
        for x in ("_id", "_h", "_e"): side[k].pop(x, None)
    out["a"], out["h"] = side["a"], side["h"]
    out["sec"] = [{"t": s["t"], "hd": s["hd"], "r": [[clean(r[0], 13)] + [clean(str(v), 7) for v in r[1:]] for r in s["r"]]} for s in sec if s["r"]][:4]
    out["n"] = [clean(x, 38) for x in notes[-4:]]
    return out

def build(get, clean, now, old=None):
    """old: the last result. A finished game is read once; a game that is on is read every time."""
    old = {(g.get("tm"), g.get("id")): g for g in (old or []) if isinstance(g, dict)}; out = []
    for tm, (lg, path, team) in enumerate(TEAMS):
        try:
            p = pick(get(BASE + path + "/teams/" + team + "/schedule"), now, 7 if lg == "NFL" else 4)   # football is weekly
            if not p: continue
            was = old.get((tm, p[0]))
            if was and was.get("st") == 2 and p[1] == 2: out.append(was); continue
            g = game(get(BASE + path + "/summary?event=" + p[0]), lg, team, clean, p[0]); g["tm"] = tm
            if g["st"]: out.append(g)
        except Exception as e:
            print("box: %s %s failed (%s)" % (lg, team, e))
            out += [g for (t, _), g in old.items() if t == tm and g.get("at", 0) > now - (7 if lg == "NFL" else 4) * 86400][:1]
    out.sort(key=lambda g: (-(g["st"] == 1), -g.get("at", 0)))
    return out
