/* Data wall. One strip of pixels per day. No dependencies.
   Browser: window.Wall. Node (tests): require('./wall.js'). */
(function (root) {
'use strict';
const LAT = 41.885, RAD = Math.PI / 180, DAY = 864e5;
const TEAMS = [
  { id: 'bears', label: 'BEARS', name: 'BEARS', color: '#ff7a1f' },
  { id: 'blackhawks', label: 'HAWKS', name: 'BLACKHAWKS', color: '#ff4d5e' },
  { id: 'bulls', label: 'BULLS', name: 'BULLS', color: '#ff9db0' },
  { id: 'cubs', label: 'CUBS', name: 'CUBS', color: '#4f9bff' },
  { id: 'whitesox', label: 'SOX', name: 'WHITE SOX', color: '#f1f1f1' }];
const MONTHS = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');

/* ---------- encoders ---------- */
const STOPS = [[-15, 150, 60, 230], [10, 74, 128, 255], [32, 120, 214, 255], [50, 238, 240, 214],
  [68, 255, 214, 74], [82, 255, 146, 36], [96, 232, 44, 60]];
function tempColor(f) {
  if (f == null || !isFinite(f)) return null;
  if (f <= STOPS[0][0]) return 'rgb(' + STOPS[0].slice(1) + ')';
  for (let i = 1; i < STOPS.length; i++) {
    const a = STOPS[i - 1], b = STOPS[i];
    if (f <= b[0]) {
      const k = (f - a[0]) / (b[0] - a[0]);
      return 'rgb(' + [1, 2, 3].map(j => Math.round(a[j] + k * (b[j] - a[j]))) + ')';
    }
  }
  return 'rgb(' + STOPS[STOPS.length - 1].slice(1) + ')';
}
const utc = iso => Date.parse(iso + 'T00:00:00Z');
const century = ms => (ms / DAY + 2440587.5 - 2451545) / 36525;
const sin = d => Math.sin(d * RAD), cos = d => Math.cos(d * RAD);
/* 0 new, 0.25 first quarter, 0.5 full, 0.75 last quarter. Takes a time in ms. */
function moonAt(ms) {
  const t = century(ms);
  const D = 297.8501921 + 445267.1114034 * t, M = 357.5291092 + 35999.0502909 * t, A = 134.9633964 + 477198.8675055 * t;
  const e = D + 6.289 * sin(A) - 2.1 * sin(M) + 1.274 * sin(2 * D - A) + 0.658 * sin(2 * D) + 0.214 * sin(2 * A) + 0.11 * sin(D);
  return (((e % 360) + 360) % 360) / 360;
}
const moonPhase = iso => moonAt(utc(iso) + 26 * 36e5);   // evening in Chicago
function daylight(iso) {
  const t = century(utc(iso) + 0.75 * DAY), M = 357.52911 + 35999.05029 * t, om = 125.04 - 1934.136 * t;
  const C = (1.914602 - 0.004817 * t) * sin(M) + 0.019993 * sin(2 * M);
  const lon = 280.46646 + 36000.76983 * t + C - 0.00569 - 0.00478 * sin(om);
  const tilt = 23.439291 - 0.0130042 * t + 0.00256 * cos(om);
  const dec = Math.asin(sin(tilt) * sin(lon));
  const c = cos(90.833) / (cos(LAT) * Math.cos(dec)) - Math.tan(LAT * RAD) * Math.tan(dec);
  return 2 * Math.acos(c) / RAD / 15;
}
const SKY = 27;                                          // y of 100 F; one pixel per degree
const tempY = f => SKY + 100 - Math.round(Math.max(-15, Math.min(100, f)));
const rainHeight = inches => inches > 0 ? Math.min(12, Math.max(1, Math.round(inches * 5))) : 0;
const snowHeight = inches => inches > 0 ? Math.min(12, Math.max(1, Math.round(inches * 3))) : 0;
const sunHeight = hours => Math.max(1, Math.min(8, Math.round(1 + (hours - 9.1) * 7 / 6.1)));   // 1 in late December, 8 in June
function parseGames(text) {
  if (!text) return [];
  return text.split(';').map(s => s.trim()).map(s => {
    const m = /^([WLT]) (\d+)-(\d+)(.*)$/.exec(s);
    return m && { result: m[1], us: +m[2], them: +m[3], walkoff: / walk-off/.test(m[4]), playoff: / playoff/.test(m[4]), shootout: / SO\b/.test(m[4]), overtime: / OT\b/.test(m[4]) };
  }).filter(Boolean);
}

/* ---------- notable days ----------
   Each has a two-part caption: head (what happened) and sub (when, and why it counts). */
const YOUNG = 14;                                        // days needed before "hottest yet" means anything
const nice = iso => MONTHS[+iso.slice(5, 7) - 1] + ' ' + +iso.slice(8);
const hm = h => { const m = Math.round(h * 60); return Math.floor(m / 60) + 'H ' + (m % 60) + 'M'; };
const dayAfter = iso => new Date(utc(iso) + DAY).toISOString().slice(0, 10);
/* Longest run of days with no measurable rain or snow. An unknown or absent day ends a run. */
function drySpell(data) {
  let best = null, run = null, before = null, ties = 0;
  for (const x of Object.keys(data.days).sort()) {
    const v = data.days[x], dry = v.precip === 0 && v.snow === 0;
    if (!dry) run = null;
    else run = run && before && dayAfter(before) === x ? { from: run.from, to: x, n: run.n + 1 } : { from: x, to: x, n: 1 };
    if (run && (!best || run.n > best.n)) { best = run; ties = 0; } else if (run && run.n === best.n) ties++;
    before = x;
  }
  return best && Object.assign({ tied: ties > 0 }, best);
}
/* Longest winning streak inside this calendar year. A loss, a tie, a missing result, a change of season
   (100 days without a game) or the step from regular season to playoffs ends a streak. */
function winStreak(data, id) {
  let best = null, run = null, before = null, stage = null, ends = [];
  for (const x of Object.keys(data.days).sort()) {
    const v = data.days[x];
    if ((v.missing || []).includes(id)) { run = null; continue; }
    for (const g of parseGames((v.teams || {})[id])) {
      if (before && ((utc(x) - utc(before)) / DAY > 100 || g.playoff !== stage)) run = null;
      before = x; stage = g.playoff;
      if (g.result !== 'W') { run = null; continue; }
      run = run ? { from: run.from, to: x, n: run.n + 1 } : { from: x, to: x, n: 1 };
      if (!best || run.n > best.n) { best = run; ends = [x]; } else if (run.n === best.n) ends.push(x);
    }
  }
  return best && Object.assign({ tied: ends.length > 1, ends }, best);
}
function findNotable(data, max) {
  max = max || 24;
  const days = Object.keys(data.days).sort(), D = data.days, out = [];
  if (!days.length) return out;
  const year = String(data.year), done = days[days.length - 1] >= year + '-12-30', ripe = days.length >= YOUNG;
  const add = (date, kind, rank, head, why, extra) => out.push(Object.assign({ date, kind, rank, head, sub: nice(date) + ' ' + why, caption: nice(date) + '  ' + head + ', ' + why }, extra));
  const best = (list, f) => list.reduce((b, d) => { const v = f(d); return v != null && isFinite(v) && (b == null || v > f(b)) ? d : b; }, null);
  const num = k => days.filter(d => D[d][k] != null);
  // the top day by some measure, saying so when another day equals it
  const top = (kind, rank, list, f, word, head) => {
    const d = best(list, f); if (!d) return;
    const tied = list.filter(x => f(x) === f(d)).length > 1;
    add(d, kind, rank, head(d), (tied ? 'TIED ' : '') + word + (done || tied ? '' : ' YET'));
  };
  const temps = num('tmax').filter(x => D[x].tmin != null);
  let d;
  if (ripe) {
    top('hot', 100, num('tmax'), x => D[x].tmax, 'HOTTEST', x => D[x].tmax + 'F');
    top('cold', 99, num('tmin'), x => -D[x].tmin, 'COLDEST', x => D[x].tmin + 'F');
    top('snow', 97, num('snow'), x => D[x].snow || null, 'SNOWIEST', x => D[x].snow + ' IN OF SNOW');
    top('rain', 96, num('precip'), x => D[x].precip || null, 'WETTEST', x => D[x].precip + ' IN OF RAIN');
    top('hot', 91, temps, x => D[x].tmax - D[x].tmin, 'BIGGEST SWING', x => D[x].tmin + 'F TO ' + D[x].tmax + 'F');
  }
  // A snow season starts in autumn, so this looks from August on. Traces are stored as zero, hence "real".
  if ((d = num('snow').find(x => x >= year + '-08' && D[x].snow >= 0.1))) add(d, 'snow', 98, 'FIRST REAL SNOW', D[d].snow + ' IN');
  // Freezes: a low of 32 F or less at the airport. The last one is only known once June has begun.
  const cold = num('tmin').filter(x => D[x].tmin <= 32), half = year + '-07-01';
  if (days[days.length - 1] >= year + '-06-01' && (d = cold.filter(x => x < half).pop())) add(d, 'cold', 93, 'LAST SPRING FREEZE', 'LOW ' + D[d].tmin + 'F');
  if ((d = cold.find(x => x >= half))) add(d, 'cold', 93, 'FIRST FALL FREEZE', 'LOW ' + D[d].tmin + 'F');
  const dry = drySpell(data);
  if (dry && dry.n >= 7) add(dry.to, 'sun', 92, dry.n + ' DRY DAYS IN A ROW', (dry.tied ? 'TIED ' : '') + 'LONGEST' + (done || dry.tied ? '' : ' YET'));
  if ((d = num('tmax').find(x => D[x].tmax >= 80))) add(d, 'hot', 70, D[d].tmax + 'F', 'FIRST OVER 80');
  if (d && D[d].tmax === 80) out[out.length - 1].sub = nice(d) + ' FIRST 80';
  const prev = x => { const p = new Date(utc(x) - DAY).toISOString().slice(0, 10); return D[p] && D[p].tmax != null ? D[p].tmax : null; };
  const change = x => prev(x) == null ? null : D[x].tmax - prev(x);
  if ((d = best(num('tmax'), x => change(x) < 0 ? -change(x) : null)) && change(d) <= -20) add(d, 'cold', 90.5, 'HIGH FALLS ' + -change(d) + 'F', 'IN ONE DAY');
  if (done) {
    d = best(days, daylight); add(d, 'sun', 94, 'LONGEST DAY', hm(D[d].daylight));
    d = best(days, x => -daylight(x)); add(d, 'moon', 94, 'SHORTEST DAY', hm(D[d].daylight));
  }
  for (const t of TEAMS) {
    const g = [];
    for (const x of days) parseGames((D[x].teams || {})[t.id]).forEach(r => g.push(Object.assign({ d: x, m: r.us - r.them }, r)));
    const wins = g.filter(r => r.result === 'W'), line = r => t.name + ' WIN ' + r.us + '-' + r.them, e = { team: t.id };
    const run = winStreak(data, t.id);
    // when two runs tie, use one whose last day has no other big story
    const at = run && (run.ends.find(x => !out.some(n => n.date === x && n.rank > 90)) || run.to);
    if (run && run.n >= 3) add(at, 'win', 95.5, t.label + ' WIN ' + run.n + ' IN A ROW', (run.tied ? 'TIED BEST' : 'BEST') + ' RUN', e);
    const big = wins.reduce((b, r) => !b || r.m > b.m ? r : b, null);
    if (big && g.length >= 5) add(big.d, 'win', 90, line(big), (wins.filter(r => r.m === big.m).length > 1 ? 'TIED ' : '') + 'TOP MARGIN', e);
    wins.filter(r => r.playoff).forEach((r, i) => add(r.d, 'win', 95 - i * 6, line(r), 'PLAYOFFS', e));
    wins.filter(r => r.walkoff).forEach((r, i, a) => add(r.d, 'walkoff', 88 - 5 * Math.min(i, a.length - 1 - i) - i / 100, line(r), 'WALK-OFF', e));
    wins.filter(r => r.them === 0).sort((a, b) => b.us - a.us).forEach((r, i) => add(r.d, 'shutout', 86 - 6 * i, line(r), 'SHUTOUT', e));
  }
  const byDay = {};
  out.sort((a, b) => b.rank - a.rank || (a.date < b.date ? -1 : 1)).forEach(n => { if (!byDay[n.date]) byDay[n.date] = n; });
  return Object.values(byDay).sort((a, b) => b.rank - a.rank).slice(0, max).sort((a, b) => a.date < b.date ? -1 : 1);
}

/* ---------- pan ---------- */
const PAUSE = 5, PAN = 120, REST = 4;
/* Returns {pos, stop}: pos is the day under the marker, stop is the notable day being shown.
   opener is how many seconds to stay on the newest day before the tour starts. */
function timeline(sec, lastDay, stops, opener) {
  opener = opener || 0;
  const pan = Math.max(8, PAN * lastDay / 364);
  const total = opener + pan + stops.length * PAUSE + REST;
  let t = ((sec % total) + total) % total;
  if (t < opener) return { pos: lastDay, stop: null, opening: true, held: t, total };
  t -= opener;
  const speed = lastDay / pan;
  let at = 0;
  for (const s of stops) {
    const reach = speed ? (s.index - at) / speed : 0;
    if (t < reach) return { pos: at + t * speed, stop: null, total };
    t -= reach; at = s.index;
    if (t < PAUSE) return { pos: at, stop: s, held: t, total };
    t -= PAUSE;
  }
  return { pos: Math.min(lastDay, at + t * speed), stop: null, total };
}

/* ---------- pixel font, 5 by 7, one number per row ---------- */
const FONT = {};
('A:e,11,11,1f,11,11,11|B:1e,11,11,1e,11,11,1e|C:e,11,10,10,10,11,e|D:1e,11,11,11,11,11,1e|E:1f,10,10,1e,10,10,1f|F:1f,10,10,1e,10,10,10|' +
 'G:e,11,10,17,11,11,f|H:11,11,11,1f,11,11,11|I:e,4,4,4,4,4,e|J:7,2,2,2,2,12,c|K:11,12,14,18,14,12,11|L:10,10,10,10,10,10,1f|M:11,1b,15,15,11,11,11|' +
 'N:11,19,15,13,11,11,11|O:e,11,11,11,11,11,e|P:1e,11,11,1e,10,10,10|Q:e,11,11,11,15,12,d|R:1e,11,11,1e,14,12,11|S:f,10,10,e,1,1,1e|T:1f,4,4,4,4,4,4|' +
 'U:11,11,11,11,11,11,e|V:11,11,11,11,11,a,4|W:11,11,11,15,15,1b,11|X:11,11,a,4,a,11,11|Y:11,11,a,4,4,4,4|Z:1f,1,2,4,8,10,1f|' +
 '0:e,11,13,15,19,11,e|1:4,c,4,4,4,4,e|2:e,11,1,6,8,10,1f|3:1e,1,1,e,1,1,1e|4:2,6,a,12,1f,2,2|5:1f,10,1e,1,1,11,e|6:6,8,10,1e,11,11,e|7:1f,1,2,4,8,8,8|' +
 '8:e,11,11,e,11,11,e|9:e,11,11,f,1,2,c|-:0,0,0,e,0,0,0|.:0,0,0,0,0,c,c|,:0,0,0,0,c,4,8|/:1,1,2,4,8,10,10|?:e,11,1,2,4,0,4').split('|')
  .forEach(s => { FONT[s[0]] = s.slice(2).split(',').map(h => parseInt(h, 16)); });
function text(c, str, x, y, color, k) {
  k = k || 1; c.fillStyle = color;
  for (const ch of str) {
    const g = FONT[ch];
    if (g) for (let r = 0; r < 7; r++) for (let b = 0; b < 5; b++) if (g[r] >> (4 - b) & 1) c.fillRect(x + b * k, y + r * k, k, k);
    x += (ch === ' ' && k > 1 ? 4 : 6) * k;               // big text closes up its spaces to keep a margin
  }
}
const textWidth = (str, k) => { let n = -1; for (const ch of str) n += ch === ' ' && k > 1 ? 4 : 6; return n * k; };
const SPRITES = {
  hot: ['..y.y.y..', '...yyy...', 'y.yyyyy.y', '.ykkykky.', 'yyyyyyyyy', '.yykkkyy.', 'y.yyyyy.y', '...yyy...', '..y.y.y..'],
  cold: ['....c....', '.c..c..c.', '..c.c.c..', '...ccc...', 'ccccwcccc', '...ccc...', '..c.c.c..', '.c..c..c.', '....c....'],
  snow: ['..kkkkk..', '...kkk...', '..wwwww..', '..wkwkw..', '..wwoow..', '...www...', '.wwwwwww.', 'wwwwkwwww', '.wwwwwww.'],
  rain: ['....b....', '..bbbbb..', '.bbbbbbb.', 'bbbbbbbbb', 'b.b.w.b.b', '....w....', '....w....', '..w.w....', '..www....'],
  sun: ['....y....', '.y.....y.', '...yyy...', '..yyyyy..', 'y.yyyyy.y', '..yyyyy..', '...yyy...', '.y.....y.', '....y....'],
  moon: ['...www...', '..www....', '.www.....', '.www.....', '.www.....', '.www.....', '..www...w', '...wwwww.', '....www..'],
  win: ['y.yyyyy.y', 'yyyyyyyyy', 'y.yywyy.y', '.yyywyyy.', '..yyyyy..', '...yyy...', '....y....', '...yyy...', '..yyyyy..'],
  shutout: ['...www...', '..wwwww..', '.wwkkkww.', '.wkwwwkw.', 'wwkwwwkww', 'wwkwwwkww', '.wwkkkww.', '.wwwwwww.', '..wwwww..'],
  walkoff: ['.wwwwwww.', '.wwwwwww.', '.wwwwwww.', '.wwwwwww.', '.wwwwwww.', '..wwwww..', '...www...', '....w....', '.........'] };
const INK = { y: '#ffd23f', w: '#ffffff', k: '#10142a', c: '#8fe3ff', b: '#4f9bff', o: '#ff8c1a' };

/* ---------- layout: 240 pixels tall, any width of 240 or more ---------- */
const V = 240, CW = 4, LEFT = 34, MONTH = 12, MOON = 21, POOL = 155, SUN = 164, TEAM = 166, ROW = 8, FOOT = TEAM + 5 * ROW;
const CAP1 = 208, CAP2 = 224, RIBBON = 209, LEG = 231;
const BG = '#090d1f', NIGHT = '#0f1530', NIGHT2 = '#161e42', DIM = '#9aa4c9', LOSS = '#7680ab', DOT = '#3b4574';
const GAP = '#a0673a', RAIN = '#4f9bff', SNOW = '#ffffff', SUNC = '#e0b83c', GOLD = '#ffd23f';

function columns(data) {
  const y = data.year, n = Math.round((Date.UTC(y + 1, 0, 1) - Date.UTC(y, 0, 1)) / DAY), out = [];
  for (let i = 0; i < n; i++) { const date = new Date(Date.UTC(y, 0, 1) + i * DAY).toISOString().slice(0, 10); out.push({ date, year: y, day: data.days[date] || null }); }
  return out;
}
/* "No data" is a brown diagonal hatch, used for nothing else, so it cannot be read as zero, dry or a day off. */
function hatch(c, x, y, w, h) {
  c.fillStyle = GAP;
  for (let r = 0; r < h; r++) for (let p = 0; p < w; p++) if ((x + p + y + r) % 3 === 0) c.fillRect(x + p, y + r, 1, 1);
}
function paintMural(c, cols, notable, painted) {
  const rect = (x, y, w, h, col) => { if (h > 0) { c.fillStyle = col; c.fillRect(x, y, w, h); } };
  const marks = new Set(notable.map(n => n.date)), many = cols[0].year !== cols[cols.length - 1].year;
  rect(0, 0, cols.length * CW, V, BG);
  cols.forEach((col, i) => {                             // months take turns between two shades
    if (i <= painted) rect(i * CW, SKY, CW, 116, +col.date.slice(5, 7) % 2 ? NIGHT : NIGHT2);
    if (i <= painted) for (let r = 0; r < 5; r++) rect(i * CW, TEAM + r * ROW, CW, 7, NIGHT);
  });
  cols.forEach((col, i) => {
    const x = i * CW, d = col.day, first = col.date.endsWith('-01');
    if (first) { rect(x, MONTH, 1, FOOT - 1 - MONTH, '#2f3a6b'); }
    if (i % 2) for (const f of [0, 32, 60, 90]) rect(x, tempY(f), 1, 1, '#34406f');
    if (i > painted) return;                             // the unwritten part of the wall
    if (!d) { hatch(c, x, SKY, CW, 116); hatch(c, x, POOL - 11, CW, 11); hatch(c, x, SUN - 8, CW, 8); for (let r = 0; r < 5; r++) hatch(c, x, TEAM + r * ROW, CW, 7); return; }
    // moon: lit columns of a four pixel disc, from the right while growing
    const lit = (1 - Math.cos(2 * Math.PI * d.moon)) / 2, k = Math.round(lit * 4);
    for (let p = 0; p < 4; p++) {
      const on = d.moon < 0.5 ? p >= 4 - k : p < k, edge = p === 0 || p === 3;
      rect(x + p, MOON + (edge ? 1 : 0), 1, edge ? 2 : 4, on ? (lit > 0.97 ? '#ffe27a' : '#aab2d6') : '#1d2547');
    }
    if (d.tmax != null && d.tmin != null) for (let f = d.tmin; f <= d.tmax; f++) rect(x, tempY(f), CW, 1, tempColor(f));
    else hatch(c, x, SKY, CW, 116);
    const snow = snowHeight(d.snow), rain = snow ? 0 : rainHeight(d.precip);
    if (d.snow == null || d.precip == null) hatch(c, x, POOL - 11, CW, 11);
    rect(x, POOL - snow, CW, snow, SNOW); rect(x, POOL - rain, CW, rain, RAIN);
    const s = sunHeight(d.daylight); rect(x, SUN - s, CW, s, SUNC);
    TEAMS.forEach((t, r) => {
      const y = TEAM + r * ROW, g = parseGames((d.teams || {})[t.id]);
      if ((d.missing || []).includes(t.id)) { hatch(c, x, y, CW, 7); return; }
      if (!g.length) { rect(x + 1, y + 3, 1, 1, DOT); return; }
      g.slice(0, 2).forEach((m, j) => {
        const gx = x + (g.length > 1 ? j * 2 : 0), w = g.length > 1 ? 1 : 3;
        if (m.result === 'W') { rect(gx, y, w, 7, t.color); if (m.playoff) rect(gx, y, w, 2, GOLD); }
        else rect(gx, y + 5, w, 2, LOSS);
      });
    });
    if (marks.has(col.date)) rect(x + 1, SKY - 1, 2, 1, GOLD);
  });
  if (many) { const x = cols.findIndex(k => k.year !== cols[0].year) * CW; rect(x - 1, MONTH, 1, FOOT - 1 - MONTH, SNOW); }
}

/* opts.prev: last year's data, hung to the left of a wall that has just begun.
   opts.today: 'YYYY-MM-DD' in Chicago. Days before it with no column are shown as "no data". */
const OPENER = 10;
function create(data, makeCanvas, opts) {
  opts = opts || {};
  const prev = opts.prev && opts.prev.year === data.year - 1 ? opts.prev : null;
  const cols = (prev ? columns(prev) : []).concat(columns(data)), edge = prev ? columns(prev).length : 0;
  const notable = (prev ? findNotable(prev) : []).concat(findNotable(data));
  const index = {}; cols.forEach((c, i) => { index[c.date] = i; });
  const stops = notable.map(n => Object.assign({ index: index[n.date] }, n));
  let last = -1; cols.forEach((c, i) => { if (c.day) last = i; });
  let painted = last;                                    // yesterday is only a gap once two mornings have passed
  if (opts.today && last >= 0) cols.forEach((c, i) => { if (utc(c.date) <= utc(opts.today) - 2 * DAY) painted = Math.max(painted, i); });
  const count = Object.keys(data.days).length, full = cols.length - edge, opener = count < full - 7 ? OPENER : 0;
  const mural = makeCanvas(cols.length * CW, V); paintMural(mural.getContext('2d'), cols, notable, painted);
  const ribbons = {};
  function ribbon(year, w) {                             // the whole year, squeezed to one line
    const id = year + ':' + w; if (ribbons[id]) return ribbons[id];
    const list = cols.filter(c => c.year === year), r = makeCanvas(w, 8), c = r.getContext('2d');
    for (let x = 0; x < w; x++) {
      const a = Math.floor(x * list.length / w), b = Math.max(a + 1, Math.floor((x + 1) * list.length / w));
      const v = list.slice(a, b).filter(k => k.day && k.day.tmax != null).map(k => k.day.tmax);
      c.fillStyle = v.length ? tempColor(v.reduce((p, q) => p + q, 0) / v.length) : '#1d2547'; c.fillRect(x, v.length ? 0 : 3, 1, v.length ? 8 : 2);
    }
    return (ribbons[id] = r);
  }
  let small = null;
  function frame(ctx, W, H, sec) {
    const scale = Math.max(1, Math.floor(Math.min(W / 240, H / V)));
    const w = Math.max(240, Math.floor(W / scale));
    if (!small || small.width !== w) small = makeCanvas(w, V);
    const c = small.getContext('2d'), rect = (x, y, a, b, col) => { c.fillStyle = col; c.fillRect(x, y, a, b); };
    const view = w - LEFT, wide = cols.length * CW;
    const now = timeline(sec, Math.max(0, last), last < 0 ? [] : stops, opener);
    const cam = Math.round(Math.max(0, Math.min(wide - view, now.pos * CW - view * 0.55)));
    c.imageSmoothingEnabled = false;
    rect(0, 0, w, V, BG);
    c.drawImage(mural, cam, 0, Math.min(view, wide), V, LEFT, 0, Math.min(view, wide), V);
    // month names: the one that began off screen stays pinned at the left until the next arrives
    cols.forEach((k, i) => {
      if (!k.date.endsWith('-01')) return;
      const m = MONTHS[+k.date.slice(5, 7) - 1], word = edge && m === 'JAN' ? m + ' ' + k.year : m, x = LEFT + i * CW - cam;
      const next = x + new Date(Date.UTC(k.year, +k.date.slice(5, 7), 0)).getUTCDate() * CW, wx = Math.max(x + 2, LEFT + 1);
      if (wx < w && next > wx + word.length * 6 + 1) text(c, word, wx, MONTH, '#c6cdea');
    });
    // falling rain and snow
    for (let i = Math.floor(cam / CW); i <= Math.min(last, (cam + view) / CW); i++) {
      const d = cols[i].day; if (!d) continue;
      const x = LEFT + i * CW - cam, isSnow = d.snow > 0, amount = isSnow ? d.snow * 2 : d.precip * 3;
      if (!(amount > 0)) continue;
      const n = Math.min(8, 1 + Math.round(amount));
      for (let j = 0; j < n; j++) {
        const y = SKY + Math.floor((sec * (isSnow ? 9 : 38) + j * 116 / n + i * 47) % 113);
        const px = x + (j * 3 + i + (isSnow ? Math.floor(sec + j) : 0)) % 4;
        if (px >= LEFT) rect(px, y, 1, isSnow ? 1 : 3, isSnow ? SNOW : '#7db8ff');
      }
    }
    const at = Math.min(cols.length - 1, Math.round(now.pos)), col = cols[at], x = LEFT + at * CW - cam;
    // At a stop the other days step back, so the day itself is what you see.
    if (now.stop || (now.opening && last >= edge)) {
      c.globalAlpha = Math.min(0.62, now.held * 1.6);
      rect(LEFT, MOON, x - LEFT, FOOT - MOON, BG); rect(x + CW, MOON, w - x - CW, FOOT - MOON, BG);
      c.globalAlpha = 1;
    }
    // pinned labels
    rect(0, MONTH, LEFT - 1, FOOT - MONTH, BG);
    text(c, 'MOON', 2, MOON - 2, DIM);
    [90, 60, 32, 0].forEach(f => text(c, String(f).padStart(4), 7, tempY(f) - 3, tempColor(f)));
    text(c, 'WET', 2, POOL - 9, '#7db8ff'); text(c, 'SUN', 2, SUN - 7, SUNC);
    TEAMS.forEach((t, r) => text(c, t.label, 2, TEAM + r * ROW, t.color));
    // the day under the marker
    text(c, 'OAK PARK ' + (now.opening ? data.year : col.year), 2, 2, SNOW);
    if (last >= 0) {
      const d = col.day;
      let side = nice(col.date); if (d && d.tmax != null) side += '  ' + d.tmax + '/' + d.tmin + 'F';
      text(c, side, w - side.length * 6 - 1, 2, d ? SNOW : DIM);
      rect(x - 1, SKY - 1, CW + 2, 1, SNOW);
      if (!now.stop && !now.opening) rect(x - 1, FOOT - 1, CW + 2, 1, SNOW);   // it would touch the big caption
      if (!now.stop) { rect(x - 1, SKY, 1, 3, SNOW); rect(x + CW, SKY, 1, 3, SNOW); }
    }
    const big = (str, y, color) => {                     // double size when it fits, so it reads across a room
      const k = textWidth(str, 2) <= w - 4 ? 2 : 1; text(c, str, Math.max(1, Math.round((w - textWidth(str, k)) / 2)), y + (k === 1 ? 4 : 0), color, k);
    };
    if (now.stop) {
      const s = now.stop, art = SPRITES[s.kind], bob = Math.floor(now.held * 3) % 2;
      const sx = Math.max(LEFT + 2, Math.min(w - 21, x - 7));
      let hi = -99, lo = 199;                            // clear the neighbours too: never cover a day's bar
      for (let i = Math.max(0, at - 3); i <= Math.min(cols.length - 1, at + 3); i++) { const d = cols[i].day; if (d && d.tmax != null && d.tmin != null) { hi = Math.max(hi, d.tmax); lo = Math.min(lo, d.tmin); } }
      const under = hi > -99 && tempY(hi) - 23 < SKY + 2, sy = (hi === -99 ? 74 : under ? tempY(lo) + 4 : tempY(hi) - 22) + bob;
      rect(sx - 1, sy - 1, 20, 20, BG);
      art.forEach((row, r) => { for (let p = 0; p < 9; p++) if (INK[row[p]]) rect(sx + p * 2, sy + r * 2, 2, 2, row[p] === 'k' ? '#5a6cff' : INK[row[p]]); });
      if (s.team) {                                      // a burst for the home side, and its row lights up
        const color = TEAMS.find(t => t.id === s.team).color, r = 14 + (now.held * 16) % 26, row = TEAM + TEAMS.findIndex(t => t.id === s.team) * ROW;
        for (let a = 0; a < 14; a++) { const px = Math.round(sx + 9 + Math.cos(a * 0.449) * r), py = Math.round(sy + 9 + Math.sin(a * 0.449) * r); if (px > LEFT && py > SKY && py < POOL - 13) rect(px, py, 2, 2, a % 2 ? color : GOLD); }
        rect(x - 2, row - 1, 1, 9, SNOW); rect(x + CW + 1, row - 1, 1, 9, SNOW);
      }
      big(s.head, CAP1, SNOW); big(s.sub, CAP2, GOLD);
    } else if (now.opening || last < 0) {
      if (!count) { big(data.year + ' STARTS HERE', CAP1, SNOW); big('FIRST COLUMN SOON', CAP2, GOLD); }
      else { big('DAY ' + (at - edge + 1) + ' OF ' + full, CAP1, SNOW); big(count < YOUNG && prev ? data.year + ' HAS BEGUN' : 'NEWEST DAY ' + nice(col.date), CAP2, GOLD); }
    } else {
      // where this stretch sits in the whole year
      const list = full && col.year === data.year ? full : edge, from = col.year === data.year ? edge : 0, rw = Math.min(w - 8, 365), rx = Math.round((w - rw) / 2);
      c.drawImage(ribbon(col.year, rw), rx, RIBBON);
      const place = i => rx + Math.max(0, Math.min(rw, Math.round((i - from) * rw / list))), a = place(cam / CW), b = place((cam + view) / CW);
      rect(a - 1, RIBBON - 2, b - a + 2, 1, SNOW); rect(a - 1, RIBBON + 9, b - a + 2, 1, SNOW); rect(a - 1, RIBBON - 2, 1, 12, SNOW); rect(b, RIBBON - 2, 1, 12, SNOW);
      for (let m = 0; m < 12; m++) text(c, MONTHS[m][0], Math.round(rx + (m + 0.5) * rw / 12 - 2), RIBBON + 12, +col.date.slice(5, 7) === m + 1 ? SNOW : '#7680ab');
      // legend: all of it when there is room, otherwise two halves taking turns
      const block = (h, color) => p => rect(p, LEG + 7 - h, 3, h, color);
      const half1 = [['WIN', block(7, '#c6cdea')], ['LOSS', block(2, LOSS)], ['NO GAME', p => rect(p + 1, LEG + 3, 1, 1, DIM)], ['RAIN', block(5, RAIN)], ['SNOW', block(5, SNOW)]];
      const half2 = [['PLAYOFF WIN', p => { rect(p, LEG, 3, 7, '#c6cdea'); rect(p, LEG, 3, 2, GOLD); }], ['NO DATA', p => hatch(c, p, LEG, 4, 7)], ['CAPTION', p => rect(p, LEG + 3, 2, 1, GOLD)]];
      const size = keys => keys.reduce((n, k) => n + 6 + k[0].length * 6 + 6, -6), all = half1.concat(half2);
      const keys = size(all) <= w - 4 ? all : Math.floor(sec / 6) % 2 ? half2 : half1;
      let lx = Math.round((w - size(keys)) / 2);
      for (const [word, draw] of keys) { draw(lx); text(c, word, lx + 6, LEG, DIM); lx += 6 + word.length * 6 + 6; }
    }
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = BG; ctx.fillRect(0, 0, W, H);
    ctx.drawImage(small, 0, 0, w, V, Math.floor((W - w * scale) / 2), Math.floor((H - V * scale) / 2), w * scale, V * scale);
    return now;
  }
  return { frame, notable, stops, last, cols, opener, painted };
}

const api = { TEAMS, FONT, SPRITES, CW, V, tempColor, tempY, rainHeight, snowHeight, sunHeight, moonAt, moonPhase, daylight, parseGames, drySpell, winStreak, findNotable, timeline, SKYLINE: { BG, NIGHT, NIGHT2, LOSS, DOT, GAP, WIN: TEAMS.map(t => t.color), RAIN, SNOW, SUNC }, columns, create };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Wall = api;
})(typeof window !== 'undefined' ? window : globalThis);
