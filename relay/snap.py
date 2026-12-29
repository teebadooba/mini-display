#!/usr/bin/env python3
"""Reads every live feed once and writes one small file the page can show: snap.py OUT.json [URLS.json [LAST-OUT.json]]

The file is one JSON object, written to the page's saved data as the document live/now.
Each feed sits under its own name as {"at": seconds since 1970, "body": what the feed sent}, with the parts the screen
never reads cut away. The radar is {"at": ..., "png": [8 pictures, base64]}. A feed that fails is left out, so the page
keeps the copy it already has. Uses only Python's standard library and curl.
"""
import base64, json, os, subprocess, sys, time

# The only fields the feed readers (feeds/feeds.cpp) look at. Everything else is dropped to keep the file small.
KEEP = set("""properties periods endTime temperature shortForecast probabilityOfPrecipitation value isDaytime timestamp
textDescription events date status type state shortDetail competitions competitors homeAway score team abbreviation color
alternateColor features mag place time geometry coordinates ac aircraft flight r hex t desc alt_baro gs track lat lon
baro_rate""".split())

def cut(v):
    if isinstance(v, dict): return {k: cut(x) for k, x in v.items() if k in KEEP}
    if isinstance(v, list): return [cut(x) for x in v]
    return v

def get(url):
    r = subprocess.run(["curl", "-s", "-m", "40", "--fail", "-A", "ESP32HTTPClient", url], capture_output=True)
    return r.stdout if r.returncode == 0 and r.stdout else None

def main():
    out = sys.argv[1]
    urls = json.load(open(sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "urls.json")))
    doc, bad = {}, []
    for name, url in urls.items():
        if name == "radar": continue
        b = get(url)
        try:
            if b is None: raise ValueError("no answer")
            body = b.decode("utf-8", "replace") if name == "news" else json.dumps(cut(json.loads(b)), separators=(",", ":"))
            if name == "news" and "<item" not in body: raise ValueError("not a feed")
            doc[name] = {"at": int(time.time()), "body": body}
        except Exception as e:
            bad.append("%s (%s)" % (name, e))
    if "radar" in urls:
        png = [get(u) for u in urls["radar"]]
        if all(p and p[:4] == b"\x89PNG" for p in png): doc["radar"] = {"at": int(time.time()), "png": [base64.b64encode(p).decode() for p in png]}
        else: bad.append("radar")
    here = os.path.dirname(os.path.abspath(__file__))
    if os.path.exists(os.path.join(here, "extra.json")):   # movies, uploads, local headlines and train lines, boiled down by extra.py
        sys.path.insert(0, here); import extra
        try: prev = json.loads(json.load(open(sys.argv[3]))["extra"]["body"])   # the last result, so slow-changing parts are not read every time
        except Exception: prev = {}
        try:
            e = extra.build(json.load(open(os.path.join(here, "extra.json"))), prev)
            if e: doc["extra"] = {"at": int(time.time()), "body": json.dumps(e, separators=(",", ":"))}
            else: bad.append("extra")
        except Exception as x:
            bad.append("extra (%s)" % x)
    doc["at"] = int(time.time())
    text = json.dumps(doc, separators=(",", ":"))
    open(out, "w").write(text)
    print("wrote %s, %d bytes, feeds: %s" % (out, len(text), " ".join(k for k in doc if k != "at")))
    if bad: print("FAILED: " + ", ".join(bad))
    return 0 if len(doc) > 1 else 1

if __name__ == "__main__": sys.exit(main())
