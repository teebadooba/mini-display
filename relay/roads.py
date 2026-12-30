#!/usr/bin/env python3
"""Expressway traffic for the live map: the road shapes once, then how busy each piece is every few minutes.

The source is the data behind the map on travelmidwest.com, the state's traveller information site (IDOT with the University of Illinois Chicago).
It has no published feed, so this asks the same addresses its own map asks, a few times an hour, and names itself in the request.

  Roads()            reads every expressway and tollway piece inside BOX (streets are left out)
    .shapes()        -> {"v": version, "at": read at, "r": [[encoded line, 1 if express lanes], ...]}   what the page draws; saved as roads.json
    .refresh()       reads the levels again (a small request)
    .feed()          -> {"v": version, "at": read at, "l": "NNLMH..."}   one letter per piece, in the order of shapes():
                        N moving freely, L light, M medium, H heavy, X construction, U unknown
  drive()            -> {"at": read at, "in": [minutes, mph], "out": [minutes, mph]}   the Eisenhower between Harlem and the Jane Byrne interchange

Lines are in the usual "encoded polyline" form (five decimal places). Uses only Python's standard library and curl."""
import hashlib, json, subprocess, time

SITE = "https://travelmidwest.com/lmiga/"
BOX = [-88.02, 41.64, -87.50, 42.15]   # west, south, east, north: the same ground as the Metra lines
IKE = {"IL-TESTTSC-185": "in", "IL-TESTTSC-186": "out"}   # Harlem to the Jane Byrne interchange, and back

def ask(path, body=None, tries=2):
    cmd = ["curl", "-s", "-m", "45", "--fail", "--compressed", "-A", "mini-display relay (github.com/teebadooba/mini-display)", "-H", "Accept: application/json"]
    if body is not None: cmd += ["-H", "Content-Type: application/json", "--data-binary", "@-"]
    for n in range(tries):
        if n: time.sleep(4)
        r = subprocess.run(cmd + [SITE + path], capture_output=True, input=json.dumps(body).encode() if body is not None else None)
        if r.returncode == 0 and r.stdout:
            try: return json.loads(r.stdout)
            except Exception: pass
    return None

def decode(s):
    out, i, la, lo = [], 0, 0, 0
    while i < len(s):
        for k in (0, 1):
            r = sh = 0
            while True:
                b = ord(s[i]) - 63; i += 1; r |= (b & 31) << sh; sh += 5
                if b < 32: break
            d = ~(r >> 1) if r & 1 else r >> 1
            if k: lo += d
            else: la += d
        out.append((la, lo))   # whole numbers: degrees times 100000
    return out

def encode(pts):
    out, pa, po = [], 0, 0
    for la, lo in pts:
        for d in (la - pa, lo - po):
            d = ~(d << 1) if d < 0 else d << 1
            while d >= 32: out.append(chr((32 | (d & 31)) + 63)); d >>= 5
            out.append(chr(d + 63))
        pa, po = la, lo
    return "".join(out)

def thin(p, tol=9):
    """drop points that sit within about ten metres of the straight line between their neighbours"""
    if len(p) < 3: return p
    (ay, ax), (by, bx) = p[0], p[-1]; best, bi = 0, 0; dx, dy = (bx - ax) * 0.745, by - ay; L = (dx * dx + dy * dy) ** 0.5
    for i in range(1, len(p) - 1):
        y, x = p[i]; ex, ey = (x - ax) * 0.745, y - ay
        d = (ex * ex + ey * ey) ** 0.5 if L == 0 else abs(dx * ey - dy * ex) / L
        if d > best: best, bi = d, i
    if best < tol: return [p[0], p[-1]]
    return thin(p[:bi + 1], tol)[:-1] + thin(p[bi:], tol)

class Roads:
    def __init__(self):
        d = ask("realTimeTrafficMap.json?type=encoded_lines", {"bbox": BOX, "exclude": []})
        if not d or not d.get("features"): raise RuntimeError("the traffic site did not answer")
        self.ids, self.geo, lv = [], [], []
        w, s, e, n = [int(x * 1e5) for x in BOX]
        for f in d["features"]:
            p = f.get("properties") or {}
            if p.get("a") or not p.get("id"): continue   # a: an ordinary street
            for line in (f.get("geometry") or {}).get("coordinates") or []:
                pts = decode(line)
                if len(pts) < 2 or not any(s < la < n and w < lo < e for la, lo in pts): continue
                self.ids.append(p["id"]); self.geo.append([encode(thin(pts)), 1 if p.get("e") else 0]); lv.append(str(p.get("cng") or "U")[:1])
        if not self.ids: raise RuntimeError("no expressways in the answer")
        self.v = hashlib.sha1("|".join(self.ids + [g[0] for g in self.geo]).encode()).hexdigest()[:8]
        self.lv, self.at = lv, int(time.time())

    def shapes(self): return {"v": self.v, "at": self.at, "r": self.geo}

    def refresh(self):
        ids = sorted(set(self.ids)); d = ask("realTimeTrafficMap.json?type=update", {"bbox": BOX, "ids": ids})
        if not d or not d.get("updates"): return False
        now = {u["id"]: str(u.get("cng") or "U")[:1] for u in d["updates"] if u.get("id")}
        if len(now) < len(ids) * 0.8: return False   # the site has renumbered its roads: time to read the shapes again
        self.lv, self.at = [now.get(i, "U") for i in self.ids], int(time.time()); return True

    def feed(self): return {"v": self.v, "at": self.at, "l": "".join(self.lv)}

def drive():
    d = ask("chicagoQuickTraffic.json")
    try:
        if int(d[0].get("ageInMinutes") or 0) > 45: return None   # that age is the oldest row of the whole table (it stays put while our rows change), so it only rules out a table gone stale
        out = {"at": int(time.time())}
        for grp in d[1]:
            for r in grp.get("rows") or []:
                k = IKE.get(r.get("id"))
                if k and r.get("travelTime", 0) > 0: out[k] = [int(r["travelTime"]), int(r.get("speed") or 0)]
        return out if "in" in out or "out" in out else None
    except Exception: return None

if __name__ == "__main__":
    import sys, collections
    r = Roads(); s = json.dumps(r.shapes(), separators=(",", ":")); print(len(r.ids), "pieces,", len(s), "bytes of shapes, version", r.v, collections.Counter(r.lv))
    if len(sys.argv) > 1: open(sys.argv[1], "w").write(s)
    time.sleep(2); print("refresh", r.refresh(), collections.Counter(r.lv), r.feed()["l"][:60]); print(drive())
