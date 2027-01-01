/* Lake and river. The mouth of the Chicago River and Lake Michigan, looking east, driven by real conditions.
   No dependencies. Browser: window.Lake. Node (tests): require('./lake.js'). See NOTES.md. */
(function (root) {
'use strict';
const RAD = Math.PI / 180, DAY = 864e5, LAT = 41.89, LON = -87.61, TAU = Math.PI * 2;
const sind = d => Math.sin(d * RAD), cosd = d => Math.cos(d * RAD);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, k) => a + (b - a) * k;
const norm = d => ((d % 360) + 360) % 360;
const DEMOS = ['lift', 'ship', 'gale', 'sunrise', 'ice'];
const SAFE_MS = 1798765200000;

/* ---------- time and sky ---------- */
const century = ms => (ms / DAY + 2440587.5 - 2451545) / 36525;
function refract(alt) {                                   // air bends light: lifts the horizon by about half a degree
  if (alt < -2.15) return alt;                            // below that, the plain geometric angle, as twilight is defined
  return alt + clamp((alt + 2.15) / .8, 0, 1) * 1.02 / Math.tan((alt + 10.3 / (alt + 5.11)) * RAD) / 60;
}
function horizontal(lon, lat, t, ms) {                    // ecliptic to altitude and azimuth (north through east)
  const eps = 23.439291 - 0.0130042 * t + 0.00256 * cosd(125.04 - 1934.136 * t);
  const ra = Math.atan2(sind(lon) * cosd(eps) - Math.tan(lat * RAD) * sind(eps), cosd(lon)) / RAD;
  const dec = Math.asin(sind(lat) * cosd(eps) + cosd(lat) * sind(eps) * sind(lon)) / RAD;
  const gmst = 280.46061837 + 360.98564736629 * (ms / DAY + 2440587.5 - 2451545) + 0.000387933 * t * t;
  const H = norm(gmst + LON - ra);
  const alt = Math.asin(clamp(sind(LAT) * sind(dec) + cosd(LAT) * cosd(dec) * cosd(H), -1, 1)) / RAD;
  const az = norm(Math.atan2(sind(H), cosd(H) * sind(LAT) - Math.tan(dec * RAD) * cosd(LAT)) / RAD + 180);
  return { alt, az };
}
function sunLon(t) {
  const M = 357.52911 + 35999.05029 * t;
  const C = (1.914602 - 0.004817 * t) * sind(M) + 0.019993 * sind(2 * M) + 0.000289 * sind(3 * M);
  return norm(280.46646 + 36000.76983 * t + C - 0.00569 - 0.00478 * sind(125.04 - 1934.136 * t));
}
const goodMs = ms => typeof ms === 'number' && isFinite(ms) && Math.abs(ms) < 8e14 ? ms : SAFE_MS;
function sun(ms) {
  ms = goodMs(ms); const t = century(ms), p = horizontal(sunLon(t), 0, t, ms);
  p.alt = refract(p.alt); return p;
}
function moon(ms) {
  ms = goodMs(ms); const t = century(ms);
  const L = 218.3164477 + 481267.88123421 * t, D = 297.8501921 + 445267.1114034 * t, M = 357.5291092 + 35999.0502909 * t;
  const A = 134.9633964 + 477198.8675055 * t, F = 93.272095 + 483202.0175233 * t;
  const lon = L + 6.288774 * sind(A) + 1.274027 * sind(2 * D - A) + 0.658314 * sind(2 * D) + 0.213618 * sind(2 * A) - 0.185116 * sind(M)
    - 0.114332 * sind(2 * F) + 0.058793 * sind(2 * D - 2 * A) + 0.057066 * sind(2 * D - M - A) + 0.053322 * sind(2 * D + A)
    + 0.045758 * sind(2 * D - M) - 0.040923 * sind(M - A) - 0.03472 * sind(D) - 0.030383 * sind(M + A);
  const lat = 5.128122 * sind(F) + 0.280602 * sind(A + F) + 0.277693 * sind(A - F) + 0.173237 * sind(2 * D - F)
    + 0.055413 * sind(2 * D - A + F) + 0.046271 * sind(2 * D - A - F) + 0.032573 * sind(2 * D + F);
  const hp = 0.9508 + 0.0518 * cosd(A) + 0.0095 * cosd(2 * D - A) + 0.0078 * cosd(2 * D) + 0.0028 * cosd(2 * A);
  const p = horizontal(norm(lon), lat, t, ms);
  p.alt = refract(p.alt - hp * cosd(p.alt));
  p.phase = norm(lon - sunLon(t)) / 360;
  return p;
}
/* US daylight time since 2007: second Sunday of March 2 AM to first Sunday of November 2 AM, Central. */
function local(ms) {
  ms = goodMs(ms);
  const y = new Date(ms - 6 * 36e5).getUTCFullYear();
  const nthSunday = (m, n) => { const d = new Date(Date.UTC(y, m, 1)).getUTCDay(); return 1 + (7 - d) % 7 + 7 * (n - 1); };
  const on = Date.UTC(y, 2, nthSunday(2, 2), 8), off = Date.UTC(y, 10, nthSunday(10, 1), 7);
  const dst = ms >= on && ms < off, d = new Date(ms - (dst ? 5 : 6) * 36e5);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), hh: d.getUTCHours(), mm: d.getUTCMinutes(), dow: d.getUTCDay(), dst };
}

/* ---------- small tools ---------- */
function hash(a, b, c) {                                  // seeded noise, 0 to 1
  let h = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x7f4a7c15, 0xc2b2ae35) ^ Math.imul((c | 0) + 0x165667b1, 0x27d4eb2f);
  h = Math.imul(h ^ h >>> 15, 0x2c1b3c6d); h = Math.imul(h ^ h >>> 12, 0x297a2d39);
  return ((h ^ h >>> 15) >>> 0) / 4294967296;
}
const SN = new Float32Array(1024); for (let i = 0; i < 1024; i++) SN[i] = Math.sin(i / 1024 * TAU);
const K = 1024 / TAU;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + 0.5) / 16);
const pack = c => (0xff000000 | clamp(c[2], 0, 255) << 16 | clamp(c[1], 0, 255) << 8 | clamp(c[0], 0, 255)) >>> 0;
const hex = s => [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
const mix = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
const mul = (a, b) => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
function ramp(keys, v) {                                  // keys: [[at, value...]...], values are arrays of colours or numbers
  if (!(v > keys[0][0])) return keys[0].slice(1);
  for (let i = 1; i < keys.length; i++) if (v <= keys[i][0]) {
    const a = keys[i - 1], b = keys[i], k = (v - a[0]) / (b[0] - a[0]);
    return a.slice(1).map((q, j) => Array.isArray(q) ? mix(q, b[j + 1], k) : lerp(q, b[j + 1], k));
  }
  return keys[keys.length - 1].slice(1);
}
const FONT = {};
('A:e,11,11,1f,11,11,11|B:1e,11,11,1e,11,11,1e|C:e,11,10,10,10,11,e|D:1e,11,11,11,11,11,1e|E:1f,10,10,1e,10,10,1f|F:1f,10,10,1e,10,10,10|' +
 'G:e,11,10,17,11,11,f|H:11,11,11,1f,11,11,11|I:e,4,4,4,4,4,e|J:7,2,2,2,2,12,c|K:11,12,14,18,14,12,11|L:10,10,10,10,10,10,1f|M:11,1b,15,15,11,11,11|' +
 'N:11,19,15,13,11,11,11|O:e,11,11,11,11,11,e|P:1e,11,11,1e,10,10,10|Q:e,11,11,11,15,12,d|R:1e,11,11,1e,14,12,11|S:f,10,10,e,1,1,1e|T:1f,4,4,4,4,4,4|' +
 'U:11,11,11,11,11,11,e|V:11,11,11,11,11,a,4|W:11,11,11,15,15,1b,11|X:11,11,a,4,a,11,11|Y:11,11,a,4,4,4,4|Z:1f,1,2,4,8,10,1f|' +
 '0:e,11,13,15,19,11,e|1:4,c,4,4,4,4,e|2:e,11,1,6,8,10,1f|3:1e,1,1,e,1,1,1e|4:2,6,a,12,1f,2,2|5:1f,10,1e,1,1,11,e|6:6,8,10,1e,11,11,e|7:1f,1,2,4,8,8,8|' +
 "8:e,11,11,e,11,11,e|9:e,11,11,f,1,2,c|-:0,0,0,e,0,0,0|.:0,0,0,0,0,c,c|,:0,0,0,0,c,4,8|/:1,1,2,4,8,10,10|':4,4,8,0,0,0,0|&:8,14,14,8,15,12,d").split('|')
  .forEach(s => { FONT[s[0]] = s.slice(2).split(',').map(h => parseInt(h, 16)); });
FONT[':'] = [0, 12, 12, 0, 12, 12, 0];
const tidy = (s, n) => String(s).toUpperCase().replace(/[^A-Z0-9\-.,\/'&: ]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n).trim();

/* ---------- reading the report: a number is used only when it is a believable number ---------- */
function num(v, lo, hi) {
  if (typeof v === 'string' && /^\s*-?\d+(\.\d+)?\s*$/.test(v)) v = Number(v);
  return typeof v === 'number' && isFinite(v) && v >= lo && v <= hi ? v : null;
}
const POINTS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
const point = v => { if (typeof v !== 'string') return null; const s = v.trim().toUpperCase(); return POINTS.includes(s) ? s : null; };
function windText(v) {                                    // "S 17-23 MPH", "NW 12 MPH"
  if (typeof v !== 'string') return null;
  const m = /^\s*([NESW]{1,3})\s+(\d{1,3})(?:\s*(?:-|TO)\s*(\d{1,3}))?\s*(MPH|KTS?|KNOTS?)?\s*$/i.exec(v); if (!m || !point(m[1])) return null;
  const k = m[4] && /^K/i.test(m[4]) ? 1.15078 : 1;        // knots are turned into miles an hour; no unit means the relay's own miles an hour
  let lo = num(m[2], 0, 150), hi = m[3] == null ? lo : num(m[3], 0, 150); if (lo == null || hi == null) return null;
  lo = Math.round(lo * k); hi = Math.round(hi * k);
  return { from: point(m[1]), lo: Math.min(lo, hi), hi: Math.max(lo, hi) };
}
const roughOf = ft => ft < 1 ? 0 : ft < 3 ? 1 : ft < 5 ? 2 : ft < 8 ? 3 : 4;
const CLASSIC = ['WILFRED SYKES', 'ARTHUR M ANDERSON', 'PHILIP R CLARKE', 'CASON J CALLAWAY', 'EDWARD L RYERSON', 'ALPENA', 'JOHN G MUNSON',
  'KAYE E BARKER', 'LEE A TREGURTHA', 'HON JAMES L OBERSTAR', 'MICHIPICOTEN', 'CUYAHOGA', 'MISSISSAGI'];
const WATER_BY_MONTH = [35, 34, 37, 43, 50, 61, 70, 73, 68, 59, 49, 40];   // only picks a colour when no reading came

function lifts(env, ms) {                                 // a scheduled run: from its start time, for five hours
  if (!Array.isArray(env.runs)) return null;
  const n = local(ms), now = Date.UTC(n.y, n.m - 1, n.d, n.hh, n.mm) / 6e4;
  for (const r of env.runs) {
    if (!r || typeof r !== 'object') continue;
    if (typeof r.d !== 'string' || typeof r.t !== 'string') continue;
    const d = /^(\d{4})-(\d\d)-(\d\d)$/.exec(r.d), t = /^(\d{1,2}):(\d\d)$/.exec(r.t);
    if (!d || !t || +d[2] < 1 || +d[2] > 12 || +d[3] < 1 || +d[3] > 31 || +t[1] > 23 || +t[2] > 59) continue;
    const day = new Date(Date.UTC(+d[1], d[2] - 1, +d[3])); if (day.getUTCMonth() !== d[2] - 1 || day.getUTCDate() !== +d[3]) continue;   // no February 31
    const at = Date.UTC(+d[1], d[2] - 1, +d[3], +t[1], +t[2]) / 6e4, end = Math.min(at + 300, day.getTime() / 6e4 + 1440);   // "today" ends at midnight
    if (now >= at && now < end) return { dir: r.dir === 'in' ? 'in' : 'out', start: (+t[1]) + ':' + t[2], demo: false };
  }
  return null;
}
function shipList(env) {
  if (!Array.isArray(env.ships)) return [];
  const out = [];
  for (const s of env.ships) {
    if (!s || typeof s !== 'object' || out.length >= 4) continue;
    const name = typeof s.name === 'string' ? tidy(s.name, 22) : '', kind = typeof s.kind === 'string' ? s.kind.toLowerCase().slice(0, 20) : '';
    const len = num(s.len, 20, 400), cog = num(s.cog, 0, 360), sog = num(s.sog, 0, 40);
    const bare = name.replace(/[.,]/g, '').replace(/^(M\/V|MV|STR) /, '');
    if (!name) continue;                                  // no name, no ship
    out.push({ name, len: len || 190, cog, sog, demo: false,
      type: /tank/.test(kind) ? 'tanker' : CLASSIC.includes(bare) ? 'classic' : 'modern',
      dir: cog == null ? 1 : cosd(cog) > 0 ? -1 : 1,      // facing east, north is on the left
      still: sog != null && sog < 0.7 });
  }
  return out;
}
function flagsOf(al) {
  if (!al) return null;
  if (/WATCH/.test(al)) return 'other';
  if (/HURRICANE|STORM WARNING/.test(al)) return 'storm';
  if (/GALE/.test(al)) return 'gale';
  if (/SMALL CRAFT/.test(al)) return 'small';
  return 'other';
}

/* Everything the scene decides to show. `v` is seconds on screen (only the sunrise preview uses it). */
function decide(env, v) {
  env = env && typeof env === 'object' ? env : {};
  const ms = goodMs(env.ms), n = local(ms), demo = DEMOS.includes(env.demo) ? env.demo : '';
  const m = { ms, demo, local: n };
  const at = num(env.lakeAt, 1, 1e13), raw = env.lake && typeof env.lake === 'object' && !Array.isArray(env.lake) ? env.lake : null;
  m.fresh = !!raw && at != null && Math.abs(ms / 1000 - at) <= 3 * 3600;   // also too new: the slider was dragged into the past
  const lake = m.fresh ? raw : {}, day = Array.isArray(lake.days) && lake.days[0] && typeof lake.days[0] === 'object' ? lake.days[0] : {};
  let lo = num(day.lo, 0, 40), hi = num(day.hi, 0, 40); if (lo == null) lo = hi; if (hi == null) hi = lo;
  if (lo != null && lo > hi) { const q = lo; lo = hi; hi = q; }
  m.waveLo = lo; m.waveHi = hi; m.waveFt = lo == null ? null : (lo + hi) / 2;
  const ws = num(lake.ws, 0, 150), wg = num(lake.wg, 0, 200), wd = point(lake.wd), wt = windText(day.w);
  m.windSource = ws != null ? 'reading' : wt ? 'forecast' : null;
  m.windMph = ws != null ? ws : wt ? (wt.lo + wt.hi) / 2 : null;
  m.windFrom = ws != null ? wd || (wt ? wt.from : null) : wt ? wt.from : wd;   // for the picture
  m.windSaid = ws != null ? wd : wt ? wt.from : null;        // for the caption: a measured speed is never given the forecast's direction
  m.gust = ws != null && wg != null && wg > ws ? wg : null;
  m.water = num(lake.w, 28, 95); m.air = num(lake.a, -60, 130);
  m.warning = typeof lake.al === 'string' ? tidy(lake.al, 48) : ''; m.flags = flagsOf(m.warning);
  m.wx = [0, 1, 2, 3, 4, 5].includes(env.wx) ? env.wx : 0;
  m.ice = m.water != null ? m.water <= 34 : m.air != null && m.air <= 25;
  m.sun = sun(ms); m.moon = moon(ms);
  m.lift = lifts(env, ms); m.ships = shipList(env);
  // what the sea looks like, including the gentle default when nothing is known
  m.sea = m.waveFt == null ? 1.5 : m.waveFt; m.blow = m.windMph == null ? 6 : m.windMph; m.from = m.windFrom || 'SW';
  if (demo === 'lift') m.lift = { dir: m.lift ? m.lift.dir : 'out', start: '', demo: true };
  if (demo === 'ship') { m.ships = [{ name: '', len: 207, cog: 170, sog: 12, type: 'classic', dir: 1, still: false, demo: true }]; if (m.wx > 1) m.wx = 1; }
  if (demo === 'gale') { m.sea = 9.5; m.blow = 44; m.gust = 52; m.from = 'N'; m.flags = 'gale'; m.wx = m.wx === 0 || m.wx === 5 ? 1 : m.wx; }
  if (demo === 'sunrise') { m.sun = { alt: -8 + ((v || 0) % 48) / 48 * 20, az: 69 + ((v || 0) % 48) / 14 }; m.wx = 0; m.sea = 1.2; m.blow = 7; }
  if (demo === 'ice') { m.ice = true; m.sea = Math.min(m.sea, 1.2); }
  m.rough = roughOf(m.sea); m.night = m.sun.alt < -0.8;
  const w0 = m.from; m.angle = POINTS.indexOf(w0) * 22.5;
  m.windX = Math.round(cosd(m.angle) * 100) / 100;        // on screen: + blows left to right (a north wind)
  m.windZ = Math.round(-sind(m.angle) * 100) / 100;       // + blows away from the viewer (a west wind)
  m.colorTemp = demo === 'ice' ? 33 : m.water != null ? m.water : m.ice ? 33 : WATER_BY_MONTH[n.m - 1];
  const day0 = m.sun.alt > 3 && m.wx !== 4 && m.rough < 4;
  m.smallBoat = day0 && m.rough <= 1 && !m.ice && (m.wx < 2) && n.m >= 5 && n.m <= 9 && !demo;
  m.geese = day0 && m.wx < 2 && !demo ? ([3, 4].includes(n.m) ? -1 : [10, 11].includes(n.m) ? 1 : 0) : 0;
  m.gulls = day0 && m.wx !== 3;
  m.keeper = !demo && (n.hh === 23 && n.mm >= 57 || n.hh === 0 && n.mm < 6);
  m.heron = env.pals === true ? heronPlan(m, ms / 1000) : null;   // null: no post and no heron, the scene as it always was
  return m;
}

/* ---------- the heron (env.pals) ---------- */
/* What it is doing is worked out from the clock alone, so the picture, the model and the tests always agree.
   Returns { present, doing, t (seconds into it), k (0 to 1 through it), mood, right (faces right), flying }. */
const HFLY = 8, HSLOT = 26, HBLOCK = 300;
function heronPlan(m, sec) {
  const a = m.sun.alt, gust = m.gust || 0;
  const mood = m.ice ? 'ice' : m.wx === 4 || m.rough >= 4 || m.blow >= 32 || gust >= 42 ? 'gale' : m.blow >= 24 || gust >= 32 || m.rough >= 3 ? 'wind'
    : m.wx === 2 || m.wx === 3 ? 'wet' : a < -8 ? 'night' : m.wx === 5 ? 'fog' : a < 10 ? 'hunt' : 'day';
  const h = { present: true, doing: 'watch', t: 0, k: 0, mood, right: false, flying: false };
  const set = (doing, t, dur) => { h.doing = doing; h.t = t; h.k = clamp(t / dur, 0, 1); return h; };
  if (mood === 'ice' || mood === 'gale') { h.present = false; return set('gone', 0, 1); }
  let cut = false;
  if ((mood === 'hunt' || mood === 'day')) {               // about every other five minutes it goes for a turn over the lake
    const b = Math.floor(sec / HBLOCK), q = sec - b * HBLOCK - 50 - hash(b, 2, 909) * 90, away = HFLY * 2 + 22 + hash(b, 3, 909) * 40;
    const s0 = q - sec % HSLOT; cut = hash(b, 1, 909) < .55 && s0 < away && s0 + HSLOT > 0;   // a turn that a flight cuts into is a plain one
    if (hash(b, 1, 909) < .55 && q >= 0 && q < away) {
      if (q < HFLY) { h.flying = true; return set('takeoff', q, HFLY); }
      if (q > away - HFLY) { h.flying = true; return set('landing', q - away + HFLY, HFLY); }
      h.present = false; return set('gone', q - HFLY, away - 2 * HFLY);
    }
  }
  const n = Math.floor(sec / HSLOT), t = sec - n * HSLOT, r = hash(n, 11, 909), r2 = hash(n, 12, 909);
  if (mood === 'night') return set(r < .2 && t > 9 && t < 12 ? 'peek' : 'sleep', t, HSLOT);
  if (mood === 'wind') return set('crouch', t, HSLOT);
  if (mood === 'wet') return r < .5 && t > 8 && t < 9.6 ? set('shake', t - 8, 1.6) : set('hunch', t, HSLOT);
  if (mood === 'fog') return set('still', t, HSLOT);
  if (!cut && r < (mood === 'hunt' ? .8 : .16)) {                  // one fishing turn: lean out, freeze, strike, and see what came up
    const duck = r2 > .965, hit = duck || r2 < .62;
    if (t < 2) return set('watch', t, 2);
    if (t < 7) return set('stalk', t - 2, 5);
    if (t < 10.6) return set('freeze', t - 7, 3.6);
    if (t < 11.4) return set('strike', t - 10.6, .8);
    if (duck) return set('duck', t - 11.4, HSLOT - 11.4);  // the joke: now and then the lake hands it a rubber duck
    if (!hit) return t < 13.4 ? set('miss', t - 11.4, 2) : set('watch', t, HSLOT);
    if (t < 14) return set('catch', t - 11.4, 2.6);
    if (t < 17) return set('swallow', t - 14, 3);
    return set('watch', t - 17, HSLOT - 17);
  }
  h.right = r2 < .3;
  if (!cut && r > .62 && t > 5 && t < 15) return set('preen', t - 5, 10);
  return set(t > 17 && t < 24 || t > 2 && t < 4.5 ? 'look' : 'watch', t, HSLOT);
}
/* Letters: K black  W white  N pale neck  n neck shade  s breast streak  L light blue-grey  B blue-grey  b slate  T rust thigh  G leg  g knee  Y bill  y bill shade  e eye */
const HPAINT = { K: '1c2230', W: 'f2efe6', N: 'c9c6c4', n: '938f98', s: '5a5c6c', L: 'a9bccb', B: '7c95ac', b: '4c6079', d: '323e54', T: 'a8603c', G: '5c5648', g: '8a7c54', Y: 'f0b030', y: 'b87828', e: 'ffe23c',
  f: 'dfe8ee', F: '8fa4b4', O: 'f07828', D: 'ffd23a', p: '9a9184', P: '6e675e', q: '4a4642', c: 'bdb3a2', m: '4f6a48', w: 'f0eee6' };
const LEGS = `.........T..T......|.........G..G......|.........G..G......|.........G..G......|.........g..g......|.........G..G......|.........G..G......|........GG.GG......`;
const BELLY = `........LTTbBBbbbb.|.........TT.bbb..bb|` + LEGS, LEAN = `............NNBBBBBBBB......|............NsBBBBBBBBBBb...|.............NsbBBBBBBbbbbb.|..............TTbBBBbbbb..bb|..............TT..bb........|..............T..T..........|..............G..G..........|..............G..G..........|..............g..g..........|..............G..G..........|..............G..G..........|.............GG.GG..........`;
const BODY = `........NNLL.......|.......NNLBBBB.....|.......NNBBBBBBB...|.......NsBBBBBBBB..|.......NsbBBBBBBBB.|........NsbBBBBBbbb|` + BELLY;
const NECK = `.......nNN.........|........NN.........|........NN.........|.......sNn.........|.......sNn.........|........NNn........|`;
const HERON = {                                            // name: [the column of its feet, rows that hang below the feet, picture]
  alert: [10, 0, `......KKK..........|yYYYYWWeKKK........|..yyyWWWW..KK......|` + NECK + BODY],
  watch: [10, 0, `......KKK..........|yYYYYWWeKKK........|..yyyWWWWn.KK......|.......sNNn........|........sNNn.......|.........NNNLL.....|.......NNNNBBBBB...|.......NNLBBBBBBB..|.......NsBBBBBBBBB.|.......NsbBBBBBBBBb|........NsbBBBBBbbb|` + BELLY],
  stalk: [15, 0, `.......KKK..................|yYYYYYWWeKKK................|...yyyWWWn.KK...............|.........NNn................|..........NNn...............|...........NNnLLLBB.........|` + LEAN],
  cock: [15, 0, `..........KKK...............|.........WWeKKK.............|.......YYWWWNNKK............|......YY..nNNNn.............|.....Yy....sNNNLLBB.........|` + LEAN],
  strike: [14, 9, `...................bbb|................BBBbbb|.............BBBBBBBb.|..........LBBBBBBBBb..|.........NBBBBBBBbb...|........NNsBBBBTT.....|.......NNn..bTTT......|.......NN....T..T.....|......NNn....G..G.....|......NN.....G..G.....|.....NNn.....g..g.....|.....NN......G..G.....|....NNn......G..G.....|....NN......GG.GG.....|...NNn................|..KKNn................|..KWeW................|..KWWW................|...YYy................|...YY.................|...Yy.................|..YY..................|..Y...................`],
  swallow: [10, 0, `.....Y.............|.....YY............|......Yy...........|......YYK..........|......WeKK.........|......WWKKK........|.......NN..........|` + NECK.slice(20) + BODY],
  preen: [10, 0, `........NNNKKK.....|.......NNnKKeWY....|.......NN...WWYY...|.......NN.....yYY..|.......NNLLBBBBBYL.|.......NNBBBBBBBBB.|.......NsBBBBBBBBB.|.......NsbBBBBBBBBb|........NsbBBBBBbbb|` + BELLY],
  sleep: [10, 0, `........LLLL.......|......NLBBBBBB.....|.....NNWWWBBBBB....|.....NWWKKKYBBBB...|.....NNWWWyBBBBBB..|.....NNsBBBBBBBBBb.|......NsbBBBBBBBbb.|......NNsbBBBBbbbb.|.......NTTbBBbbb.bb|.........TTbbb.....|..........TTg......|..........GG.......|..........G........|..........g........|..........G........|..........G........|.........GG........`],
  hunch: [10, 0, `.......KKK.........|......WWeKKK.......|.....YWWWNBBK......|....YYnNNLBBBB.....|...YY.NNNBBBBBB....|......NNsBBBBBBB...|......NNsBBBBBBBB..|......NssbBBBBBBBb.|.......NsbBBBBBbbb.|.......NNsbBBBbbbb.|........TTbBbbb.bb.|.........T..Tb.....|.........G..G......|.........g..g......|.........G..G......|........GG.GG......`],
  crouch: [13, 0, `.......KKK.................|yYYYYWWeKKKLLLBB...........|..yyyWWWWNNBBBBBBBB........|.......NNNsBBBBBBBBBB......|........NssbBBBBBBBbbbbb...|..........TTbBBBBbbbb.bbb..|...........gTT.g...........|............G.G............|...........GG.GG...........`] };
for (const k in HERON) {                                   // turned once into dots: x, y from the feet, letter, and which sides are open air (1 left, 2 right, 4 top)
  const [foot, below, art] = HERON[k], rows = art.split('|'), at = (x, y) => (rows[y] || '')[x] || '.', on = (x, y) => at(x, y) !== '.', dots = [], edge = [];
  for (let y = -1; y <= rows.length; y++) for (let x = -1; x < 30; x++) {
    const Y = y - rows.length + 1 + below;
    if (on(x, y)) dots.push([x - foot, Y, at(x, y), (on(x - 1, y) ? 0 : 1) | (on(x + 1, y) ? 0 : 2) | (on(x, y - 1) ? 0 : 4)]);
    else if (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1)) edge.push([x - foot, Y]);
  }
  HERON[k] = { dots, edge };
}

/* ---------- caption ---------- */
function captions(m, max) {                               // first line stays; the others take turns below it
  const fit = (...v) => v.find(s => s.length <= max) || v[v.length - 1].slice(0, max).trim();
  const items = [], events = [], r = Math.round;
  const real = !['gale', 'sunrise', 'ice'].includes(m.demo);
  if (real && m.fresh) {
    if (m.waveFt != null) items.push('FORECAST WAVES ' + (m.waveLo === m.waveHi ? m.waveLo : m.waveLo + '-' + m.waveHi) + ' FT');
    if (m.water != null) items.push('WATER ' + r(m.water) + 'F'); else if (m.air != null) items.push('AIR ' + r(m.air) + 'F');
    if (m.windMph != null) {
      const d = m.windSaid ? m.windSaid + ' ' : '';
      if (m.windSource === 'forecast') items.push(null);  // filled just below, it needs the text again
      else items.push('WIND ' + d + r(m.windMph) + (m.gust ? ' GUST ' + r(m.gust) : ' MPH'));
      if (items[items.length - 1] == null) items[items.length - 1] = 'WIND ' + d + m.windRange + ' FORECAST';
    }
    if (m.warning) events.push({ t: fit(m.warning), k: 'warn' });
  }
  if (m.lift && !m.lift.demo) {
    const [h, q] = m.lift.start.split(':'), clock = ((+h + 11) % 12 + 1) + ':' + q + (+h < 12 ? ' AM' : ' PM');
    events.push({ t: fit('BOAT RUN TODAY FROM ' + clock + ' ON THE CITY SCHEDULE', 'BOAT RUN ON CITY SCHEDULE TODAY'), k: 'lift' });
  }
  for (const s of m.ships) if (!s.demo) {
    const nm = s.name || 'A BIG SHIP', tail = m.wx === 5 ? ' OUT IN THE FOG' : s.still ? ' LYING OFFSHORE' : ' PASSING';
    events.push({ t: fit(nm + tail, nm), k: 'ship' });
  }
  const pages = [];
  for (const it of items) {
    const last = pages[pages.length - 1];
    if (last && (last + '  ' + it).length <= max) pages[pages.length - 1] = last + '  ' + it; else pages.push(it);
  }
  let head, rest = pages;
  if (m.demo) {
    head = 'DEMO - ' + { lift: 'BRIDGE LIFT', ship: 'LAKE FREIGHTER', gale: 'GALE ON THE LAKE', sunrise: 'LAKE SUNRISE', ice: 'WINTER ICE' }[m.demo];
    if (!real) rest = ['A PREVIEW, NOT LIVE CONDITIONS'];
  } else if (m.fresh && pages.length) { head = pages[0]; rest = pages.slice(1); }
  else if (m.fresh) head = 'THE LAKE REPORT HAS NO NUMBERS'; else head = 'WAITING FOR THE LAKE REPORT';
  return { head, turns: events.concat(rest.map(t => ({ t, k: 'data' }))) };
}
function model(env, max) {
  const m = decide(env, 20); addRange(m, env);
  const c = captions(m, max || 31); m.caption = [c.head].concat(c.turns.map(q => q.t));
  return m;
}
function addRange(m, env) {
  if (m.windSource !== 'forecast') return;
  const t = windText(env.lake.days[0].w); m.windRange = (t.lo === t.hi ? t.lo : t.lo + '-' + t.hi) + ' MPH';
}

/* ---------- colours ---------- */
const H = s => s.split(' ').map(hex);
const SKY_E = [[-18, ...H('05071a 0a1030 121c42')], [-12, ...H('080c28 131c48 27325f')], [-7, ...H('141d4a 353c78 a85e6e')], [-3, ...H('26397c 7a669c f58a52')],
  [0.5, ...H('3f66ae b094b0 ffb45e')], [6, ...H('3f82cc 94bade ffe0a8')], [14, ...H('317fd2 72b4e8 cfe8ee')], [35, ...H('2472cc 55a6e8 aadcf2')]];
const SKY_W = [[-18, ...H('05071a 0a1030 121c42')], [-12, ...H('080c28 141d48 1d2952')], [-7, ...H('151d48 3c3d74 2f3a6c')], [-3, ...H('2a3c7a a0709c 4d5a90')],
  [0.5, ...H('4668ac d495a8 8a8fb8')], [6, ...H('4382c6 a8b4d4 e8bcb0')], [14, ...H('317fd2 72b4e8 cfe4ea')], [35, ...H('2472cc 55a6e8 aadcf2')]];
const LIGHT_E = [[-14, [.27, .30, .50]], [-6, [.36, .36, .56]], [0, [.58, .48, .56]], [7, [.86, .80, .78]], [20, [1, 1, 1]]];
const LIGHT_W = [[-14, [.27, .30, .50]], [-6, [.38, .36, .56]], [0, [.92, .62, .60]], [7, [1.06, .86, .70]], [20, [1, 1, 1]]];
const WATER = [[33, [84, 104, 122]], [38, [52, 82, 110]], [45, [24, 62, 112]], [58, [20, 80, 130]], [70, [20, 112, 134]], [80, [26, 138, 136]]];
/* Paints. Names that start with "e" shine by themselves and ignore the daylight. */
const PAINT = { ink: '141a2c', stone: 'b8b2a2', stoneD: '8c8678', stoneL: 'd8d2c0', rock: '6e7078', rockD: '4a4e5a', rockL: '94969c', red: 'c03a34', redD: '8a2830',
  white: 'eceae0', whiteD: 'b4b8bc', whiteDD: '848c98', maroon: '9a4a44', maroonD: '6a3036', maroonL: 'c06a58', road: '4a4c58', roadL: '7a7c86', brick: 'a8553c', brickD: '7c3c30',
  glass: '6fa6bc', glassD: '46748c', steel: 'c8d0d8', steelD: '8a96a4', green: '4f8a48', greenD: '2f5f3a', grass: '6a9a50', copper: '6aa890', wood: '8a6238', hull: '7a2e2c', hullD: '4a2428',
  black: '23262e', yellow: 'e8b830', orange: 'e07830', blue: '3a62b0', ice: 'dcecf4', iceD: 'a4c4d8', iceDD: '7396b4', skin: 'd8a078', bare: '6a5648', dark: '2e3444', foam: 'eef4f6',
  eWarm: 'ffd27a', eWarmD: 'c98a3c', eWhite: 'fff4d8', eRed: 'ff4438', eGreen: '58e070', eBlue: '6ab4ff', ePink: 'ff70b8', eDim: '6a5a50', eFlag: 'e8403a', eInk: '1c1620' };
const PNAMES = Object.keys(PAINT), PRGB = PNAMES.map(k => hex(PAINT[k]));

/* ---------- the scene ---------- */
function create(opts) {
  const seed = opts && typeof opts === 'object' && num(opts.seed, -4e9, 4e9) != null ? opts.seed | 0 : 1;
  const rare = opts && opts.rare;                         // 'monster' or 'duck': only for tests and pictures
  let W = 0, HH = 0, img = null, buf = null, sky = null, key = '', geo = null;
  let T = 0, visit = 0, visitId = 0, lastMs = null, flap = 0, drift = 0, iceDrift = 0, roll = 0;
  let P = {}, WT = null, L = {}, clouds = null, stars = null, capKey = '', cap = null, dec = null, decKey = '';
  const scene = { errors: 0, lastError: null, frame, model: (env, max) => model(env, max) };
  let clipB = 0, herClock = 0, herSeen = null, herFly = null, herAir = null;

  const px = (x, y, c) => { if (x >= 0 && x < W && y >= 0 && y < clipB) buf[y * W + x] = c; };
  function rect(x, y, w, h, c) {
    const x1 = Math.min(W, x + w), y1 = Math.min(clipB, y + h); x = Math.max(0, x); y = Math.max(0, y);
    for (; y < y1; y++) for (let i = y * W + x, e = y * W + x1; i < e; i++) buf[i] = c;
  }
  function blend(x, y, r, g, b, k) {
    if (x < 0 || x >= W || y < 0 || y >= clipB) return;
    const i = y * W + x, c = buf[i], q = 1 - k;
    buf[i] = (0xff000000 | ((c >> 16 & 255) * q + b * k) << 16 | ((c >> 8 & 255) * q + g * k) << 8 | ((c & 255) * q + r * k)) >>> 0;
  }
  function line(x0, y0, x1, y1, c) {
    const n = Math.max(1, Math.abs(x1 - x0), Math.abs(y1 - y0)) | 0;
    for (let i = 0; i <= n; i++) px(Math.round(lerp(x0, x1, i / n)), Math.round(lerp(y0, y1, i / n)), c);
  }
  function text(s, x, y, c, edge) {
    for (const ch of s) {
      const g = FONT[ch];
      if (g) for (let r = 0; r < 7; r++) for (let b = 0; b < 5; b++) if (g[r] >> (4 - b) & 1) {
        if (edge) { px(x + b + 1, y + r + 1, edge); }
        px(x + b, y + r, c);
      }
      x += 6;
    }
  }

  /* where everything stands; the river side is anchored left, the lake takes the extra width */
  function layout(w, h) {
    const by = h - 22, hy = Math.round(by * 0.51), R = by - hy, ox = clamp(Math.round((w - 240) * 0.1), 0, 26), yd = hy + Math.round(R * 0.38);
    const lx = Math.round(w < 300 ? w * 0.625 : w * 0.56);
    return { by, hy, R, ox, yd, yw: yd + 15, lx, ly: hy + 13, bw0: lx - 36, bw1: lx + 32, cribX: Math.round(w * 0.865), skyX0: ox + 62,
      cx: ox + 47, wheelX: ox + 41, wheelY: hy - 13, mastX: ox + 104 };
  }
  const azX = az => Math.round(geo.skyX0 + (az - 40) / 100 * (W - geo.skyX0));
  const altY = alt => geo.hy - (alt + 0.27) * (geo.hy - 14) / 50;   // where the upper edge of the disc stands

  function makeClouds() {
    clouds = [];
    for (let i = 0; i < 12; i++) {
      const n = 5 + (hash(seed, i, 1) * 4 | 0), w = 34 + (hash(seed, i, 2) * 42 | 0), top = new Int16Array(w), h0 = 6 + hash(seed, i, 3) * 6;
      for (let k = 0; k < n; k++) {
        const mid = 1 - Math.abs((k + .5) / n * 2 - 1), c = w * (0.1 + 0.8 * (k + .2 + hash(seed, i, 10 + k) * 0.6) / n), r = Math.min(c, w - c, w * .23, 3 + mid * h0 * (.55 + hash(seed, i, 20 + k) * .6));
        for (let x = 0; x < w; x++) { const d = r * r - (x - c) * (x - c); if (d > 0) top[x] = Math.max(top[x], Math.round(Math.sqrt(d) + mid * h0 * .45)); }
      }
      clouds.push({ w, top, x: hash(seed, i, 4), y: hash(seed, i, 5), v: 0.7 + hash(seed, i, 6) * 0.6 });
    }
    stars = [];
    for (let i = 0; i < 150; i++) stars.push([hash(seed, i, 71), hash(seed, i, 72), hash(seed, i, 73), hash(seed, i, 74)]);
  }

  /* colours and the still sky; only redone when the light, the weather or the size changes */
  function relight(m, fogStep) {
    const east = m.sun.az < 180, a = m.sun.alt, wx = m.wx, hy = geo.hy;
    let g = ramp(SKY_E, a), b = ramp(SKY_W, a), light = ramp(east ? LIGHT_E : LIGHT_W, a)[0];
    const moonUp = m.moon.alt > 0 && wx < 2 ? (1 - Math.abs(m.moon.phase * 2 - 1)) * clamp(m.moon.alt / 15, 0.3, 1) : 0;
    L.moonUp = moonUp;
    const dayK = clamp((a + 8) / 16, 0, 1);
    if (a < -4) light = mix(light, [.42, .47, .66], moonUp * 0.55 * clamp((-a - 4) / 6, 0, 1));
    const grey = [0, .45, .82, .8, .9, .95][wx], lum = lerp([24, 34, 36, 50, 38, 52][wx], [0, 176, 134, 186, 96, 192][wx], dayK), tint = [lerp(.82, 1, dayK), lerp(.92, 1.03, dayK), lerp(1.4, 1.1, dayK)];
    const greyTop = mul([lum * .8, lum * .84, lum * .92], tint), greyLow = mul([lum * 1.12, lum * 1.12, lum * 1.12], a < 6 && a > -7 && wx < 3 ? [1.12, .98, 1] : tint);
    const over = c => [mix(c[0], greyTop, grey), mix(c[1], mix(greyTop, greyLow, .5), grey), mix(c[2], greyLow, grey)];
    g = over(g); b = over(b); light = mul(light, Array(3).fill(lerp(1, [1, .92, .78, .9, .66, .88][wx], .35 + .65 * dayK)));
    L.light = light; L.low = b[2]; L.lowE = east ? g[2] : b[2]; L.top = b[0];
    const three = (c, t) => t < .55 ? mix(c[0], c[1], t / .55) : mix(c[1], c[2], (t - .55) / .45);
    const N = 15, G = 6, tab = [];
    for (let i = 0; i <= N + 1; i++) for (let j = 0; j <= G; j++) tab.push(pack(mix(three(b, Math.min(1, i / N)), three(g, Math.min(1, i / N)), east ? j / G : 0)));
    const sx = azX(clamp(m.sun.az, 40, 150)), reach = W * 0.75;
    for (let y = 0; y < hy + 14 && y < HH; y++) for (let x = 0; x < W; x++) {
      const d = BAYER[(y & 3) * 4 + (x & 3)], t = Math.min(1, y / (hy - 2));
      const i = Math.floor(Math.pow(t, 1.15) * N + d * .98), e = clamp(1.15 - Math.hypot(x - sx, (hy - y) * 1.5) / reach, 0, 1);
      sky[y * W + x] = tab[Math.min(N, i) * (G + 1) + Math.min(G, Math.floor(e * G + BAYER[(x & 3) * 4 + (y + 1 & 3)] * .98))];
    }
    const fogc = L.low, breathe = 0.86 + fogStep * 0.035; L.fogc = fogc;
    const haze = wx === 5 ? { far: 1, light: .8 * breathe, pier: .74 * breathe, bridge: .36 * breathe, near: .12 }
      : wx === 3 ? { far: .55, light: .28, pier: .3, bridge: .1, near: 0 } : wx === 2 || wx === 4 ? { far: .42, light: .16, pier: .2, bridge: .05, near: 0 } : { far: .26, light: .05, pier: .1, bridge: 0, near: 0 };
    L.haze = haze;
    for (const k in haze) {
      const t = P[k] = {}, z = haze[k];
      PNAMES.forEach((n, i) => { const glow = n[0] === 'e'; t[n] = pack(mix(glow ? PRGB[i] : n === 'foam' ? mul(PRGB[i], light.map((q, i) => Math.max(q, [.56, .62, .74][i]))) : mul(PRGB[i], light), fogc, glow ? z * .85 : z)); });
    }
    P.heron = null;                                        // the heron's paints follow the same light; mixed when it is next drawn
    // water: one row of 12 tones for every line below the horizon
    const base = mix(mul(ramp(WATER, m.colorTemp)[0], light), mul([92, 104, 116], light), [0, .15, .42, .3, .5, .3][wx]), R = geo.R;
    WT = new Uint32Array((R + 40) * 13); L.river = new Uint32Array(13);
    const deep = mul(base, [.5, .56, .66]), shine = mix(mix(base, L.low, .5), [255, 255, 255], .06 + .1 * dayK);
    const foam = mix(mul([240, 246, 248], light.map((q, i) => Math.max(q, [.42, .48, .6][i]))), L.low, .1); L.foam = foam;
    const tone = (lo, mid, hi, i) => i < 5 ? mix(lo, mid, i / 5) : mix(mid, hi, (i - 5) / 6);
    for (let r = 0; r < R + 40; r++) {
      const d = clamp(r / R, 0, 1), up = Math.pow(1 - d, 2.4) * (.62 - .2 * Math.min(1, m.rough / 3)), side = L.low;
      const lo = mix(deep, side, up * .9), mid = mix(base, side, up), hi = mix(shine, side, up * .8);
      const f = wx === 5 ? clamp((1.12 - d * 1.05) * breathe, .1, 1) : wx === 3 || wx === 2 || wx === 4 ? Math.pow(1 - d, 3) * .7 : 0;
      for (let i = 0; i < 12; i++) WT[r * 13 + i] = pack(mix(tone(lo, mid, hi, i), fogc, f));
      WT[r * 13 + 12] = pack(mix(foam, fogc, f));
    }
    const rb = mix(base, mul([44, 104, 84], light), .55), rf = haze.near + haze.bridge * .3;
    for (let i = 0; i < 12; i++) L.river[i] = pack(mix(tone(mul(rb, [.55, .6, .66]), rb, mix(rb, L.low, .5), i), fogc, rf));
    L.river[12] = pack(mix(foam, fogc, rf));
    // cloud paints
    const cb = wx === 0 ? 1 : wx === 1 ? .9 : wx === 4 ? .5 : wx === 2 ? .66 : .84;
    const face = a < -8 ? [70, 78, 112] : east && a < 8 ? [196, 150, 160] : a < 8 ? [232, 168, 178] : [250, 250, 250];
    const lit = a < -8 ? [104, 112, 148] : a < 8 ? east ? [255, 200, 146] : a < -1 ? [250, 160, 176] : [255, 204, 176] : [255, 255, 255];
    const nk = lerp(.55, 1, dayK), sm = c => mul(c, [cb * nk, cb * nk, cb * nk]);
    const body = mix(sm(face), L.low, a < 8 && a > -8 ? .3 : .12);
    L.cloud = [pack(sm(lit)), pack(body), pack(mix(body, mul(L.top, [.9, .9, .95]), .42))];
    const dk = wx === 4 ? .62 : wx === 2 ? .8 : .92; L.deck = [0, 1, 2, 3].map(j => { const c = mix(L.low, L.top, .3 + j * .2), q = dk - j * .07 + (j === 0 ? .1 : 0); return [pack(mul(c, [q, q, q])), pack(mul(c, [q * 1.14, q * 1.13, q * 1.12]))]; });
    L.dark = a < 1 || wx === 4 && a < 12 || wx === 5 && a < 6;      // lamps on
    L.star = clamp((-a - 6) / 9, 0, 1) * (1 - .6 * moonUp) * [1, .35, 0, 0, 0, 0][wx];
    L.rain = mix(L.low, [220, 232, 255], .45);
  }

  function drawStars() {
    if (L.star <= 0.03) return;
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i]; if (s[2] > L.star * 1.05) continue;
      const x = s[0] * W | 0, y = s[1] * (geo.hy - 8) | 0, tw = .5 + .5 * SN[(T * (90 + s[3] * 240) + i * 77 | 0) & 1023];
      const k = (.35 + .65 * (1 - s[2])) * (.55 + .45 * tw) * L.star;
      blend(x, y, s[3] > .8 ? 255 : 220, 228, s[3] < .2 ? 200 : 255, k);
      if (i < 6) { blend(x - 1, y, 200, 214, 255, k * .35); blend(x + 1, y, 200, 214, 255, k * .35); blend(x, y - 1, 200, 214, 255, k * .35); blend(x, y + 1, 200, 214, 255, k * .35); }
    }
  }
  /* The disc is drawn bigger than life, so its UPPER EDGE is what follows the true altitude: it breaks the horizon at the true minute. */
  function drawSun(m) {
    L.glint = null;
    const s = m.sun; if (s.az < 34 || s.az > 146 || s.alt < -0.27 || s.alt > 56 || m.wx > 1) return;
    const r = 8, x = azX(s.az), y = Math.round(altY(s.alt)) + r, low = clamp(1 - s.alt / 14, 0, 1), dim = m.wx === 1 ? .55 : 1;
    const core = mix([255, 252, 226], [255, 226, 130], low), rim = mix([255, 240, 170], [255, 132, 64], low);
    for (let dy = -20; dy <= 20; dy++) for (let dx = -20; dx <= 20; dx++) {
      const d = Math.sqrt(dx * dx + dy * dy), X = x + dx, Y = y + dy; if (Y > geo.hy + 12) continue;
      if (d <= r + .3) { const c = d > r - 1.2 ? rim : core; blend(X, Y, c[0], c[1], c[2], dim); }
      else if (d < 20 && (20 - d) / 12 * .8 * dim > BAYER[(Y & 3) * 4 + (X & 3)]) blend(X, Y, rim[0], rim[1], rim[2], .32);
    }
    if (s.alt < 32) L.glint = { x, c: core, rim, k: dim * clamp(1.15 - s.alt / 34, 0, 1) * clamp((s.alt + 1) / 2, .3, 1) };
  }
  function drawMoon(m) {
    const q = m.moon; if (q.az < 34 || q.az > 146 || q.alt < -0.27 || q.alt > 56 || m.wx > 1) return;
    const r = 7, x = azX(q.az), y = Math.round(altY(q.alt)) + r, day = clamp((m.sun.alt + 7) / 10, 0, 1), dim = (m.wx === 1 ? .6 : 1) * lerp(1, .55, day);
    const low = clamp(1 - q.alt / 12, 0, 1), c = mix([250, 246, 226], [255, 190, 110], low * (1 - day)), dk = mul(c, [.8, .8, .84]);
    const dA = m.sun.az - q.az, ang = Math.atan2(sind(dA) * cosd(m.sun.alt), cosd(q.alt) * sind(m.sun.alt) - sind(q.alt) * cosd(m.sun.alt) * cosd(dA));
    const ux = Math.sin(ang), uy = -Math.cos(ang), ct = Math.cos(q.phase * TAU), full = 1 - Math.abs(q.phase * 2 - 1);
    for (let dy = -16; dy <= 16; dy++) for (let dx = -16; dx <= 16; dx++) {
      const d2 = dx * dx + dy * dy, X = x + dx, Y = y + dy; if (Y > geo.hy + 12) continue;
      if (d2 <= r * r + 2) {
        const u = (dx * ux + dy * uy) / 7.2, v2 = clamp(1 - (d2 / 51.8 - u * u), 0, 1);
        if (u > Math.sqrt(v2) * ct) {
          const mare = (dx + 2) * (dx + 2) + (dy + 2) * (dy + 2) < 6 || (dx - 2) * (dx - 2) + (dy - 1) * (dy - 1) < 4 || dx === -1 && dy === 4 || dx === 0 && dy === 4;
          const e = mare ? dk : c; blend(X, Y, e[0], e[1], e[2], dim);
        } else if (day < .5) blend(X, Y, 60, 68, 104, .35);
      } else if (day < .6 && full > .35 && d2 < 256 && (16 - Math.sqrt(d2)) / 9 * .55 * full > BAYER[(Y & 3) * 4 + (X & 3)]) blend(X, Y, c[0], c[1], c[2], .14);
    }
    if (q.alt < 45 && day < .5 && full > .12 && !L.glint) L.glint = { x, c, rim: mul(c, [.75, .78, .9]), k: full * dim * clamp(1.2 - q.alt / 50, .2, 1) * .85 };
  }
  function drawDeck() {                                    // rain, snow and storms hang under a low ragged ceiling
    for (let j = 0; j < 4; j++) for (let x = 0; x < W; x++) {
      const q = x - drift * (1.1 - j * .15) + j * 211, e = Math.round(geo.hy * (.62 - j * .15) + SN[(q * 4.1) & 1023] * 5 + SN[(q * 11.7 + j * 90) & 1023] * 3 + Math.abs(SN[(q * 23) & 1023]) * 4), c = L.deck[j];
      for (let y = 0; y < e; y++) { const k = e - y; buf[y * W + x] = k < 3 || k < 9 && (9 - k) / 8 > BAYER[(y & 3) * 4 + (x & 3)] ? c[1] : c[0]; }
    }
  }
  function drawClouds(m) {
    const n = [3, 9, 0, 0, 0, 0][m.wx], span = W + 150, big = false; if (m.wx > 1 && m.wx < 5) drawDeck();
    for (let i = 0; i < n; i++) {
      const c = clouds[i], x0 = Math.floor((((c.x * span + drift * c.v) % span) + span) % span) - 75;
      const y0 = Math.round(big ? 12 + c.y * geo.hy * .42 : 32 + c.y * geo.hy * .34), S = big || m.wx === 1 && i % 3 === 0 ? 2 : 1;
      for (let j = 0; j < c.w * S; j++) {
        const X = x0 + j; if (X < 0 || X >= W) continue;
        const t = c.top[j / S | 0]; if (!t) continue; const e = j < 3 || j > c.w * S - 4 ? 1 : 0;
        for (let k = 0; k <= t; k++) {
          const Y = y0 - k; if (Y < 0) break;
          const rim = k >= t - 1 && t > 2, low = k <= 1 + (t > 6 ? 1 : 0) + ((X >> 1 & 1) & (k === 2 ? 1 : 0));
          px(X, Y, L.cloud[rim ? 0 : low ? 2 : 1]);
        }
        if (!e && t > 3) px(X, y0 + 1, L.cloud[2]);
      }
    }
    if (m.wx !== 4) return;                                // distant lightning: a soft glow inside one cloud and a thin bolt
    const slot = Math.floor(T / 7), at = 1 + hash(seed, slot, 31) * 4, q = T - slot * 7 - at;
    if (q < 0 || q > .9) return;
    const k = Math.sin(Math.min(1, q / .9 + .12) * Math.PI) * .42, X = geo.ox + 100 + hash(seed, slot, 32) * (W - geo.ox - 130) | 0, Y = geo.hy * .45 | 0;
    for (let dy = -16; dy <= 16; dy++) for (let dx = -34; dx <= 34; dx++) { const d = Math.hypot(dx / 34, dy / 16); if (d < 1) blend(X + dx, Y + dy, 214, 204, 255, k * (1 - d)); }
    if (q < .5) { let bx = X; for (let y = Y + 8; y < geo.hy; y++) { if (hash(seed, slot, y) > .5) bx += hash(slot, y, 5) > .5 ? 1 : -1; blend(bx, y, 236, 228, 255, .85 * (1 - q * 1.6)); } }
  }

  /* The lake: for every column, walk from the near edge to the horizon and let each swell hide what is behind it. */
  const amp = new Float32Array(800), kx1 = new Float32Array(800), z1 = new Float32Array(800), glW = new Float32Array(800);
  function drawWater(m) {
    const { hy, by, R, lx } = geo, ft = m.sea, calm = m.rough === 0, sx = m.windX, away = m.windZ > .5;
    const dir = away ? 1 : -1, cxw = W * .55, tt = T * (calm ? .5 : .8 + Math.min(1, ft / 8) * .55), stretch = calm ? 5 : 11 + ft;
    const far = R + Math.min(38, Math.ceil(ft * 2.4));
    for (let r = 0; r <= far; r++) {
      const d = r / R, near = away ? Math.max(.3, lerp(1, .35, d)) : 1;
      amp[r] = ft < 1 ? 0 : (ft * (ft > 5 ? 1.5 : 1.3) * Math.pow(d, .8) + (ft > 7 ? 1.1 : 0)) * near;
      z1[r] = Math.log(r + 9) * (calm ? 26 : 19 - Math.min(5, ft * .6)); kx1[r] = stretch / (r + 16);
      glW[r] = 3 + r * (.16 + .05 * Math.min(4, ft));
    }
    const con = calm ? 1.9 : 2.9 + Math.min(1.8, ft * .28), foamAt = ft < 2.6 ? 9 : ft < 5 ? 1.02 - (ft - 2.6) * .06 : Math.max(.58, .88 - (ft - 5) * .05);
    const gl = L.glint, gx = gl ? gl.x : 0, g1 = gl ? pack(gl.c) : 0, g2 = gl ? pack(gl.rim) : 0, gk = gl ? gl.k : 0, tick = T * 5 | 0;
    const near0 = by - 1;
    for (let x = 0; x < W; x++) {
      const X = x - cxw; let top = by;
      for (let r = far; r >= 0; r--) {
        const kx = kx1[r] * X, z = z1[r];
        const warp = SN[(kx * .37 + z * .5 + tt * .3) * K & 1023] * .9;
        const a = SN[(z - dir * tt * 2.2 - kx * sx * .36 + warp) * K & 1023];
        const b = SN[(z * 1.7 - dir * tt * 2.9 + kx * (.45 - sx * .3) + 2) * K & 1023];
        const c = SN[(z * 3.1 - dir * tt * 4.1 - kx * (1.9 + sx) + warp * 2) * K & 1023];
        const crest = a > 0 ? a * a : a * .55, v = crest * .78 + b * .26 + c * .14;
        let y = hy + r - Math.round(amp[r] * v); if (y >= top) continue; if (y < 0) y = 0;
        let i = 4.4 + v * con + c * .5 + (r < 10 ? 1 : 0); i = i < 0 ? 0 : i > 11 ? 11 : i | 0;
        const rb = r * 13; let col = WT[rb + i];
        if (v > foamAt && r > 3) {
          const lace = SN[(z * 7.3 + kx * 5.1 - dir * tt * 5) * K & 1023] + c * .7 + (v - foamAt) * 3.2;   // solid at the lip, lace below it
          if (lace > .35) col = WT[rb + 12]; else if (lace > -.5) col = WT[rb + 11];
        }
        else if (ft >= 5 && a < -.1 && a > -.62 && c > .8 && r > 24) col = WT[rb + 11];
        if (gk > 0) {
          const off = x > gx ? x - gx : gx - x, q = 1 - off / glW[r];
          if (q > 0 && v * .4 + c * .85 + b * .2 + q * 1.25 * gk > .95) col = q * gk + c * .4 > .75 ? g1 : g2;
        }
        for (let Y = top - 1, p = Y * W + x; Y >= y; Y--, p -= W) buf[p] = col;
        top = y;
      }
    }
  }
  /* On glassy water, things stand on their heads. */
  function reflect(x0, x1, base, tall, k) {
    for (let r = 0; r < tall; r++) {
      const wob = Math.round(SN[(T * 160 + r * 130) & 1023] * (r > 4 ? 1.2 : .5)); if ((r + (T * 2 | 0)) % 7 === 6) continue;
      const src = base - 1 - Math.round(r * 1.25), y = base + r; if (src < 0 || y >= clipB) break;
      for (let x = Math.max(1, x0); x < Math.min(W - 1, x1); x++) { const at = src * W + clamp(x + wob, 0, W - 1), c = buf[at]; if (src < geo.hy ? c === sky[at] : base - src > 14) continue; blend(x, y, c & 255, c >> 8 & 255, c >> 16 & 255, k * (1 - r / tall * .6)); }
    }
  }

  function drawShips(m) {
    m.ships.forEach((s, n) => {
      const p = P.far, k = clamp(Math.round(s.len * (W > 300 ? .25 : .21)), 18, 76), range = W + 2 * k, sp = s.still ? 0 : W / 400 * (1.3 + (s.sog == null ? 6 : s.sog) * .13) * (s.cog == null ? .6 : Math.max(.25, Math.abs(cosd(s.cog))));
      const go = (s.dir > 0 ? .6 + n * .3 : .14 + n * .3) * W + k * .6 + sp * visit, x0 = Math.floor(s.dir > 0 ? go % range - k : W - go % range), y = geo.hy + 1;
      const X = i => s.dir > 0 ? x0 + i : x0 + k - 1 - i;  // i runs from stern (0) to bow (k)
      const deckLit = L.dark; const R = (a, b, h0, h1, c) => { for (let i = a; i <= b; i++) for (let j = h0; j <= h1; j++) px(X(i), y - j, c); };
      const hull = s.type === 'tanker' ? p.black : p.hull;
      R(0, k - 1, 0, 4, hull); R(3, k - 5, 4, 4, s.type === 'tanker' ? p.red : p.maroonL); R(k - 4, k, 5, 5, hull); R(0, 5, 5, 5, hull); R(0, k - 1, 0, 0, p.hullD);
      if (s.type === 'classic') {
        R(k - 7, k - 3, 6, 7, p.white); R(k - 6, k - 4, 8, 9, p.white); R(k - 6, k - 4, 9, 9, p.dark); R(k - 5, k - 5, 10, 12, p.steelD);
        R(1, 7, 6, 7, p.white); R(2, 4, 8, 11, p.black); R(2, 4, 9, 9, p.red);
        for (let i = 11; i < k - 9; i += 3) R(i, i + 1, 5, 5, p.steelD);
      } else if (s.type === 'tanker') {
        R(1, 7, 5, 9, p.white); R(2, 7, 9, 9, p.dark); R(1, 2, 10, 12, p.orange); for (let i = 10; i < k - 5; i += 1) if (i % 5) R(i, i, 6, 6, p.steelD); R(k >> 1, k >> 1, 6, 9, p.steel);
      } else {
        R(1, 6, 5, 10, p.white); R(2, 6, 10, 10, p.dark); R(1, 2, 11, 13, p.blue); R(9, k - 12, 6, 6, p.steel); R(9, 9, 6, 9, p.steel); for (let i = 11; i < k - 7; i += 3) R(i, i + 1, 5, 5, p.steelD);
      }
      if (deckLit) { for (let i = 10; i < k - 9; i += 5) px(X(i), y - 6, p.eWarm); px(X(k - 5), y - 12, p.eWhite); px(X(3), y - 14, p.eWhite); R(3, 3, 7, 7, p.eWarm); R(6, 6, 6, 6, p.eWarm); if (s.type === 'classic') px(X(k - 5), y - 7, p.eWarm); px(X(k >> 1), y - 6, s.dir > 0 ? p.eGreen : p.eRed); }
      if (!s.still) {
        for (let q = 0; q < 6; q++) { const u = ((T * .35 + q / 6) % 1), sx = X(3) + Math.round((m.windX * m.blow * .35 - s.dir * 3) * u); blend(sx, y - 12 - Math.round(u * 5), 90, 92, 104, .4 * (1 - u) * (1 - L.haze.far)); }
        for (let q = 0; q < 5; q++) if ((q + (T * 4 | 0)) % 3) px(X(k + 1 - q), y + 1, WT[12 + 13 * 3]);
        for (let q = 1; q < 14; q++) if ((q * 7 + (T * 3 | 0)) % 4 === 0) px(X(-q), y + 1, WT[11 + 13 * 3]);
      }
    });
  }
  function drawCrib(m) {
    if (m.wx === 5) return;
    const p = P.far, x = geo.cribX, y = geo.hy + 3;
    rect(x - 9, y - 4, 19, 4, p.stoneD); rect(x - 9, y - 4, 19, 1, p.stoneL); rect(x - 9, y - 1, 19, 1, p.rockD);
    for (let i = -7; i < 9; i += 4) rect(x + i, y - 3, 1, 2, p.rockD);
    rect(x - 7, y - 9, 10, 5, p.brick); rect(x - 8, y - 10, 12, 1, p.redD); rect(x - 6, y - 11, 8, 1, p.redD); for (let i = -6; i < 3; i += 2) px(x + i, y - 7, L.dark ? p.eWarm : p.dark);
    line(x + 6, y - 5, x + 6, y - 16, p.steelD); line(x + 5, y - 5, x + 6, y - 14, p.steelD); line(x + 7, y - 5, x + 6, y - 14, p.steelD); rect(x + 5, y - 17, 3, 1, p.red);
    if (L.dark && T % 4 < 1.4) { rect(x + 5, y - 18, 3, 2, p.eRed); }
    if (m.ice) rect(x - 9, y - 4, 19, 2, p.ice);
    if (m.rough > 1) for (let i = -10; i < 12; i++) if (hash(i, T * 4 | 0, 3) > .45) px(x + i, y, WT[12 + 26]);
  }

  function drawPier(m) {
    const p = P.pier, o = geo.ox, y = geo.hy + 7, d = L.dark, win = d ? p.eWarm : p.glassD;
    // the wheel, behind the halls
    const wx = geo.wheelX, wy = geo.wheelY, r = 16, turn = T * .11;
    line(wx, wy, wx - 7, y - 2, p.steel); line(wx, wy, wx + 7, y - 2, p.steel); line(wx + 1, wy, wx + 8, y - 2, p.steelD);
    for (let i = 0; i < 12; i++) { const a = turn + i * TAU / 12, c = d ? [p.eBlue, p.ePink, p.eWhite][(i + (T * .4 | 0)) % 3] : p.steelD, n = r - 2;
      for (let q = 3; q < n; q += d ? 2 : 1) px(Math.round(wx + Math.cos(a) * q), Math.round(wy + Math.sin(a) * q), d ? (q % 4 === 3 ? c : p.steelD) : c); }
    for (let i = 0; i < 96; i++) { const a = i * TAU / 96, X = Math.round(wx + Math.cos(a) * r), Y = Math.round(wy + Math.sin(a) * r); px(X, Y, d ? ((i >> 2) + (T | 0)) % 6 ? p.eBlue : p.eWhite : p.steel); if (!d) px(Math.round(wx + Math.cos(a) * (r - 2)), Math.round(wy + Math.sin(a) * (r - 2)), p.whiteD); }
    for (let i = 0; i < 12; i++) { const a = turn + (i + .5) * TAU / 12, X = Math.round(wx + Math.cos(a) * r), Y = Math.round(wy + Math.sin(a) * r); rect(X - 1, Y, 3, 3, d ? p.blue : p.blue); px(X, Y + 1, d ? p.eWarm : p.white); }
    rect(wx - 1, wy - 1, 3, 3, d ? p.eWhite : p.red);
    // deck
    rect(0, y, o + 94, 3, p.stoneD); rect(0, y, o + 94, 1, p.stoneL); for (let x = 1; x < o + 94; x += 4) rect(x, y + 3, 1, 3, p.rockD); rect(0, y + 3, o + 94, 1, p.dark);
    // head house, two brick towers
    rect(0, y - 9, o + 14, 9, p.brick); for (const x of [o - 2, o + 9]) { rect(x, y - 17, 6, 17, p.brick); rect(x, y - 18, 6, 1, p.stoneL); rect(x + 1, y - 21, 4, 3, p.copper); px(x + 2, y - 22, p.copper); rect(x + 2, y - 15, 2, 3, win); rect(x + 5, y - 17, 1, 17, p.brickD); }
    for (let x = 1; x < o + 9; x += 3) { px(x, y - 6, win); px(x, y - 3, win); }
    // glass garden, arches of the long hall
    rect(o + 16, y - 6, 12, 6, d ? p.eWarmD : p.glass); rect(o + 17, y - 8, 10, 2, d ? p.eWarmD : p.glass); rect(o + 19, y - 9, 6, 1, p.white); for (let x = 16; x < 28; x += 3) rect(o + x, y - 6, 1, 6, p.white);
    rect(o + 50, y - 7, 26, 7, p.brick); rect(o + 50, y - 8, 26, 1, p.stoneL); for (let x = 52; x < 75; x += 4) { rect(o + x, y - 5, 2, 4, win); px(o + x + 2, y - 5, p.brickD); }
    // small rides and tents between
    rect(o + 30, y - 4, 5, 4, p.white); rect(o + 31, y - 5, 3, 1, p.blue); rect(o + 46, y - 3, 3, 3, p.yellow);
    // the ballroom at the end, with its dome and twin towers
    rect(o + 76, y - 8, 17, 8, p.brick); for (let q = 0; q < 6; q++) { const h = [6, 6, 5, 4, 3, 1][q]; rect(o + 85 - h, y - 9 - q, h * 2 - 1, 1, q === 5 ? p.stoneL : q % 2 ? p.glassD : p.copper); }
    for (const x of [76, 90]) { rect(o + x, y - 14, 3, 14, p.brickD); rect(o + x, y - 15, 3, 1, p.stoneL); px(o + x + 1, y - 17, p.copper); px(o + x + 1, y - 16, p.copper); }
    for (let x = 80; x < 90; x += 3) rect(o + x, y - 5, 2, 4, win);
    if (d) for (let x = 4; x < o + 94; x += 9) { px(x, y - 2, p.eWhite); px(x, y - 1, p.steelD); }
    if (m.ice) { for (let x = 0; x < o + 94; x++) { if (hash(x, 4, seed) > .3) px(x, y, p.ice); if (hash(x, 5, seed) > .6) px(x, y + 3, p.iceD); } }
    flag(o + 84, y - 21, 7, m, p, 'flag');
  }
  /* A flag that streams with the wind: sideways for north and south, short for winds along the line of sight. */
  function flag(x, y, len, m, p, kind) {
    rect(x, y, 1, kind === 'flag' ? 7 : 10, p.steelD);
    const s = clamp(m.blow / 22, 0, 1), dir = m.windX < -.05 ? -1 : 1, reach = Math.max(2, Math.round(len * Math.max(.45, Math.abs(m.windX)) * (.45 + .55 * s))), droop = (1 - s) * .9;
    for (let i = 1; i <= reach; i++) {
      const wave = SN[(flap - i * 110) & 1023] * (i / reach) * (.5 + s), Y = y + Math.round(i * droop + wave);
      if (kind === 'flag') { px(x + dir * i, Y, i < 3 ? p.blue : p.red); px(x + dir * i, Y + 1, i < 3 ? p.blue : p.white); px(x + dir * i, Y + 2, p.red); }
      else if (kind === 'pennant') { const h = Math.max(0, Math.round(4 * (1 - i / reach))); for (let q = -h; q <= h; q++) px(x + dir * i, Y + 4 + q, p.eFlag); }
      else for (let q = 0; q < 9; q++) px(x + dir * i, Y + q, i > reach * .3 && i < reach * .75 && q > 2 && q < 6 ? p.eInk : p.eFlag);
    }
  }

  function drawLighthouse(m) {
    const p = P.light, x = geo.lx, y = geo.ly, d = L.dark, ice = m.ice, b0 = geo.bw0, b1 = geo.bw1;
    for (let X = b0; X < b1; X++) {                        // the breakwater: big fitted stones
      const q = hash(X >> 2, 7, seed), h = 4 + (q > .6 ? 1 : 0) - (X < b0 + 2 || X > b1 - 3 ? 2 : 0);
      rect(X, y - h, 1, h + 2, (X & 3) === 0 ? p.rockD : p.rock); px(X, y - h, ice ? p.ice : p.rockL); if (ice) { px(X, y - h + 1, p.iceD); if (q > .4) px(X, y - h + 2, p.iceD); if (hash(X, 9, seed) > .5) px(X, y, p.ice); } px(X, y + 1, p.rockD);
    }
    const t = y - 5;
    rect(x - 13, t - 2, 27, 3, p.stone); rect(x - 13, t - 2, 27, 1, p.stoneL);
    // boathouse and fog-signal house, red roofs
    for (const [a, w] of [[-12, 9], [5, 8]]) { rect(x + a, t - 9, w, 7, p.white); rect(x + a + w - 2, t - 9, 2, 7, p.whiteD); for (let q = 0; q < 4; q++) rect(x + a - 1 + q, t - 10 - q, w + 2 - q * 2, 1, ice && q > 1 ? p.ice : q ? p.red : p.redD); rect(x + a + 2, t - 7, 2, 3, d ? p.eWarm : p.dark); if (w > 8) rect(x + a + 5, t - 6, 2, 4, p.redD); }
    // the tower
    for (let q = 0; q < 24; q++) { const w = q < 5 ? 4 : q < 14 ? 3.5 : 3, l = Math.ceil(x - w), r = Math.floor(x + w); rect(l, t - 2 - q, r - l + 1, 1, p.white); rect(r - 1, t - 2 - q, 2, 1, p.whiteD); }
    rect(x - 1, t - 8, 2, 3, d ? p.eWarm : p.dark); rect(x - 1, t - 15, 2, 3, d ? p.eWarm : p.dark); rect(x - 1, t - 21, 2, 2, p.dark);
    rect(x - 4, t - 26, 9, 1, p.dark); rect(x - 4, t - 28, 1, 2, p.dark); rect(x + 4, t - 28, 1, 2, p.dark); rect(x - 2, t - 31, 5, 5, d ? p.eWarm : p.glass); px(x - 2, t - 29, p.dark); px(x + 2, t - 29, p.dark); rect(x - 3, t - 32, 7, 1, p.redD); rect(x - 2, t - 33, 5, 1, p.red); rect(x - 1, t - 34, 3, 1, p.red); px(x, t - 35, p.dark);
    if (ice) { rect(x - 4, t - 26, 9, 1, p.ice); for (let q = -13; q < 14; q++) { const h = hash(q, 11, seed) * 5 | 0; for (let j = 0; j < h; j++) px(x + q, t - 2 + j, j < h - 1 ? p.ice : p.iceD); } for (let q = -3; q < 4; q++) for (let j = 0; j < 14; j++) if (hash(q, j, seed + 3) > .62) px(x + q, t - 4 - j, p.iceD); for (let q = -4; q < 5; q++) if (hash(q, 13, seed) > .4) rect(x + q, t - 25, 1, 1 + (hash(q, 14, seed) * 3 | 0), p.ice); }
    if (m.keeper) {                                        // surprise: at midnight someone is up there, waving
      rect(x - 2, t - 17, 5, 6, p.eWarm); rect(x - 1, t - 14, 2, 3, p.eInk); px(x - 1, t - 15, p.eInk); px(x, t - 15, p.eInk); const up = (T * 3 | 0) % 2; px(x + 1, t - 14 - up, p.eInk); px(x + 2, t - 15 - up, p.eInk);
    }
    flag(x + 16, t - 13, 9, m, p, 'flag');
    L.lamp = { x, y: t - 29 };
  }
  function drawBeam(m) {
    if (!L.dark) return;
    const { x, y } = L.lamp, a = T * .75, c = Math.cos(a), s = Math.sin(a), dir = c > 0 ? 1 : -1, len = Math.abs(c) * W * .42, k = (m.wx > 1 ? .34 : .24) * (.45 + .55 * Math.abs(c)) * (m.sun.alt > -4 ? .5 : 1);
    for (let i = 5; i < len; i++) { const h = 1 + i * .085, f = k * (1 - i / len); for (let q = -h | 0; q <= h; q++) { const X = x + dir * i, Y = y + q + (i * .04 | 0); if (f * 3.2 > BAYER[(Y & 3) * 4 + (X & 3)]) blend(X, Y, 255, 236, 180, Math.min(.5, f + .06)); } }
    if (s > .8) { const g = (s - .8) * 4; for (const [i, j, z] of [[0, 0, 1], [1, 0, .8], [-1, 0, .8], [0, 1, .8], [0, -1, .8], [2, 0, .5], [-2, 0, .5], [3, 0, .4], [-3, 0, .4], [4, 0, .25], [-4, 0, .25], [0, 2, .5], [0, -2, .5], [0, 3, .3], [0, -3, .3]]) blend(x + i, y + j, 255, 248, 220, Math.min(1, z * g)); }
  }
  /* Breakers: every site bursts in its own time; the drops follow real arcs and lean with the wind. */
  function drawSpray(m) {
    const p = P.light, ft = m.sea, y = geo.ly, n = geo.bw1 - geo.bw0;
    if (m.rough >= 2) for (let X = geo.bw0 - 2; X < geo.bw1 + 2; X++) { const f = SN[(X * 60 + T * 260) & 1023]; if (f > -.2 && hash(X, T * 5 | 0, 6) > .3) { px(X, y + 1, p.foam); if (ft > 5) px(X, y - (f > .5 ? 1 : 0), p.foam); } }
    if (ft < 5) return;
    const sites = ft >= 8 ? 8 : 5, tall = ft >= 8 ? 30 + Math.min(22, (ft - 8) * 5) : 9 + (ft - 5) * 4;
    for (let j = 0; j < sites; j++) {
      const per = 2.6 + hash(seed, j, 51) * 1.8, c = T / per + hash(seed, j, 52), cyc = Math.floor(c), age = (c - cyc) * per; if (age > 2) continue;
      const X0 = geo.bw0 + 4 + ((j + hash(seed, j, cyc + 60) * .9) / sites) * (n - 8), H0 = tall * (.55 + .45 * hash(cyc, j, 53)), g = 2 * H0 / .81, v0 = g * .9, cnt = ft >= 8 ? 150 : 60;
      const sheet = Math.floor(Math.sin(Math.min(1, age / 1.15) * Math.PI) * H0 * .72 + .01), f0 = p.foam;
      for (let k = 0; k < sheet; k++) { const z = k / sheet, wd = (2.5 + tall * .16) * (1 - z * .55) + SN[(k * 190 + cyc * 77) & 1023] * 1.4, lean = m.windX * m.blow * .003 * k * (1 + age);
        for (let i = -wd | 0; i <= wd; i++) if (hash(i, k, cyc * 9 + (T * 9 | 0)) > z * .75 + .05) blend(Math.round(X0 + lean + i), y - 4 - k, f0 & 255, f0 >> 8 & 255, f0 >> 16 & 255, .85 - z * .35); }
      for (let i = 0; i < cnt; i++) {
        const u = hash(i, j, cyc), v = hash(i, j + 40, cyc), vy = v0 * Math.sqrt(.06 + .94 * u), late = (1 - u) * .15, q = age - late; if (q < 0) continue;
        const Y = y - 4 - vy * q + g * q * q / 2; if (Y > y + 1) continue;
        const X = X0 + (v - .5) * (7 + 22 * q) * (tall / 34 + .35) + m.windX * m.blow * .34 * q * q; const k = u > .35 || q < .5 ? .92 : .55;
        const xx = Math.round(X), yy = Math.round(Y), f = p.foam; blend(xx, yy, f & 255, f >> 8 & 255, f >> 16 & 255, k); if (u < .55) blend(xx + 1, yy, f & 255, f >> 8 & 255, f >> 16 & 255, k * .7); if (q < .7) blend(xx, yy + 1, f & 255, f >> 8 & 255, f >> 16 & 255, k * .7);
      }
    }
  }

  function drawIce(m) {
    if (!m.ice) return;
    const { hy, R, ox } = geo, p = P.near, n = Math.round(W * .36);
    for (let i = 0; i < n; i++) {
      const d = Math.pow(i / n, .72), r = 26 + d * (R - 24), s = r / R, h = hash(seed, i, 81), rx = (3 + hash(seed, i, 82) * 6) * (.35 + s), ry = Math.max(1, rx * .34);
      const span = W + 60, X = (((h * span + iceDrift * s) % span) + span) % span - 30, Y = hy + r + SN[(T * 110 + i * 97) & 1023] * (.4 + amp[r | 0] * .4), xi = Math.round(X), yi = Math.round(Y);
      for (let y = -Math.ceil(ry); y <= Math.ceil(ry); y++) {
        const q = 1 - y * y / ((ry + .4) * (ry + .4)); if (q <= 0) continue; const hw = Math.round(rx * Math.sqrt(q));
        const inner = Math.abs(y) < ry - .6; for (let x = -hw; x <= hw; x++) px(xi + x, yi + y, inner && x > -hw + 1 && x < hw - 1 ? p.iceD : p.ice);
      }
      for (let x = -rx * .7 | 0; x <= rx * .7; x++) px(xi + x, yi + Math.ceil(ry) + 1, p.iceDD);
    }
  }

  function drawRiver(m) {
    const { ox, yw, by, cx } = geo, p = P.near, d = L.dark, RV = L.river, t = T, flow = 1 + Math.min(3, m.rough) * .5;
    const y0 = yw - 1;
    for (let y = y0; y < by; y++) {
      const k = (y - y0) / (by - y0), xl = Math.round(lerp(ox + 13, ox - 6, k)), xr = Math.round(lerp(ox + 81, ox + 88, k)), z = Math.log(y - y0 + 12) * 16;
      for (let x = Math.max(0, xl); x < xr; x++) {
        const X = (x - cx) * 9 / (y - y0 + 22), a = SN[(z + t * 1.1 + SN[(X * 1.3 + t * .3) * K & 1023]) * K & 1023], b = SN[(z * 2.3 - t * 1.6 + X * 2.4) * K & 1023];
        if (y - y0 < 9 && (y - y0 + 1) / 10 < BAYER[(y & 3) * 4 + (x & 3)]) continue;   // lake water and river water mingle
        let i = 4 + a * 1.2 * flow + b * 1.1; i = i < 0 ? 0 : i > 10 ? 10 : i | 0; buf[y * W + x] = RV[i];
      }
      if (d) for (let q = 0; q < 5; q++) {                 // the city behind the viewer, broken up in the river
        const lx = ox + 14 + q * 15 + (hash(q, 21, seed) * 8 | 0), s = SN[(y * 210 + t * 300 + q * 333) & 1023]; if (s > .15 && k > .15) { const X = lx + Math.round(s * 2); blend(X, y, 255, q & 1 ? 200 : 170, q & 1 ? 120 : 90, .5 * k); if (s > .6) blend(X + 1, y, 255, 200, 120, .35 * k); }
      }
      // banks: left wall and the south quay with its road
      for (let x = 0; x < xl; x++) px(x, y, x > xl - 2 ? p.stoneL : x > xl - 4 ? p.stoneD : m.ice || m.wx === 3 ? (x + y) % 5 ? p.ice : p.iceD : (x + y) % 5 ? p.greenD : p.green);
      const xe = Math.round(lerp(ox + 98, ox + 116, k)); if (xe < 0) continue;
      rect(xr, y, xe - xr, 1, p.stone); rect(xr, y, 2, 1, (y & 3) ? p.stoneD : p.rockD); rect(xe - 2, y, 2, 1, p.stoneD); px(xe, y, p.rockD);
      const r0 = Math.round(lerp(ox + 86, ox + 94, k)), rw = Math.round(lerp(6, 11, k)); rect(r0, y, rw, 1, p.road); if ((y + (k * 3 | 0)) % 5 < 2) px(r0 + (rw >> 1), y, p.yellow);
      if (m.ice && hash(y, 31, seed) > .3) { px(xe, y, p.ice); px(xe - 1, y, p.ice); px(xr, y, p.iceD); }
      if (m.rough > 1 && hash(y, T * 3 | 0, 7) > .5) px(xe + 1, y, WT[12 + 13 * Math.min(geo.R, y - geo.hy)]);
    }
  }
  function drawQuayLife(m, stop) {
    const { ox, yw, by } = geo, p = P.near, d = L.dark;
    for (let q = 0; q < 3; q++) {                          // lamp posts
      const k = [.18, .5, .88][q], y = Math.round(lerp(yw, by, k)), x = Math.round(lerp(ox + 84, ox + 91, k)), h = Math.round(lerp(8, 14, k)); rect(x, y - h, 1, h, p.dark); rect(x - 1, y - h - 1, 3, 2, d ? p.eWarm : p.white); if (d) for (let i = -4; i < 5; i++) for (let j = -4; j < 5; j++) if (i * i + j * j < 18) blend(x + i, y - h + j, 255, 210, 122, .13);
    }
    const cold = m.ice || m.wx === 3, bare = cold || m.local.m < 4 || m.local.m > 10, fall = m.local.m === 10;
    for (let q = 0; q < 5; q++) {                          // trees on the near bank, dressed for the season
      const k = [.16, .36, .5, .72, .98][q], y = Math.round(lerp(yw, by, k)), x = Math.round(lerp(ox + 13, ox - 6, k)) - [9, 19, 8, 17, 8][q], z = Math.round(4 + k * 3); if (x < -4) continue;
      rect(x, y - z, 1 + (k > .6 ? 1 : 0), z, p.wood);
      if (bare) { for (const [i, j] of [[-1, 1], [-2, 2], [-3, 3], [1, 1], [2, 2], [3, 3], [0, 1], [0, 2], [0, 3], [-1, 3], [1, 4]]) px(x + i, y - z - j, cold && j > 2 ? p.ice : p.bare); }
      else for (let j = -z; j <= z; j++) for (let i = -z; i <= z; i++) if (i * i + j * j * 1.2 < z * z - 2) px(x + i, y - z * 2 + 1 + j, i + j < -z * .5 ? (fall ? p.yellow : p.grass) : i + j > z * .4 ? (fall ? p.redD : p.greenD) : fall ? p.orange : p.green);
    }
    for (let i = 0; i < 4; i++) {                          // cars on the quay road, growing as they come near
      const u = ((T * .11 + i * .25 + hash(seed, i, 91) * .1) % 1), dn = i & 1, k = dn ? u : 1 - u, y = Math.round(lerp(yw + 2, by + 4, k)), r0 = lerp(ox + 86, ox + 94, k), rw = lerp(6, 11, k), w = Math.round(lerp(2, 4, k)), x = Math.round(r0 + rw * (dn ? .06 : .54));
      rect(x, y - w, w, w, [p.red, p.blue, p.white, p.yellow][i]); rect(x, y - w, w, 1, p.dark);
      if (d) { const c = dn ? p.eWhite : p.eRed; px(x, y - 1, c); px(x + w - 1, y - 1, c); if (dn) { blend(x, y, 255, 240, 200, .5); blend(x + w - 1, y, 255, 240, 200, .5); } }
    }
    if (!d && m.rough < 3 && m.wx < 2 && !m.ice) {                   // someone fishing off the quay
      const k = .62, x = Math.round(lerp(ox + 98, ox + 116, k)) - 3, y = Math.round(lerp(yw, by, k)); rect(x, y - 5, 2, 3, p.blue); rect(x, y - 7, 2, 2, p.skin); rect(x, y - 8, 2, 1, p.red); rect(x, y - 2, 2, 2, p.dark); line(x + 2, y - 5, x + 9, y - 10, p.wood); const b = Math.round(SN[(T * 170) & 1023]); line(x + 9, y - 9, x + 11, y + b, p.whiteD); px(x + 11, y + 1 + b, p.red);
    }
  }
  function drawMast(m) {
    const p = P.near, x = geo.mastX, y = geo.by - 9, top = y - 52; if (!m.flags) return;
    rect(x, top, 2, 52, p.whiteD); rect(x + 1, top, 1, 52, p.steelD); rect(x - 5, top + 5, 12, 1, p.steelD); rect(x - 2, y - 1, 6, 3, p.stoneD); px(x, top - 1, p.yellow);
    if (m.flags !== 'other') {
      const list = m.flags === 'storm' ? ['square'] : m.flags === 'gale' ? ['pennant', 'pennant'] : ['pennant'];
      list.forEach((k, i) => flag(m.windX < -.05 ? x : x + 1, top + 7 + i * 11, 17, m, p, k));
    }
    if (L.dark) {                                          // the old night signals: small craft red over white, gale white over red, storm red over red
      const c = { small: [p.eRed, p.eWhite], gale: [p.eWhite, p.eRed], storm: [p.eRed, p.eRed], other: [p.eWarm] }[m.flags]; c.forEach((q, i) => { rect(x - 1, top - 1 + i * 4, 4, 3, q); });
    } else if (m.flags === 'other') rect(x - 1, top - 2, 4, 3, T % 2 < 1.2 ? p.eWarm : p.eWarmD);
  }

  /* ---- the bridge ---- */
  const LIFT = 30;
  function liftState(m) {                                  // seconds into the lift, or -1
    if (!m.lift) return -1; const every = m.lift.demo ? 45 : 240, q = visit < 8 ? -1 : (visit - 8) % every; return q >= 0 && q < LIFT ? q : -1;
  }
  const ease = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
  const openness = q => q < 0 ? 0 : q < 23 ? ease((q - 2) / 5) : 1 - ease((q - 23) / 5.5);
  function drawBridge(m, q) {
    const p = P.bridge, { ox, yd, yw } = geo, d = L.dark, open = openness(q), ang = open * 1.2, ca = Math.cos(ang), sa = Math.sin(ang), len = 34;
    for (const side of [1, -1]) {
      const X0 = side > 0 ? ox + 13 : ox + 80, at = (s, z) => [Math.round(X0 + side * (s * ca + z * sa)), Math.round(yd - s * sa + z * ca)];
      const step = open ? .5 : 1;
      for (let s = 0; s < len; s += step) {
        const dep = 5 + Math.round(5 * Math.pow(1 - s / len, 2)), si = Math.floor(s);
        for (let z = -2; z <= dep; z += step) {
          const zi = Math.floor(z); let c;
          if (zi === -2) c = si % 3 === 0 ? p.maroonL : 0; else if (zi === -1) c = p.maroonL; else if (zi === 0) c = p.road; else if (zi === 1) c = p.maroonL; else if (zi === dep) c = p.maroonD;
          else c = (si + zi) % 6 === 0 || (si - zi + 60) % 6 === 0 ? p.maroon : si % 6 === 0 ? p.maroon : zi === 2 ? p.maroonD : open ? 0 : p.ink;
          if (c) { const t = at(s, z); px(t[0], t[1], c); }
        }
        if (d && si % 8 === 4 && s === si) { const t = at(s, -3); px(t[0], t[1], p.eWarm); }
      }
      if (d) { const t = at(len - 1, -3); px(t[0], t[1], open > 0 ? p.eRed : p.eGreen); }
    }
    if (ox > 1) {                                          // the approach on wide screens: the road comes in over arches
      rect(0, yd - 1, ox, 1, p.stoneL); rect(0, yd, ox, 2, p.road); rect(0, yd + 2, ox, 3, p.stone); rect(0, yd + 5, ox, yw + 1 - yd - 5, p.stoneD);
      for (let x = ox - 10; x > -9; x -= 10) { rect(x + 1, yd + 8, 6, yw - yd - 7, p.dark); rect(x + 2, yd + 7, 4, 1, p.dark); }
    }
    traffic(m);
    // bridge houses: limestone with a set-back top
    for (const x of [ox - 1, ox + 80]) {
      const y = yd - 20, b = yw + 3; rect(x, y + 4, 14, b - y - 4, p.stone); rect(x + 10, y + 4, 4, b - y - 4, p.stoneD); rect(x - 1, y + 4, 16, 1, p.stoneL); rect(x + 2, y, 10, 4, p.stone); rect(x + 9, y, 3, 4, p.stoneD); rect(x + 1, y, 12, 1, p.stoneL); rect(x + 4, y - 2, 6, 2, p.stoneL);
      rect(x + 3, y + 7, 2, 5, d ? p.eWarm : p.glassD); rect(x + 7, y + 7, 2, 5, d ? p.eWarm : p.glassD); rect(x + 3, y + 15, 6, 8, p.stoneL); rect(x + 5, y + 16, 2, 6, p.stoneD); px(x + 4, y + 18, p.stoneD); px(x + 7, y + 17, p.stoneD); rect(x - 1, b - 4, 16, 4, p.stoneD); rect(x - 1, b - 4, 16, 1, p.stoneL); if (m.ice) rect(x - 1, b - 2, 16, 2, p.ice);
      const red = q >= 0; rect(x + 6, y - 5, 2, 3, p.dark); px(x + 6, y - 5, red && (T * 1.5 | 0) % 2 ? p.eRed : red ? p.redD : p.eGreen); px(x + 7, y - 5, red && !((T * 1.5 | 0) % 2) ? p.eRed : red ? p.redD : p.eGreen);
    }
  }
  function traffic(m) {                                    // nobody drives onto a bridge that is about to open
    const p = P.bridge, y = geo.yd - 1, x0 = -9, x1 = geo.ox + 86, dur = 4.6, now = visit, every = m.lift ? (m.lift.demo ? 45 : 240) : 0;
    for (let lane = 0; lane < 2; lane++) for (let k = Math.floor((now - dur) / 1.25) - 1; k <= now / 1.25; k++) {
      const s = k * 1.25 + hash(k, lane, seed) * .8, u = (now - s) / dur; if (u < 0 || u > 1 || hash(k, lane + 5, seed) < .28) continue;
      if (every) { const z = s - 8 < -4 ? -1 : ((s - 8) % every + every) % every; if (z >= 0 && (z > every - 4 || z < LIFT - 1.4)) continue; }
      const dir = lane ? 1 : -1, X = Math.round(lane ? lerp(x0, x1, u) : lerp(x1, x0, u)), Y = y - (lane ? 0 : 1), bus = hash(k, lane + 9, seed) > .86, w = bus ? 7 : 4;
      const c = bus ? p.white : [p.red, p.blue, p.white, p.yellow, p.steelD][hash(k, lane + 7, seed) * 5 | 0]; rect(X, Y - 1, w, 2, c); rect(X + 1, Y - (bus ? 3 : 2), w - 2, bus ? 2 : 1, bus ? p.blue : p.dark);
      if (L.dark) { px(dir > 0 ? X + w : X - 1, Y, p.eWhite); blend(dir > 0 ? X + w + 1 : X - 2, Y, 255, 240, 190, .5); px(dir > 0 ? X : X + w - 1, Y, p.eRed); }
    }
  }
  /* The parade: bare masts, engines on. u runs from the river (0) to the lake (1). */
  function drawBoats(m, q, beyond) {
    if (q < 0) return;
    const { cx, by, yw, ly, bw0 } = geo, way = [[0, cx - 4, by + 16], [.42, cx, yw + 1], [.56, cx + 4, yw - 12], [.8, (cx + bw0) / 2 + 16, ly + 5], [1, bw0 + 12, ly - 1]];
    for (let j = 0; j < 4; j++) {
      const i = beyond ? 3 - j : j, v = (q - 2.6 - i * 2.35) / 14; if (v < 0 || v > 1) continue;
      const u = m.lift.dir === 'in' ? 1 - v : v, past = u > .43; if (past !== beyond) continue;
      let k = 1; while (k < way.length - 1 && way[k][0] < u) k++;
      const a = way[k - 1], b = way[k], f = (u - a[0]) / (b[0] - a[0]), x = Math.round(lerp(a[1], b[1], f) + (u < .4 ? SN[(i * 300) & 1023] * 5 : 0)), y = Math.round(lerp(a[2], b[2], f) + (SN[(T * 330 + i * 200) & 1023] > .5 ? 1 : 0));
      boat(x, y, clamp((y - geo.hy) / (by - geo.hy), .1, 1.1), u > .56, i, past ? P.bridge : P.near, m.lift.dir === 'in' ? -1 : 1);
    }
  }
  function boat(x, y, s, side, i, p, dir) {
    const mast = Math.round(9 + 34 * s), hw = Math.max(2, Math.round((side ? 6 : 5.4) * s + 1.4)), hh = Math.max(2, Math.round(5 * s + .5)), col = [p.white, p.blue, p.white, p.redD][i], tr = [p.blue, p.white, p.redD, p.white][i];
    for (let r = 0; r < hh; r++) { const w = side ? hw + 1 - (r > hh / 2 ? 1 : 0) : hw - Math.round(r * r / hh * .6); rect(x - w, y - hh + r, w * 2 + 1, 1, r === 0 ? tr : r === hh - 1 ? p.dark : col); }
    const cw = Math.max(1, Math.round(hw * .55)), ch = Math.max(1, Math.round(3 * s)); rect(x - cw, y - hh - ch, cw * 2 + 1, ch, p.whiteD); if (s > .5) { rect(x - cw + 1, y - hh - ch + 1, cw * 2 - 1, 1, p.dark); }
    const mx = side ? x + dir : x; rect(mx, y - hh - mast, 1, mast, p.steel); if (s > .45) rect(mx + 1, y - hh - mast + 2, 1, mast - 4, p.steelD); const sp = Math.max(1, Math.round(4 * s)); rect(mx - sp, y - hh - Math.round(mast * .62), sp * 2 + 1, 1, p.steel);
    if (side) { rect(dir > 0 ? mx - Math.round(6 * s) - 1 : mx + 1, y - hh - ch - 1, Math.round(6 * s) + 1, 1, p.blue); line(mx, y - hh - mast, mx + dir * (hw + 1), y - hh, p.steelD); }
    else if (s > .45) { rect(x - 1, y - hh - ch - 3, 3, 2, p.blue); rect(x + 2, y - hh - ch - 2, 2, 2, [p.yellow, p.orange, p.red, p.yellow][i]); px(x + 2, y - hh - ch - 3, p.skin); px(x + 3, y - hh - ch - 3, p.skin); }
    if (L.dark) { px(mx, y - hh - mast - 1, p.eWhite); px(x - hw, y - hh, dir > 0 ? p.eRed : p.eGreen); px(x + hw, y - hh, dir > 0 ? p.eGreen : p.eRed); }
    for (let k = -hw - 2; k <= hw + 2; k++) if (hash(k, T * 6 | 0, i) > .45) px(x + k, y, L.river[12]);
    if (dir > 0 && !side) for (let r = 1; r < 9 * s; r++) for (let k = -r; k <= r; k++) if (hash(k + r * 9, T * 5 | 0, i) > .75) px(x + k, y + r, L.river[11]);
  }

  /* ---- company ---- */
  function drawLife(m) {
    const p = P.bridge, { hy, R, ox } = geo;
    if (m.gulls) for (let i = 0; i < 5; i++) {
      const u = T * (.02 + i * .004) + hash(seed, i, 101), X = Math.round(ox + 60 + (((u * W * 1.2 * (i & 1 ? 1 : -1)) % (W + 40)) + W + 40) % (W + 40) - 40), Y = Math.round(hy * (.4 + .12 * i) + SN[(T * 60 + i * 200) & 1023] * 6), f = (T * 3.2 + i * .4) % 3, c = i > 2 ? p.whiteD : p.white, up = f < 1 ? -1 : f < 2 ? 0 : 1;
      if (f > 2.6 || i > 2 && (T * .2 + i | 0) % 2) { rect(X - 2, Y, 5, 1, c); } else { px(X - 3, Y + up, c); px(X - 2, Y + up, c); px(X - 1, Y, c); px(X, Y, p.whiteD); px(X + 1, Y, c); px(X + 2, Y + up, c); px(X + 3, Y + up, c); }
    }
    if (m.geese && visit % 90 < 34) {
      const X = m.geese > 0 ? ox + 60 + visit % 90 * (W / 26) : W + 20 - visit % 90 * (W / 26), Y = 34;
      for (let i = -4; i < 5; i++) { const a = Math.abs(i), x = Math.round(X - m.geese * a * 6), y = Y + i * 3 + Math.round(SN[(T * 90 + a * 80) & 1023]), up = (T * 4 + a * .5 | 0) % 2; rect(x - 1, y, 3, 1, p.dark); px(x, y - (up ? 1 : -1), p.bare); px(x + m.geese * 2, y, p.ink); }
    }
    if (m.smallBoat) {
      const kay = m.local.d % 2, x = Math.round(W * (kay ? .5 : .72) + SN[(T * 9) & 1023] * 14) + (W < 300 ? 14 : 0), y = hy + Math.round(R * (kay ? .62 : .42)) + (SN[(T * 200) & 1023] > .3 ? 1 : 0);
      if (kay) { rect(x - 9, y, 19, 1, p.orange); rect(x - 7, y + 1, 15, 1, p.red); rect(x - 1, y - 4, 3, 4, p.yellow); rect(x - 1, y - 6, 3, 2, p.skin); rect(x - 1, y - 7, 3, 1, p.blue); const s = SN[(T * 260) & 1023]; line(x - 6, Math.round(y - 2 - s * 3), x + 7, Math.round(y - 2 + s * 3), p.wood); }
      else { rect(x - 9, y - 2, 19, 2, p.white); rect(x - 7, y, 15, 1, p.blue); rect(x + 10, y - 3, 1, 1, p.white); rect(x, y - 7, 6, 5, p.white); rect(x + 1, y - 6, 5, 2, p.glassD); rect(x - 1, y - 8, 8, 1, p.whiteD); rect(x - 6, y - 5, 2, 3, p.orange); rect(x - 6, y - 7, 2, 2, p.skin); line(x - 7, y - 4, x - 14, y - 8, p.wood); line(x - 14, y - 8, x - 16, y + 1, p.whiteD); rect(x - 9, y - 7, 1, 5, p.steelD); }
      for (let k = -10; k < 12; k++) if ((k * 5 + (T * 3 | 0)) % 3) px(x + k, y + 2, WT[13 * (y - hy) + 9]);
    }
  }
  /* Surprises: decided once per visit from the seed and the hour, so they stay rare. */
  function drawRare(m) {
    if (m.demo) return;
    const p = P.light, { hy, R, by, cx, yw } = geo;
    if (roll < .04 && visit > 14 && visit < 25 && m.wx !== 5 && m.rough < 3) {
      const q = Math.min((visit - 14) / 2, (25 - visit) / 2, 1), x = Math.round(W * .76 + (visit - 14) * 1.2), base = hy + Math.round(R * .16), up = Math.round(12 * ease(q)), c = p.greenD, l = p.green;
      const dot = (X, h, C) => { const Y = base + 12 - up - h; if (Y <= base) px(X, Y, C); };
      for (let h = 0; h < 12; h++) { dot(x + 12, h, c); dot(x + 13, h, l); } for (let X = 12; X < 18; X++) { dot(x + X, 12, c); dot(x + X, 11, X > 15 ? c : l); } dot(x + 15, 12, L.dark ? p.eWarm : p.white);
      for (let n = 0; n < 3; n++) for (let X = -4; X < 5; X++) for (let h = 0; h < 7 - Math.abs(X) * 1.1 - n; h++) dot(x + 3 - n * 10 + X, h, h > 3 - n ? l : c);
      for (let X = -24; X < 18; X++) if (hash(X, T * 4 | 0, 8) > .5) px(x + X, base + 1, WT[12 + 13 * 14]);
    } else if (roll > .94 && !m.ice && liftState(m) < 0) {  // a rubber duck, off to see the lake
      const k = clamp(1 - (visit - 6) / 30, 0, 1); if (visit > 6 && k > 0) { const x = Math.round(cx + SN[(T * 40) & 1023] * 6), y = Math.round(lerp(yw + 6, by - 2, k)) + (SN[(T * 300) & 1023] > .4 ? 1 : 0), q = P.near; rect(x - 3, y - 3, 7, 3, q.yellow); rect(x - 4, y - 4, 2, 2, q.yellow); rect(x + 1, y - 7, 4, 4, q.yellow); rect(x + 5, y - 5, 2, 1, q.orange); px(x + 3, y - 6, q.ink); rect(x - 2, y, 6, 1, L.river[2]); }
    }
  }

  /* ---- the heron and its post ---- */
  function heronPaint(m) {                                 // the same light as the scene, with a floor so it can be made out at night, and dark against a sunrise
    const a = m.sun.alt, low = m.sun.az < 180 && m.wx < 2 ? clamp(1 - Math.abs(a - 1) / 7, 0, 1) : 0, z = [0, 0, .07, .12, .1, .34][m.wx] * (m.wx === 5 ? L.haze.far && .9 : 1);
    const lit = L.light.map((q, i) => Math.max(q, [.4, .46, .62][i]) * (1 - .28 * low)), t = P.heron = {};
    for (const k in HPAINT) t[k] = pack(mix(mul(hex(HPAINT[k]), 'fFDO'.includes(k) ? lit.map(q => Math.max(q, .7)) : lit), L.fogc, z));   // wet silver and yellow plastic catch what light there is
    t.edge = mul([20, 26, 44], lit); t.rim = L.glint ? L.glint.rim : null; t.rimK = L.glint ? Math.min(.42, L.glint.k * (a < 12 ? .45 : .2)) : 0;
  }
  function posts(m, x, top, by) {                          // three old pilings, lashed; the heron has the near one
    const t = P.heron, e = t.edge, pile = (X, w, y, b, s) => {
      for (let i = 0; i < w; i++) for (let Y = y; Y < b; Y++) {
        const n = hash(X - x + i, Y >> 2, s), wet = by - 9 - (hash(i, s, 5) * 3 | 0);
        px(X + i, Y, Y === y ? t.c : Y > by - 6 ? i ? t.q : t.m : Y > wet ? n > .5 ? t.m : t.q : i === 0 ? t.c : i > w - 3 ? n > .7 ? t.q : t.P : n > .8 ? t.P : t.p);
      }
      for (let Y = y; Y < b; Y++) { blend(X - 1, Y, e[0], e[1], e[2], .5); blend(X + w, Y, e[0], e[1], e[2], .6); } for (let i = 0; i < w; i++) blend(X + i, y - 1, e[0], e[1], e[2], .4);
    };
    pile(x + 6, 6, top + 2, by - 3, 1); pile(x + 13, 5, top + 6, by - 2, 2); pile(x - 4, 9, top, by - 1, 3);
    px(x + 7, top + 2, t.p); px(x + 11, top + 3, t.q); rect(x - 4, top + 5, 9, 2, t.q); rect(x - 4, top + 5, 8, 1, t.P); rect(x + 6, top + 5, 6, 2, t.q); rect(x + 13, top + 8, 5, 1, t.q);   // the lashing
    px(x + 2, top + 1, t.w); px(x + 2, top + 2, t.w); px(x + 2, top + 3, t.w); px(x + 1, top + 1, t.w); px(x - 2, top + 1, t.w); px(x - 2, top + 2, t.w);   // somebody has been standing here a while
    if (m.ice || m.wx === 3) { rect(x - 4, top, 9, 1, P.near.ice); rect(x + 6, top + 2, 6, 1, P.near.ice); rect(x + 13, top + 6, 5, 1, P.near.ice); if (m.ice) for (let i = -5; i < 19; i++) { const h = hash(i, 3, 909) * 4 | 0; rect(x + i, by - 3 - h, 1, h + 1, h > 2 ? P.near.ice : P.near.iceD); } }
    else { const f = L.foam, n = Math.min(3, m.rough);     // water working at the foot of the piles
      for (let i = -7; i < 21; i++) { const s = SN[(i * 90 + T * 150) & 1023], Y = by - 3 - (i > 4 ? 1 : 0) + (s > .4 ? -1 : 0); if (hash(i, T * 3 | 0, 12) > .55 - n * .12) blend(x + i, Y, f[0], f[1], f[2], .35 + n * .15); }
      if (n > 1) for (let j = 0; j < 2; j++) { const c = T / 2.3 + j * .45, q = (c % 1) * 1.6, hh = 5 + m.sea; if (q < 1) for (let i = 0; i < 14; i++) { const u = hash(i, c | 0, j + 70) - .5, v = hash(i, c | 0, j + 80); blend(Math.round(x + 2 + u * 20 * (.4 + q) + m.windX * m.blow * .2 * q), Math.round(by - 4 - hh * (.4 + v) * 4 * q * (1 - q)), f[0], f[1], f[2], .85 - q * .4); } } }
  }
  function bird(name, x, y, flip, rise) {                  // rise lifts all but the legs by a dot: breath, ruffle
    const t = P.heron, s = HERON[name], e = t.edge, f = flip ? -1 : 1, side = L.glint ? (L.glint.x > x) === (f > 0) ? 2 : 1 : 0;
    for (const d of s.edge) blend(x + d[0] * f, y + d[1], e[0], e[1], e[2], .5);
    for (const d of s.dots) {
      const X = x + d[0] * f, Y = y + d[1] - (rise && d[1] < -7 ? rise : 0); px(X, Y, t[d[2]]); if (rise && d[1] === -7) px(X, Y - 1, t[d[2]]);
      if (t.rimK && d[3] & (side | 4)) blend(X, Y, t.rim[0], t.rim[1], t.rim[2], t.rimK * (d[3] & side ? 1 : .45));
    }
  }
  /* In the air it is drawn from its parts, so the big wings can row: the tips follow the wrists late, as real ones do. */
  function flyer(x, y, s, face, beat, hang) {
    const t = P.heron, e = t.edge, dot = (a, b, c) => px(Math.round(x + a * s * face), Math.round(y + b * s), c), ring = (a, b) => blend(Math.round(x + a * s * face), Math.round(y + b * s), e[0], e[1], e[2], .3);
    const wing = (x0, y0, far) => {
      const up = Math.sin(beat), tip = Math.sin(beat - .85), span = 15; let Y = y0;
      for (let i = 0; i <= span * 2; i++) {
        const u = i / span / 2, th = lerp(up, tip, u) * 1.15 + .12, X = x0 + u * u * 5 + (far ? -2 : 0), ch = u < .55 ? 9 - u * 2 : 9.5 - u * u * 7; Y -= Math.sin(th) * .5;
        for (let c = 0; c <= ch; c += .5) dot(X + c, Y, far ? c > ch * .45 || u > .6 ? t.d : t.b : u > .72 || c > ch * .62 ? t.d : c < 1.2 ? t.L : u > .5 && c > 3 ? t.b : t.B);
        ring(X - 1, Y); if (Math.abs(th) < .3) dot(X + ch * .5, Y + .8, t.d);
      }
    };
    for (let i = -8; i < 12; i++) ring(i, 3.4);
    wing(-4, -1.4, true);
    for (let i = 0; i <= 20; i++) { const q = i / 20, a = 5 + q * 11 * (1 - hang) - hang * 2, b = 1 + q * (1.2 + hang * 9); dot(a, b, q > .85 ? t.g : t.G); if (hang > .3) dot(a + 3, b - .5, t.G); }   // legs: trailing, or reaching for the post
    for (let i = -7; i <= 9; i += .5) { const h = i > 5 ? 1.5 : 2.7 * Math.sqrt(1 - Math.pow((i + .5) / 8.6, 2)); for (let j = -h; j <= h; j += .5) dot(i, j + (i + 7) * hang * .35, i < -5 ? t.N : j > 1.3 ? t.s : i > 5 ? t.b : t.B); }
    for (let i = -10; i <= -6; i += .5) for (let j = -3; j <= 1; j += .5) if (Math.hypot(i + 8, j + 1) < 2.3) dot(i, j, j > 0 ? t.n : t.N);   // the folded neck
    for (const [a, b, c] of [[-11, -3, t.W], [-10, -3, t.W], [-10, -2, t.W], [-11, -2, t.W], [-11, -4, t.K], [-10, -4, t.K], [-9, -4, t.K], [-8, -4, t.K], [-7, -4, t.K]]) dot(a, b, c);
    for (let i = -17; i < -11; i += .5) dot(i, i < -14 ? -2 : -2.6, t.Y); dot(-13, -2, t.y); if (s > .8) dot(-11, -3, t.e);
    wing(-3, -1.2, false);
  }
  /* One loop over the lake, away to the left, round, and out past the right edge. Landing is the same loop flown home. u: 0 on the post, 1 gone. */
  function loop(u, x, y) {
    const q = 1 - u, far = Math.min(W * .24, 92), c = [[x, y - 8], [x - far * 1.25, y - 22], [x - far * 1.25, geo.hy + 4], [W + 24, geo.hy - 30]], b = [q * q * q, 3 * q * q * u, 3 * q * u * u, u * u * u];
    return [0, 1].map(i => c.reduce((a, p, j) => a + p[i] * b[j], 0));
  }
  function duckling(x, y, c) { rect(x - 3, y - 3, 7, 3, c.D); rect(x - 4, y - 4, 2, 2, c.D); rect(x + 1, y - 7, 4, 4, c.D); rect(x + 5, y - 5, 2, 1, c.O); px(x + 3, y - 6, c.K); rect(x - 2, y, 6, 1, c.y); }   // the same duck that goes down the river
  function drawHeron(m, dt) {
    if (!P.heron || P.heron.lit !== (L.glint ? 1 : 0)) { heronPaint(m); P.heron.lit = L.glint ? 1 : 0; }
    const by = geo.by, x = Math.round(W - clamp(W * .19, 46, 92)), top = by - 15, t = P.heron, f = L.foam; let h = m.heron;
    // a change of weather while somebody is watching: it leaves, or comes home, in plain sight
    if (herSeen !== null && !herFly && !h.flying && herSeen !== h.present && !herAir) herFly = { out: !h.present, t: 0 };
    if (herSeen === null) herFly = herAir = null;
    if (!herFly && herAir && !h.flying && herAir.t < HFLY - .3) herFly = { ...herAir };   // the plan changed in mid-air: finish this flight first
    herAir = !herFly && h.flying ? { out: h.doing === 'takeoff', t: h.t } : null;
    if (herFly) { herSeen = !herFly.out; if ((herFly.t += dt) >= HFLY) herFly = null; }
    else herSeen = h.flying ? h.doing === 'landing' : h.present;
    if (herFly) h = { ...h, present: true, flying: true, doing: herFly.out ? 'takeoff' : 'landing', t: herFly.t, k: herFly.t / HFLY };
    posts(m, x, top, by); m.heronAt = { x, top }; if (!h.present) return;
    if (h.flying) {
      const out = h.doing === 'takeoff', s = out ? h.t : HFLY - h.t;   // seconds from the post, either way
      if (s < .55) { bird(out ? 'crouch' : s < .3 ? 'alert' : 'crouch', x, top, !out, 0); return; }
      const v = (s - .55) / (HFLY - .55), path = z => loop(z, x, top), u = Math.pow(v, 1.35), a = path(u), b = path(Math.min(1, u + .01)), dx = (b[0] - a[0]) * (out ? 1 : -1), step = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const turn = clamp(Math.abs(dx) / step * 1.4, .34, 1) * (dx > 0 ? -1 : 1), near = clamp(1 - (s - .55) / 1.3, 0, 1), beat = h.t * (near ? 14.5 : 12.2);
      flyer(a[0], a[1] - Math.cos(beat) * 1.3, lerp(1, .58, ease((u - .25) / .6)), turn, beat, near);
      if (out && s < 1.6) for (let i = 0; i < 4; i++) { const q = s - .6 - i * .1; if (q > 0 && q < 1) blend(Math.round(x - 3 + i * 3 + SN[(q * 500 + i * 200) & 1023] * 2), Math.round(top - 4 + q * 12), 200, 214, 226, .7 * (1 - q)); }   // a feather or two
      return;
    }
    const d = h.doing, s = h.t, fl = h.right, D = fl ? -1 : 1, blink = h.t % 4.3 < .16;
    if (d === 'sleep' || d === 'peek') { const up = SN[(T * 190) & 1023] > .2 ? 1 : 0; bird('sleep', x, top, false, up); if (d === 'peek') { px(x - 2, top - 13 - up, t.D); px(x - 1, top - 13 - up, t.D); } }
    else if (d === 'hunch' || d === 'shake') {
      const night = m.sun.alt < -8, w = d === 'shake' ? (T * 14 | 0) % 2 : 0; bird('hunch', x + w, top, false, d === 'shake' ? 1 : 0); if (night || blink) px(x + w - 2, top - 14 - (d === 'shake' ? 1 : 0), t.W);
      if (d === 'shake') for (let i = 0; i < 16; i++) { const q = (s * 1.9 + hash(i, 1, 4)) % 1, g = (hash(i, 2, 4) - .5) * 34; blend(Math.round(x + g * (.35 + q)), Math.round(top - 11 - 16 * q * (1 - q) + q * 6), 214, 230, 246, .8 * (1 - q)); }
      else if (m.wx === 2) { const q = T * .9 % 1; if (q < .6) blend(x - 7, Math.round(top - 11 + q * q * 30), 214, 230, 246, .8); }   // a drop from the tip of the bill
      else if (m.wx === 3) { px(x - 2, top - 16, t.w); px(x - 1, top - 16, t.w); for (let i = 1; i < 6; i++) if (i !== 3) px(x + i, top - 13 + (i > 3 ? i - 3 : 0), t.w); }
    }
    else if (d === 'crouch') {                             // flat to the wind, the plumes blown about
      const g = Math.round(SN[(flap * 2) & 1023]), back = m.windX < -.05 ? -1 : 1; bird('crouch', x, top, back < 0, 0);
      for (let i = 0; i < 4; i++) { const L0 = 3 + i % 2 * 2; for (let j = 0; j < L0; j++) px(x + back * (i * 3 - 1 + j), top - 8 + (i > 1 ? i - 1 : 0) - Math.round(j * .5 * (1 + SN[(flap * 2 - j * 90 + i * 200) & 1023])), j > 1 ? t.b : t.L); }
      for (let j = 0; j < 4; j++) px(x + back * (-3 + j), top - 7 - (j > 1 ? Math.max(0, g) : 0) - (j > 2 ? 1 : 0), t.K);
    }
    else if (d === 'stalk') { const c = Math.floor(s / 1.25) % 2; bird(s < .7 ? 'alert' : 'stalk', x - (s > .7 && c ? 1 : 0), top, false, 0); }
    else if (d === 'freeze') bird(s < 2.3 ? 'stalk' : 'cock', x - 1, top, false, 0);
    else if (d === 'strike') {
      bird(s < .1 ? 'cock' : 'strike', x - 1, top, false, 0); const wx = x - 13, wy = by - 5;
      if (s >= .1) { const q = (s - .1) / .7; for (let i = 0; i < 34; i++) { const u = hash(i, 5, 9) - .5, v = .5 + hash(i, 6, 9), X = wx + u * 26 * q, Y = wy - v * 46 * q * (.95 - q); if (Y <= wy) blend(Math.round(X), Math.round(Y), f[0], f[1], f[2], .95 - q * .3); } for (let i = -2; i < 3; i++) blend(wx + i, wy + 1, f[0], f[1], f[2], .9); }
    }
    else if (d === 'catch') { bird('alert', x, top, false, 0); const w = (T * 7 | 0) % 2, X = x - 9, Y = top - 23; for (let j = -3; j < 5; j++) { const o = j < -1 ? (w ? 1 : 0) : j > 2 ? (w ? -1 : 1) : 0; px(X + o, Y + j, t.f); if (j > -3 && j < 3) px(X + o + 1, Y + j, t.F); } px(X - 1 + (w ? 0 : 2), Y + 5, t.F); px(X + 1 - (w ? 2 : 0) + 0, Y + 5, t.F); px(X, Y - 2, t.K); }
    else if (d === 'swallow') {
      if (s > 2.3) bird('alert', x, top, false, 0); else bird('swallow', x, top, false, 0);
      if (s < .45) { rect(x - 5, top - 30, 2, 5, t.f); px(x - 6, top - 31, t.F); px(x - 3, top - 31, t.F); }
      else { const q = Math.round((s - .45) * 6.5); if (q < 11) for (let j = -1; j < 2; j++) { px(x - 4 + (q > 4 ? 0 : 1), top - 20 + q + j, t.N); px(x, top - 20 + q + j, t.N); } }   // the lump goes down
    }
    else if (d === 'miss') { const w = s < 1.1 ? (T * 9 | 0) % 2 : 0; bird('alert', x, top, w === 1 && s < 1.1, 0); if (s < 1.2) for (let i = 0; i < 9; i++) { const q = (s * 1.3 + i / 9) % 1, g = (i - 4) * 3; blend(Math.round(x + g * (.5 + q)), Math.round(top - 24 + q * 12), 214, 230, 246, .8 * (1 - q)); } }
    else if (d === 'duck') {                               // it holds it, looks at you, looks at it, lets go, and watches it paddle away
      const gone = 5.6, wy = by - 4, look = s > 1.8 && s < 3.4; bird(s > gone + .8 ? 'watch' : 'alert', x, top, s > gone + 2.2, 0); if (look && s % .7 < .2) px(x - 3, top - 23, t.W);
      if (s < gone) duckling(x - 10, top - 20 + (s > 3.8 && (s * 6 | 0) % 2 ? 1 : 0), t);
      else { const q = s - gone, fall = Math.min(wy, top - 20 + 60 * q * q), away = Math.max(0, q - 1.4); duckling(Math.round(x - 10 + away * away * (W - x + 24) / 50), Math.round(fall) + (fall === wy && SN[(T * 300) & 1023] > .3 ? 1 : 0), t); if (q > .7 && q < 1.2) for (let i = -5; i < 6; i++) blend(x - 10 + i * 2, wy - Math.round((1 - Math.abs(i) / 6) * 5 * (q - .5)), f[0], f[1], f[2], .8); }
    }
    else if (d === 'preen') { const w = (s * 3.2 | 0) % 3 === 1 ? 1 : 0; if (s < .5 || s > 9.4) bird('watch', x, top, fl, 0); else { bird('preen', x, top, fl, w); if (s > 5 && s < 8) { const q = s - 5; blend(Math.round(x + D * (7 + SN[(q * 420) & 1023] * 3)), Math.round(top - 12 + q * 6), 210, 222, 232, .9); } } }
    else { const tall = d === 'look'; bird(tall ? 'alert' : 'watch', x, top, fl, 0); if (blink) px(x - 3 * D, top - (tall ? 23 : 19), t.W); }
  }

  function drawWeather(m) {
    const { by, hy } = geo, wind = m.windX * m.steady;
    if (m.wx === 2 || m.wx === 4) {
      const n = W * by / (m.wx === 4 ? 260 : 380) | 0, sl = clamp(wind * .03, -1.3, 1.3), c = L.rain;
      for (let i = 0; i < n; i++) {
        const near = i % 3 === 0, sp = near ? 250 : 180, len = near ? 7 : 4, h = by + 20, y = ((hash(i, 1, seed) * h + T * sp) % h) - 10, cyc = Math.floor((hash(i, 1, seed) * h + T * sp) / h);
        const x = hash(i, cyc, 2) * (W + 160) - 80 + y * sl; for (let q = 0; q < len; q++) blend(Math.round(x + q * sl), Math.round(y + q), c[0], c[1], c[2], near ? .5 : .28);
      }
      for (let i = 0; i < W / 5; i++) { const x = hash(i, T * 7 | 0, 3) * W | 0, y = hy + 14 + hash(i, T * 7 | 0, 4) * (by - hy - 16) | 0; blend(x, y, c[0], c[1], c[2], .6); blend(x - 1, y - 1, c[0], c[1], c[2], .35); blend(x + 1, y - 1, c[0], c[1], c[2], .35); }
    } else if (m.wx === 3) {
      const n = W * by / 330 | 0, f = clamp((m.sun.alt + 10) / 14, .45, 1), c = [255 * f, 255 * f, 255 * Math.min(1, f + .1)];
      for (let i = 0; i < n; i++) {
        const z = i % 4, sp = 16 + z * 11, y = (hash(i, 1, seed) * by + T * sp) % by, x = (((hash(i, 2, seed) * W + drift * (1.2 + z * .7) + SN[(T * 120 + i * 50) & 1023] * 3) % W) + W) % W, X = x | 0, Y = y | 0;
        blend(X, Y, c[0], c[1], c[2], .5 + z * .15); if (z === 3) { blend(X + 1, Y, c[0], c[1], c[2], .9); blend(X, Y + 1, c[0], c[1], c[2], .9); blend(X + 1, Y + 1, c[0], c[1], c[2], .8); }
      }
    } else if (m.wx === 5) {                               // banks of fog sliding over the water
      const c = L.fogc; for (let y = hy - 26; y < by; y++) { const d = (y - hy) / (by - hy), k = d < 0 ? .34 : .34 * (1 - d * .75); for (let x = 0; x < W; x++) { const v = SN[(x * 5 - drift * 9 + y * 3) & 1023] * .5 + SN[(x * 2.3 + drift * 4 - y * 19) & 1023] * .5; if (v * .9 + .28 > BAYER[(y & 3) * 4 + (x & 3)]) blend(x, y, c[0], c[1], c[2], k); } }
    }
  }

  function drawText(m) {
    const by = geo.by; clipB = HH; const pk = s => pack(hex(s));
    for (let y = by; y < HH; y++) { const c = pk(y === by ? '2c3a66' : '0a0f22'); for (let x = 0, i = y * W; x < W; x++) buf[i + x] = c; }
    text('LAKE AND RIVER', 4, 4, pk('f4f0e0'), pk('141a2c'));
    const max = Math.max(4, Math.floor((W - 52 + 1) / 6)), c = captions(m, max), mid = (s, y, col) => text(s, Math.max(26, Math.round((W - s.length * 6 + 1) / 2)), y, col);
    const one = !c.turns.length; mid(c.head, by + (one ? 8 : 4), pk(m.demo ? 'ffd23f' : m.fresh ? 'dfe8ff' : '9aa4c9'));
    if (!one) { const t = c.turns[Math.floor(visit / 5) % c.turns.length]; mid(t.t, by + 13, pk({ warn: 'ff8a70', lift: 'ffd23f', ship: '8fe3ff', data: '9fb4e0' }[t.k])); }
  }

  function frame(ctx, w, h, dt, env) {
    w = Math.floor(num(w, 1, 4000) || 0); h = Math.floor(num(h, 1, 4000) || 0); if (!w || !h || !ctx) return;
    dt = clamp(num(dt, 0, 1e9) || 0, 0, .1); env = env && typeof env === 'object' ? env : {};
    try { paint(ctx, w, h, dt, env); } catch (e) { scene.errors++; scene.lastError = e; key = ''; ctx.fillStyle = '#0a0f22'; ctx.fillRect(0, 0, w, h); }
  }
  function paint(ctx, w, h, dt, env) {
    if (w !== W || h !== HH || !img) {
      W = w; HH = h; img = ctx.createImageData(w, h); buf = new Uint32Array(img.data.buffer); buf.fill(0xff220f0a); sky = new Uint32Array(w * (h + 1)); geo = layout(w, h); key = ''; if (!clouds) makeClouds();
    }
    const ms = goodMs(env.ms);
    if (lastMs == null || Math.abs(ms - lastMs) > 6000) { visit = 0; visitId++; herSeen = null; roll = rare === 'monster' ? 0 : rare === 'duck' ? 1 : hash(seed, Math.floor(ms / 6e4) | 0, 777); }   // the page came back to this screen
    herClock = ms !== lastMs ? ms / 1000 : herClock + dt;   // a parked time slider must not freeze the bird
    lastMs = ms; T += dt; visit += dt; if (T > 86400) T -= 86400;
    const m = decide(env, visit); addRange(m, env); if (m.heron) m.heron = heronPlan(m, herClock);
    m.steady = m.blow; const gusty = m.gust ? 1 + (m.gust / Math.max(1, m.blow) - 1) * Math.max(0, SN[(T * 70) & 1023]) : 1; m.blow = Math.min(150, m.blow * Math.min(2.5, gusty));
    flap = (flap + dt * (300 + Math.min(60, m.blow) * 30)) % 1024; drift += dt * (Math.abs(m.windX) < .2 ? .8 : m.windX * (1 + m.steady * .2)); iceDrift += dt * (Math.abs(m.windX) < .2 ? .6 : m.windX * (1 + m.blow * .1));
    clipB = geo.by;
    const fog = m.wx === 5 ? Math.round(2 + 2 * Math.sin(T * .12)) : 0, k = [Math.round(m.sun.alt * 4), Math.round(m.sun.az), m.wx, Math.round(m.moon.alt / 3), Math.round(m.moon.phase * 40), m.colorTemp, m.rough, fog].join();
    if (k !== key) { relight(m, fog); key = k; }
    buf.set(sky.subarray(0, W * Math.min(HH, geo.hy + 14)));
    const q = liftState(m), calm = m.rough === 0 && !m.ice && m.wx !== 5;
    drawStars(); drawSun(m); drawMoon(m); drawClouds(m); drawWater(m); drawShips(m); drawCrib(m);
    drawPier(m); if (calm) reflect(0, geo.ox + 95, geo.hy + 13, 22, .4);
    if (q >= 0) drawBoats(m, q, true);
    drawIce(m); drawLighthouse(m); if (calm) reflect(geo.bw0, geo.bw1, geo.ly + 2, 30, .4);
    drawSpray(m); drawRiver(m); drawBridge(m, q); if (q >= 0) drawBoats(m, q, false);
    drawRare(m); drawQuayLife(m); drawMast(m); drawLife(m); if (m.heron) drawHeron(m, dt); else herSeen = null; drawBeam(m); drawWeather(m); drawText(m);
    ctx.putImageData(img, 0, 0);
  }
  return scene;
}

const api = { create, sun, moon, local, DEMOS, FONT };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Lake = api;
})(typeof window !== 'undefined' ? window : globalThis);
