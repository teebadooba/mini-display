/* interrupt.js: when something rare is happening outside right now, the screen breaks in with a pixel scene and one line of text.
   Plain script, no dependencies. In a page it defines window.Interrupts. In node it exports the same object, for the tests.
   This is a decoration. It is not a warning system: a quiet screen never means that the weather is safe. */
(function () {
'use strict';
const HOME = {lat: 41.885, lon: -87.785, zone: 'America/Chicago', county: 'ILC031', same: '017031'};  // Cook County, Illinois, in the two codes the Weather Service uses
const MIN = 6e4, HOUR = 36e5, DAY = 864e5, RAD = Math.PI / 180;

// ---- the table of triggers
// source: which feed. priority: higher wins. again: minutes before the same event may show again (Infinity: once only).
// cool: minutes before a different event of the same trigger may show. hold: seconds on screen. quiet: [from hour, to hour] local, or null.
// urgent: may break into a celebration or a lower scene, and is not held back by the ten-minute rest between interruptions.
const NIGHT = [23, 7];
const TRIGGERS = {
  tornado:   {source: 'alerts', events: ['Tornado Warning'], priority: 100, again: 3, cool: 0, hold: 60, quiet: null, urgent: true},
  severe:    {source: 'alerts', events: ['Severe Thunderstorm Warning'], priority: 90, again: 10, cool: 0, hold: 45, quiet: null, urgent: true},
  squall:    {source: 'alerts', events: ['Snow Squall Warning'], priority: 80, again: 15, cool: 0, hold: 40, quiet: NIGHT, urgent: true},
  aurora:    {source: 'space', priority: 70, again: 60, cool: 60, hold: 40, quiet: [1, 7]},
  iss:       {source: 'orbit', priority: 65, again: Infinity, cool: 30, hold: 40, quiet: NIGHT},
  winter:    {source: 'alerts', events: ['Winter Storm Warning', 'Blizzard Warning'], priority: 60, again: 180, cool: 30, hold: 35, quiet: NIGHT},
  lightning: {source: 'station', priority: 55, again: 60, cool: 60, hold: 30, quiet: NIGHT},
  cold:      {source: 'alerts', events: ['Extreme Cold Warning'], priority: 50, again: 240, cool: 60, hold: 30, quiet: NIGHT},
  fog:       {source: 'alerts', events: ['Dense Fog Advisory'], priority: 45, again: 240, cool: 60, hold: 30, quiet: NIGHT},
  snow:      {source: 'station', priority: 40, again: Infinity, cool: 0, hold: 40, quiet: NIGHT},
  sky:       {source: 'calendar', priority: 30, again: Infinity, cool: 60, hold: 40, quiet: NIGHT},
};
const REST = 10;          // minutes between any two interruptions that are not urgent
const AURORA_KP = 7;      // NOAA scale G3 is Kp 7; see README for the source
const AURORA_CHANCE = 10; // percent in the ovation grid just north of here; a starting guess
const ISS_HIGH = 40;      // degrees: only passes that climb at least this high

// ---- small helpers
const ms = s => { const n = Date.parse(s || ''); return Number.isFinite(n) ? n : NaN };
const local = (at, zone = HOME.zone) => {
  const p = {}; for (const x of new Intl.DateTimeFormat('en-US', {timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric'}).formatToParts(new Date(at))) p[x.type] = +x.value;
  return {y: p.year, m: p.month, d: p.day, h: p.hour, min: p.minute};
};
const isQuiet = (quiet, at) => { if (!quiet) return false; const h = local(at).h, [a, b] = quiet; return a > b ? h >= a || h < b : h >= a && h < b };
const COMPASS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
const compass = deg => COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

// ---- the engine: which candidate, if any, may show now. It knows nothing about feeds or drawing.
// A candidate is {trigger, key, scene, line, ends, rank}. ctx: {on: the candidate on screen or null, busy: a celebration is on, late: the owner asked for tonight's late sky events}.
class Engine {
  constructor(memory) {
    const m = memory && typeof memory === 'object' ? memory : {};
    this.shown = m.shown && typeof m.shown === 'object' ? {...m.shown} : {};
    this.last = m.last && typeof m.last === 'object' ? {...m.last} : {};
    this.rested = +m.rested || 0;
  }
  why(c, now, ctx = {}) {  // '' when it may show, else the reason it may not
    const t = TRIGGERS[c && c.trigger]; if (!t || !c.key || !c.line) return 'not a trigger';
    if (c.ends && c.ends <= now) return 'over';
    if (isQuiet(t.quiet, now) && !(c.nightOnly && ctx.late)) return 'quiet hours';
    if (c.cloudy) return 'cloudy';
    const past = x => typeof x === 'number' && (t.again === Infinity || x <= now + MIN) ? x : undefined;  // a stamp from a clock that ran ahead must not hold back a warning
    const before = past(this.shown[c.key]), last = past(this.last[c.trigger]);
    if (before !== undefined && (t.again === Infinity || now - before < t.again * MIN)) return 'cool-down';
    if (before === undefined && last !== undefined && last <= now + MIN && now - last < t.cool * MIN) return 'cool-down';
    if (!t.urgent && this.rested <= now + MIN && now - this.rested < REST * MIN) return 'rest';
    if (ctx.busy && !t.urgent) return 'busy';
    if (ctx.on && !(t.urgent && t.priority > TRIGGERS[ctx.on.trigger].priority)) return 'busy';
    return '';
  }
  pick(list, now, ctx) {
    return list.filter(c => !this.why(c, now, ctx)).sort((a, b) => TRIGGERS[b.trigger].priority - TRIGGERS[a.trigger].priority || (a.rank || 0) - (b.rank || 0))[0] || null;
  }
  mark(c, now) {
    this.shown[c.key] = now; this.last[c.trigger] = now; this.rested = now;
    for (const k in this.shown) if (now - this.shown[k] > 400 * DAY) delete this.shown[k];
  }
  memory() { return {shown: this.shown, last: this.last, rested: this.rested} }
}

// ---- National Weather Service alerts for the point. The words shown are the headline field, character for character.
// Field names and allowed values: NWS CAP v1.2 guide (weather.gov/media/alert/CAP_v12_guide_05-16-2017.pdf). AUDIT.md says which parts no page confirmed.
const vtecs = p => { const v = (p.parameters || {}).VTEC; return (Array.isArray(v) ? v : [v]).flatMap(x => String(x || '').split(/\s+/)).map(x => /^\/([A-Z])\.([A-Z]{3})\.([A-Z]{4}\.[A-Z]{2}\.[A-Z]\.\d{4})/.exec(x)).filter(Boolean) };
const OVER = ['CAN', 'EXP', 'UPG'];  // cancelled, expired, replaced by a higher warning
const alertKey = f => {  // updates to one warning share its VTEC office, type and number
  const v = vtecs(f.properties), m = v.find(x => !OVER.includes(x[2])) || v[0], y = local(ms(f.properties.sent) || 0).y;
  return m ? m[3] + '.' + y : String(f.properties.id || f.id || '');
};
const inRing = (ring, x, y) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [a, b] = ring[i], [u, v] = ring[j]; if (b > y !== v > y && x < (u - a) * (y - b) / (v - b) + a) c = !c } return c };
const inShape = (rings, x, y) => inRing(rings[0], x, y) && !rings.slice(1).some(r => inRing(r, x, y));
function elsewhere(f, zones = []) {  // true only when the alert itself shows that home is outside it; otherwise the service's own answer for the point is trusted
  const g = f.geometry, q = f.properties.geocode || {};
  try { const shapes = g && (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : null); if (shapes && shapes.length && shapes.every(r => r[0].length > 3)) return !shapes.some(r => inShape(r, HOME.lon, HOME.lat)) } catch {}
  if (Array.isArray(q.SAME) && q.SAME.length) return !q.SAME.includes(HOME.same);
  const known = [HOME.county, ...zones], u = Array.isArray(q.UGC) ? q.UGC : [], sure = u.filter(x => /^..C/.test(x) || zones.length);
  return u.length > 0 && sure.length === u.length && !u.some(x => known.includes(x));
}
const live = (p, now) => {  // in force at this moment, by every field that can say otherwise
  if (p.status !== 'Actual' || !['Alert', 'Update'].includes(p.messageType)) return false;
  if (p.urgency === 'Past' || p.response === 'AllClear') return false;  // how the service marks a part that has ended inside an update
  const v = vtecs(p); if (v.some(x => x[1] === 'T') || v.length && v.every(x => OVER.includes(x[2]))) return false;
  if (/\bTEST\b/.test(p.headline || '') || /this is (only )?a test/i.test((p.headline || '') + ' ' + (p.description || ''))) return false;
  const stop = [ms(p.ends), ms(p.expires)].filter(Boolean), starts = ms(p.onset) || ms(p.effective);
  return stop.length > 0 && Math.min(...stop) > now && !(starts && starts > now);  // a warning for tonight waits until tonight
};
function readAlerts(body, now, zones) {
  if (!body || !Array.isArray(body.features)) return [];
  const all = body.features.filter(f => f && f.properties && typeof f.properties === 'object'), gone = new Set(), newest = {};
  for (const f of all) if (f.properties.status === 'Actual') {  // what a later message replaces or cancels, and the latest word on each numbered warning
    for (const r of Array.isArray(f.properties.references) ? f.properties.references : []) if (r) for (const x of [r.identifier, r['@id']]) if (x) gone.add(x);
    if (elsewhere(f, zones)) continue; const k = alertKey(f), at = ms(f.properties.sent) || 0; if (!newest[k] || at > newest[k].at || at === newest[k].at && live(f.properties, now)) newest[k] = {at, f};  // one message can end a warning for one place and continue it for another
  }
  const out = [];
  for (const {f} of Object.values(newest)) {
    const p = f.properties, trigger = Object.keys(TRIGGERS).find(k => (TRIGGERS[k].events || []).includes(p.event));
    if (!trigger || gone.has(p.id) || gone.has(p['@id']) || gone.has(f.id) || !live(p, now)) continue;
    const line = typeof p.headline === 'string' && p.headline.trim() ? p.headline : p.event;
    out.push({trigger, key: alertKey(f), scene: trigger, line, lead: p.event, ends: Math.min(...[ms(p.ends), ms(p.expires)].filter(Boolean))});
  }
  return out;
}

// ---- the nearest weather station: a thunderstorm now, and the first snow of the season.
const season = at => { const l = local(at); return l.m >= 7 ? l.y : l.y - 1 };
// The word "first" needs proof. `watch` remembers since when this display has been reading and whether there was a gap of over three days.
function watchSnow(watch, now) {
  const s = season(now), w = watch && watch.season === s ? {...watch} : {season: s, since: now, seen: now, gap: false, snowed: false};
  if (now - w.seen > 3 * DAY && local(now).m !== 9) w.gap = true;
  w.seen = now; return w;
}
const snowProof = w => { const l = local(w.since); return !w.gap && !w.snowed && l.y === w.season && l.m <= 10 };  // reading since October or earlier
function readStation(body, now, watch) {
  const p = body && body.properties, out = []; if (!p) return out;
  const at = ms(p.timestamp); if (!at || now - at > 90 * MIN || at - now > 10 * MIN) return out;
  const coded = String(p.rawMessage || '').split(' RMK')[0].replace(/^.*?\d{6}Z/, '').split(/\s+/).flatMap(g => [  // the service often leaves presentWeather empty when the METAR itself reports thunder or snow
    /^(\+|-|VC)?TS(RA|DZ|SN|SG|PL|GS|GR|UP)*$/.test(g) && {weather: 'thunderstorms', rawString: g}, /^[+-]?(SH|TS)?(RA|DZ|SG|PL|GS|GR|UP)*SN(RA|DZ|SG|PL|GS|GR|UP)*$/.test(g) && {weather: 'snow', rawString: g}]);
  const seen = (Array.isArray(p.presentWeather) ? p.presentWeather : []).concat(coded).filter(w => w && typeof w === 'object'), text = String(p.textDescription || '').toLowerCase();
  const id = /([A-Z0-9]{3,5})$/.exec(String(p.station || '')), where = p.stationName || (id ? id[1] : 'the nearest weather station');
  const near = w => w.inVicinity === true || /^VC/.test(w.rawString || ''), storms = seen.filter(w => /thunder/i.test(w.weather)), far = storms.length ? storms.every(near) : /vicinity/.test(text);
  if (storms.length || /thunder/.test(text)) out.push({trigger: 'lightning', key: 'thunder', scene: 'lightning', line: 'Thunderstorm reported ' + (far ? 'near ' : 'at ') + where + '.', ends: at + 90 * MIN});
  const falling = seen.some(w => /^snow/i.test(w.weather) && !/blowing|drifting/i.test(w.modifier || '') && !near(w)) || !seen.length && /\bsnow\b/.test(text.replace(/(blowing|drifting) snow/g, '')) && !/vicinity/.test(text);  // wind lifting old snow is not snowfall
  if (watch && watch.first && now - watch.first > 12 * HOUR) watch.snowed = true;  // a first snow that fell unseen in quiet hours must not make the next one "first"
  if (falling) {
    if (watch && snowProof(watch) && !watch.first) watch.first = now;
    if (watch && snowProof(watch)) out.push({trigger: 'snow', key: 'snow-' + season(at), scene: 'snow', line: 'First snow of the season, reported at ' + where + '.', ends: at + 90 * MIN});
    else if (watch) watch.snowed = true;
  }
  return out;
}

// ---- cloud: the forecast grid's skyCover, by the rule in clear_sky_design.md. Returns 'clear', 'cloudy' or 'unknown'.
const span = v => {
  const [a, d] = String(v || '').split('/'), m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/.exec(d || ''), s = ms(a);
  return m && s ? [s, s + (+(m[1] || 0) * 24 + +(m[2] || 0)) * HOUR + +(m[3] || 0) * MIN] : null;
};
function clouds(grid, from, to, limit = 40) {
  const p = grid && grid.properties, sc = p && p.skyCover; if (!sc || !Array.isArray(sc.values) || !(to > from)) return 'unknown';
  const made = ms(p.updateTime); if (!made || from - made > 12 * HOUR) return 'unknown';
  if (sc.uom && !/percent/.test(sc.uom)) return 'unknown';
  let sum = 0, time = 0, worst = 0;
  for (const e of sc.values) {
    if (!e) continue; const s = span(e.validTime); if (!s) continue; const o = Math.min(s[1], to) - Math.max(s[0], from); if (o <= 0) continue;
    if (typeof e.value !== 'number') return 'unknown';
    sum += e.value * o; time += o; worst = Math.max(worst, e.value);
  }
  if (time < .8 * (to - from)) return 'unknown';
  return sum / time < limit && worst <= 60 ? 'clear' : 'cloudy';
}

// ---- the 2027 calendar: only the ranked events, only inside their window, only when the next hour is forecast clear.
const SCENE = {'meteor shower': 'meteor', opposition: 'planet', 'full moon': 'moon', pairing: 'pairing', 'greatest elongation': 'twilight', 'near miss': 'twilight'};
const clock = s => { const h = /^\d+:\d\d [ap]m/.exec(s || ''), m = /^(\d\d):(\d\d)/.exec(s || ''); return h ? h[0] : m ? (+m[1] % 12 || 12) + ':' + m[2] + (+m[1] < 12 ? ' am' : ' pm') : '' };
function whereLine(e, a, b) {  // the calendar gives the direction at the best moment. In a long window the text must say when that is.
  const bits = String(e.where_to_look || '').split(/[.;]/).map(x => x.trim()).filter(Boolean); let w = (bits[0] || '').replace(/,? about \d+ degrees above the horizon/, '').replace(/, with .*/, ''); if (!w) return '';  // short enough to read across a room
  if (e.kind === 'meteor shower') { w = bits[1] || w; return ' ' + w[0].toUpperCase() + w.slice(1) + '.' }  // where to face, not where the radiant is
  const best = clock(e.best_local || e.local_time); if (b - a > 2 * HOUR && best && !/ at \d/.test(w)) w += ', at ' + best;
  return ' ' + w + '.';
}
const nightOnly = (a, b) => { for (let t = a; t < b; t += 15 * MIN) if (!isQuiet(TRIGGERS.sky.quiet, t)) return false; return isQuiet(TRIGGERS.sky.quiet, b - 1) };  // never outside quiet hours
const nightOf = at => { const l = local(at - 12 * HOUR); return l.y + '-' + l.m + '-' + l.d };  // a night runs from noon to noon
function lateTonight(cal, now) { return ((cal && Array.isArray(cal.events) && cal.events) || []).filter(e => e && e.night_rank && e.worth_going_outside && SCENE[e.kind] && !/not safe/i.test(e.title + ' ' + e.visibility) && ms(e.window_end_utc) > now && nightOf(ms(e.window_start_utc)) === nightOf(now) && nightOnly(ms(e.window_start_utc), ms(e.window_end_utc)))[0] || null }
function readCalendar(cal, now, grid) {
  const out = []; if (!cal || !Array.isArray(cal.events)) return out;
  for (const e of cal.events) {
    if (!e || typeof e.title !== 'string' || /not safe/i.test(e.title + ' ' + e.visibility)) continue;
    const a = ms(e.window_start_utc), b = ms(e.window_end_utc);
    if (!e.night_rank || !e.worth_going_outside || !SCENE[e.kind] || !(now >= a && now < b)) continue;
    const sky = clouds(grid, now, Math.min(b, now + HOUR), e.kind === 'meteor shower' ? 30 : 40);
    const line = e.title + '.' + whereLine(e, a, b);
    const planet = (/Saturn|Jupiter|Mars|Venus|Mercury/.exec(e.title) || [''])[0].toLowerCase();
    out.push({trigger: 'sky', key: 'sky-' + e.id, scene: SCENE[e.kind], line, ends: b, rank: e.night_rank, nightOnly: nightOnly(a, b), cloudy: sky !== 'clear', sky, planet});
  }
  return out;
}

// ---- northern lights
const number = v => { const n = typeof v === 'string' && v.trim() ? +v : v; return typeof n === 'number' && Number.isFinite(n) ? n : NaN };
const utc = s => ms(/Z$/.test(s || '') ? s : String(s || '').replace(' ', 'T') + 'Z');
function readKp(body, now) {  // the old shape is a table with a heading row, the new one (since spring 2026) a list of objects
  if (!Array.isArray(body) || !body.length) return NaN; let rows;
  if (Array.isArray(body[0])) { const h = body[0].map(x => String(x).toLowerCase()), t = h.indexOf('time_tag'), k = h.indexOf('kp'); if (t < 0 || k < 0) return NaN; rows = body.slice(1).filter(Array.isArray).map(r => [utc(r[t]), number(r[k])]) }
  else rows = body.map(r => [utc(r && r.time_tag), number(r && (r.Kp !== undefined ? r.Kp : r.kp))]);
  rows = rows.filter(r => r[0] && r[0] <= now && r[1] >= 0 && r[1] <= 9).sort((a, b) => b[0] - a[0]);
  return rows.length && now - rows[0][0] <= 6 * HOUR ? rows[0][1] : NaN;  // each reading covers the three hours after its time
}
function readOvation(body, now) {  // highest chance in percent, 42 to 48 north, within 5 degrees of here; NaN when missing or old
  if (!body || !Array.isArray(body.coordinates)) return NaN; const at = ms(body['Forecast Time']); if (!at || Math.abs(now - at) > 3 * HOUR) return NaN;
  const lon = HOME.lon + 360; let best = NaN;
  for (const c of body.coordinates) if (Array.isArray(c) && c[1] >= 42 && c[1] <= 48 && Math.abs(c[0] - lon) <= 5 && !(c[2] <= best)) best = c[2];
  return best;
}
function readAurora(kp, ovation, now, grid) {
  const k = readKp(kp, now), o = readOvation(ovation, now);
  if (!(k >= AURORA_KP) || o < AURORA_CHANCE || sunHeight(now) > -12) return [];  // with no fresh ovation reading, Kp alone decides
  const l = local(now - 12 * HOUR), sky = clouds(grid, now, now + HOUR);
  return [{trigger: 'aurora', key: 'aurora-' + l.y + '-' + l.m + '-' + l.d, scene: 'aurora', line: 'Northern lights are possible now. Kp is ' + (Math.round(k * 10) / 10) + '. Look north.', ends: now + HOUR, cloudy: sky !== 'clear', sky}];
}

// ---- the Sun and the Space Station. A mean orbit with the slow drifts from the Earth's bulge, not the full SGP4: see README for the measured error.
const wrap = (x, m = 2 * Math.PI) => ((x % m) + m) % m;
const siderial = at => wrap((280.46061837 + 360.98564736629 * (at / DAY + 2440587.5 - 2451545)) * RAD);
function sun(at) {  // unit vector from the Earth to the Sun
  const n = at / DAY + 2440587.5 - 2451545, g = (357.528 + .9856003 * n) * RAD, l = (280.46 + .9856474 * n + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * RAD, e = 23.439 * RAD;
  return [Math.cos(l), Math.cos(e) * Math.sin(l), Math.sin(e) * Math.sin(l)];
}
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function frameAt(at, o = HOME) {  // up, north, east and the watcher's place in kilometres
  const f = 1 / 298.257223563, e2 = f * (2 - f), la = o.lat * RAD, t = siderial(at) + o.lon * RAD, sl = Math.sin(la), cl = Math.cos(la), s = Math.sin(t), c = Math.cos(t), N = 6378.137 / Math.sqrt(1 - e2 * sl * sl);
  return {up: [cl * c, cl * s, sl], north: [-sl * c, -sl * s, cl], east: [-s, c, 0], at: [N * cl * c, N * cl * s, N * (1 - e2) * sl]};
}
const sunHeight = at => Math.asin(dot(sun(at), frameAt(at).up)) / RAD;
function readOrbit(text) {  // two-line elements, or CelesTrak's CSV
  const lines = String(text || '').replace(/^\uFEFF/, '').replace(/"/g, '').trim().split(/\r?\n/).map(l => l.trimEnd()), a = lines.find(l => /^1 25544/.test(l)), b = lines.find(l => /^2 25544/.test(l)); let o = null;
  if (a && b) {
    const y = +a.slice(18, 20); o = {epoch: Date.UTC(y < 57 ? 2000 + y : 1900 + y, 0, 1) + (+a.slice(20, 32) - 1) * DAY, dot: +a.slice(33, 43),
      inc: +b.slice(8, 16), node: +b.slice(17, 25), ecc: +('0.' + b.slice(26, 33)), peri: +b.slice(34, 42), mean: +b.slice(43, 51), n: +b.slice(52, 63)};
  } else if (/MEAN_MOTION/.test(lines[0])) {
    const h = lines[0].split(','), r = (lines.slice(1).find(l => l.split(',')[h.indexOf('NORAD_CAT_ID')] === '25544') || '').split(','), g = k => r[h.indexOf(k)];
    if (r.length > 5) o = {epoch: utc(g('EPOCH')), dot: +g('MEAN_MOTION_DOT'), inc: +g('INCLINATION'), node: +g('RA_OF_ASC_NODE'), ecc: +g('ECCENTRICITY'), peri: +g('ARG_OF_PERICENTER'), mean: +g('MEAN_ANOMALY'), n: +g('MEAN_MOTION')};
  }
  return o && Object.values(o).every(Number.isFinite) && o.n > 14 && o.n < 17 ? o : null;
}
function station(o, at) {  // place in kilometres
  const J2 = 1.082616e-3, R = 6378.135, KE = .0743669161, n0 = o.n * 2 * Math.PI / 1440, ci = Math.cos(o.inc * RAD), si = Math.sin(o.inc * RAD), b = Math.sqrt(1 - o.ecc * o.ecc);
  const a1 = Math.pow(KE / n0, 2 / 3), d1 = .75 * J2 * (3 * ci * ci - 1) / (b * b * b) / (a1 * a1), a0 = a1 * (1 - d1 / 3 - d1 * d1), n = n0 / (1 + .75 * J2 * (3 * ci * ci - 1) / (b * b * b) / (a0 * a0));
  const a = Math.pow(KE / n, 2 / 3), k = 1.5 * J2 * n / Math.pow(a * b * b, 2), t = (at - o.epoch) / MIN, d = t / 1440;
  const node = o.node * RAD - k * ci * t, peri = o.peri * RAD + k * (2 - 2.5 * si * si) * t, M = wrap(o.mean * RAD + (n + k * b * (1 - 1.5 * si * si)) * t + 2 * Math.PI * o.dot * d * d);
  let E = M; for (let i = 0; i < 6; i++) E = M + o.ecc * Math.sin(E);
  const v = Math.atan2(b * Math.sin(E), Math.cos(E) - o.ecc), u = v + peri; let r = a * (1 - o.ecc * Math.cos(E));
  const p = a * b * b; r += .25 * J2 / p * si * si * Math.cos(2 * u);  // the largest short wobble in height
  const x = u - .125 * J2 / (p * p) * (7 * ci * ci - 1) * Math.sin(2 * u), nd = node + .75 * J2 / (p * p) * ci * Math.sin(2 * u), i = o.inc * RAD + .75 * J2 / (p * p) * ci * si * Math.cos(2 * u);
  const cu = Math.cos(x), su = Math.sin(x), cn = Math.cos(nd), sn = Math.sin(nd);
  return [r * R * (cu * cn - su * Math.cos(i) * sn), r * R * (cu * sn + su * Math.cos(i) * cn), r * R * su * Math.sin(i)];
}
function look(o, at) {  // where it stands in the sky here, and whether sunlight is on it
  const f = frameAt(at), s = station(o, at), v = s.map((x, i) => x - f.at[i]), d = Math.hypot(...v), h = Math.asin(dot(v, f.up) / d) / RAD, az = wrap(Math.atan2(dot(v, f.east), dot(v, f.north))) / RAD;
  const q = sun(at), along = dot(s, q), off = Math.sqrt(Math.max(0, dot(s, s) - along * along));
  return {height: h, az, km: d, lit: along > 0 || off > 6378};
}
function readPass(o, now, grid) {
  if (!o || Math.abs(now - o.epoch) > 5 * DAY || sunHeight(now) > -6) return [];
  const here = look(o, now); if (!here.lit || here.height < 10) return [];
  let a = now, b = now, top = here.height; const good = t => { const l = look(o, t); if (l.height < 10 || !l.lit) return false; top = Math.max(top, l.height); return true };
  while (a > now - 10 * MIN && good(a - 1e4)) a -= 1e4; while (b < now + 10 * MIN && good(b + 1e4)) b += 1e4;
  if (top < ISS_HIGH || b - now < MIN) return [];
  const sky = clouds(grid, now, now + 15 * MIN);
  return [{trigger: 'iss', key: 'iss-' + Math.round((a + b) / 2 / (10 * MIN)), scene: 'iss', line: 'The Space Station is crossing the sky now. Look ' + compass(here.az) + '.', ends: b, cloudy: sky !== 'clear', sky}];
}

// ==== from here on: drawing. Every dot is a whole square; one dot is a whole number of screen pixels. ====
// 5 by 7 letters, one byte a column, lowest bit at the top, from the space to the tilde
const FONT = '0000000000 00005F0000 0007000700 147F147F14 242A7F2A12 2313086462 3649552250 0005030000 001C224100 0041221C00 14083E0814 08083E0808 0050300000 0808080808 0060600000 2010080402 3E5149453E 00427F4000 4261514946 2141454B31 1814127F10 2745454539 3C4A494930 0171090503 3649494936 064949291E 0036360000 0056360000 0814224100 1414141414 0041221408 0201510906 324979413E 7E1111117E 7F49494936 3E41414122 7F4141221C 7F49494941 7F09090901 3E4149497A 7F0808087F 00417F4100 2040413F01 7F08142241 7F40404040 7F020C027F 7F0408107F 3E4141413E 7F09090906 3E4151215E 7F09192946 4649494931 01017F0101 3F4040403F 1F2040201F 3F4038403F 6314081463 0708700807 6151494543 007F414100 0204081020 0041417F00 0402010204 4040404040 0001020400 2054545478 7F48444438 3844444420 384444487F 3854545418 087E090102 0C5252523E 7F08040478 00447D4000 2040443D00 7F10284400 00417F4000 7C04180478 7C08040478 3844444438 7C14141408 081414187C 7C08040408 4854545420 043F444020 3C4040207C 1C2040201C 3C4030403C 4428102844 0C5050503C 4464544C44 0008364100 00007F0000 0041360800 0804081008'.split(' ').map(h => h.match(/../g).map(x => parseInt(x, 16)));
for (const [ch, cols] of Object.entries({g: [0x38, 0x144, 0x144, 0x144, 0xFC], j: [0x80, 0x100, 0x104, 0xFD, 0], p: [0x1FC, 0x44, 0x44, 0x44, 0x38], q: [0x38, 0x44, 0x44, 0x44, 0x1FC], y: [0x3C, 0x140, 0x140, 0x140, 0xFC]})) FONT[ch.charCodeAt(0) - 32] = cols;  // tails that hang below the line
function pack(text, cols) {  // break at spaces; a word longer than the line is split, never dropped
  const out = []; let line = '';
  for (let w of String(text).split(/\s+/).filter(Boolean)) {
    while (w.length > cols) { if (line) { out.push(line); line = '' } out.push(w.slice(0, cols)); w = w.slice(cols) }
    if (!line) line = w; else if (line.length + 1 + w.length <= cols) line += ' ' + w; else { out.push(line); line = w }
  }
  if (line) out.push(line); return out;
}
function fold(text, cols) {  // the same number of lines, but as even as they can be, so no single word is left alone at the end
  const best = pack(text, cols), long = Math.max(0, ...String(text).split(/\s+/).map(w => w.length)); let c = cols; if (long > cols) return best;
  while (c - 1 >= long && pack(text, c - 1).length === best.length) c--; return pack(text, c);
}
// The largest whole size that stays inside its share of the picture; always all of the text, in order. `lead` (the alert's event name) gets its own lines when the text begins with it.
function setType(text, W, H, share, lead = '') {
  const flat = String(text).replace(/\s+/g, ' ').trim(), top = lead && flat.startsWith(lead + ' ') ? lead : '', rest = top ? flat.slice(top.length + 1) : flat, cols = s => Math.floor((W - 12) / (6 * s));
  for (let s = 4; s >= 1; s--) for (const b of top ? [s + 1, s] : [s]) {
    const a = top ? fold(top, cols(b)) : [], c = fold(rest, cols(s)), h = a.length * 10 * b + c.length * 10 * s + 9; if (h <= H * share && !(top && b > s && a.length > 1 && h > H * .5) || s === 1 && b === 1) return {s, lines: a.concat(c), sizes: a.map(() => b).concat(c.map(() => s)), leads: a.length, h};
  }
}
const rnd = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) };
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

class Art {
  constructor(ctx, W, H) { this.x = ctx; this.W = W; this.H = H; this.keep = {} }
  r(x, y, w, h, c) { this.x.fillStyle = c; this.x.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)) }
  disc(x, y, r, c) { x = Math.round(x); y = Math.round(y); this.x.fillStyle = c; for (let j = -Math.floor(r); j <= r; j++) { const w = Math.floor(Math.sqrt(r * r - j * j)); this.x.fillRect(x - w, y + j, 2 * w + 1, 1) } }
  oval(x, y, a, b, c) { x = Math.round(x); y = Math.round(y); this.x.fillStyle = c; for (let j = -Math.floor(b); j <= b; j++) { const w = Math.floor(a * Math.sqrt(1 - j * j / (b * b))); this.x.fillRect(x - w, y + j, 2 * w + 1, 1) } }
  line(x, y, u, v, c, w = 1) { const n = Math.max(1, Math.ceil(Math.max(Math.abs(u - x), Math.abs(v - y)))); this.x.fillStyle = c; for (let i = 0; i <= n; i++) this.x.fillRect(Math.round(x + (u - x) * i / n), Math.round(y + (v - y) * i / n), w, w) }
  see(a, f) { this.x.globalAlpha = a; f(); this.x.globalAlpha = 1 }
  still(name, f) {  // a layer that never moves is drawn once
    let c = this.keep[name]; if (!c) { c = document.createElement('canvas'); c.width = this.W; c.height = this.H; const a = new Art(c.getContext('2d'), this.W, this.H); f(a); this.keep[name] = c } this.x.drawImage(c, 0, 0);
  }
  sky(cols, h = this.H) {  // flat bands with a dithered edge
    const n = cols.length - 1, x = this.x; for (let y = 0; y < h; y++) { const p = y / h * n, i = Math.min(n - 1, Math.floor(p)), k = (p - i) * 16; this.r(0, y, this.W, 1, cols[i]); x.fillStyle = cols[i + 1]; for (let q = 0; q < 4; q++) if (BAYER[(y & 3) * 4 + q] < k) for (let u = q; u < this.W; u += 4) x.fillRect(u, y, 1, 1) }
  }
  stars(t, n, h, c = '#cfd8ff') { for (let i = 0; i < n; i++) { const b = rnd(i + 5), on = Math.sin(t * (1 + b) + i * 9) > -.7; if (on) this.r(rnd(i) * this.W, rnd(i + 900) * h, b > .93 ? 2 : 1, b > .93 ? 2 : 1, b > .6 ? c : '#6673a8') } }
  puff(x, y, r, c, seed = 0) { for (let i = 0; i < 6; i++) this.disc(x + (i - 2.5) * r * .62, y + (rnd(seed + i) - .5) * r * .6, r * (.55 + .4 * rnd(seed + i + 40)), c) }
  tree(x, y, h, c, lean = 0) { this.line(x, y, x + lean, y - h * .5, c, 2); for (let i = 0; i < 5; i++) this.disc(x + lean * (1 + i * .15) + (rnd(x + i) - .5) * h * .5, y - h * (.5 + .1 * i), h * .2, c) }
  bare(x, y, h, c, lean = 0) { this.line(x, y, x + lean * .4, y - h * .5, c, 2); for (let i = 0; i < 6; i++) { const s = i & 1 ? 1 : -1, b = y - h * (.28 + .09 * i); this.line(x + lean * .3, b, x + s * h * (.34 - .035 * i) + lean, b - h * .27, c) } this.line(x + lean * .4, y - h * .5, x + lean, y - h, c) }
  pine(x, y, h, c, top) { for (let i = 0; i < h; i++) { const w = Math.floor((i % (h / 3)) * .28 + i * .2); this.r(x - w, y - h + i, 2 * w + 1, 1, top && i % Math.floor(h / 3) < 3 ? top : c) } this.r(x - 1, y, 2, 3, '#20160f') }
  house(x, y, w, h, o = {}) {  // a bungalow: low roof, porch, chimney
    const {wall = '#5b3528', roof = '#2f2430', lit = '#ffc764', snow = 0} = o, rh = Math.round(w * .28);
    this.r(x + w * .72, y - h - rh, 5, rh, '#46291f'); this.r(x, y - h, w, h, wall);
    for (let i = 0; i < rh; i++) { const q = Math.round((w / 2 + 4) * (1 - i / rh * .8)); this.r(x + w / 2 - q, y - h - i, 2 * q, 1, i >= rh - 1 - snow ? '#eef4ff' : roof) }
    if (snow) { this.r(x - 4, y - h - snow + 1, w + 8, snow, '#e2ebfa'); this.r(x + w * .72 - 1, y - h - rh - 2, 7, 2, '#eef4ff') }
    this.r(x + 5, y - h + 5, w * .3, h * .42, '#1d1620'); this.r(x + 6, y - h + 6, w * .3 - 2, h * .42 - 2, lit); this.r(x + 5 + w * .15, y - h + 5, 1, h * .42, '#1d1620');
    this.r(x + w * .62, y - h * .68, w * .18, h * .68, '#241a1c'); this.r(x + w * .62 + 1, y - h * .6, w * .18 - 2, 4, lit);
  }
  town(y, c, lit, seed = 1, scale = 1) { let x = -6, i = seed; while (x < this.W) { const w = (16 + 16 * rnd(i)) * scale, h = (9 + 9 * rnd(i + 70)) * scale; this.r(x, y - h, w, h, c); for (let k = 0; k < w / 2; k++) this.r(x + k, y - h - Math.min(k, w / 2 - k) * .7, 2, w / 3, c); for (let k = 0; k < w / 2; k++) this.r(x + w / 2 - k, y - h - (w / 2 - k) * .5, 2 * k + 1, 1, c); if (rnd(i + 31) > .35) this.r(x + w * .3, y - h * .65, 3 * scale, 3 * scale, lit); x += w + 3 + 9 * rnd(i + 11); i++ } }
  rain(t, n, slant, c, speed = 260, len = 7) { const H = this.H, W = this.W; for (let i = 0; i < n; i++) { const y = (rnd(i) * H + t * speed * (.8 + .4 * rnd(i + 7))) % (H + 20) - 10, x = wrap(rnd(i + 99) * W + y * slant, W + 20) - 10; this.line(x, y, x + slant * len, y + len, c) } }
  flakes(t, n, wind, fall, c = '#ffffff', big = .15) { for (let i = 0; i < n; i++) { const v = .6 + .8 * rnd(i + 3), y = (rnd(i) * this.H + t * fall * v) % this.H, x = wrap(rnd(i + 50) * this.W + t * wind * v + 5 * Math.sin(t * v + i), this.W), s = rnd(i + 8) < big ? 2 : 1; this.r(x, y, s, s, c) } }
  bolt(x, y, to, seed, c, w = 2) { let a = x, b = y, i = 0; while (b < to) { const u = a + (rnd(seed + i) - .5) * 26, v = Math.min(to, b + 7 + 9 * rnd(seed + i + 20)); this.line(a, b, u, v, c, w); if (w > 1 && rnd(seed + i + 40) > .66) this.bolt(u, v, Math.min(to, v + 32), seed + i * 3 + 9, c, 1); a = u; b = v; i++ } }
}

// Each scene is (g, t, c): the drawing tools, seconds since it began, the candidate. Light bursts come at most once in three seconds and fade slowly.
const SCENES = {
  tornado(g, t) {
    const {W, H} = g, ground = H - (H < 130 ? 6 : 12), top = H * .3, foot = W * .52 + Math.sin(t * .35) * W * .1;
    g.still('sky', a => a.sky(['#1c2a26', '#34483a', '#6b7a4c', '#a59a5a', '#6e6b45']));
    const n = 46; for (let i = 0; i <= n; i++) {  // the funnel: slices that lean, narrow and turn
      const k = i / n, y = top - 6 + (ground - top + 6) * k, w = 5 + Math.pow(1 - k, 1.7) * W * .17, x = foot + (W * .5 - foot) * (1 - k) + Math.sin(k * 5 - t * 2.2) * (6 + 5 * k), h = Math.ceil((ground - top) / n) + 1;
      g.r(x - w, y, 2 * w, h, '#3a3f3b'); const s = wrap(t * 1.7 + k * 3.3, 1); g.r(x - w + 2 * w * s * .75, y, w * .5, h, '#59605a'); g.r(x - w, y, Math.max(1, w * .22), h, '#272c2a');
    }
    for (let j = 0; j < 4; j++) for (let i = 0; i < 9; i++) { const x = wrap(i / 9 * (W + 70) + t * (7 + 6 * j) * (j & 1 ? -1 : 1), W + 70) - 35; g.puff(x, top * (.95 - j * .26) - 3, 16 - j * 2, ['#46504a', '#38423e', '#2b3432', '#1f2727'][j], i + j * 9) }
    g.town(ground, '#141a1a', '#d9b04f', 4, H < 130 ? .5 : 1);
    for (let i = 0; i < 60; i++) { const a = t * (2 + 2 * rnd(i)) + i, q = 8 + 34 * rnd(i + 4), z = Math.sin(a); g.r(foot + Math.cos(a) * q, ground - 4 - 26 * rnd(i + 9) * (1 - q / 60) + z * 3, rnd(i + 2) > .8 ? 3 : 2, 2, z > 0 ? '#7a6c4e' : '#4b4636') }
    g.r(0, ground, W, 12, '#1a2118'); for (let x = 0; x < W; x += 3) g.r(x + Math.sin(t * 6 + x * .1) * 2, ground - 2 - 2 * rnd(x), 1, 4, '#2c3827');
    g.see(.35, () => g.rain(t, 50, -.7, '#b9c6b0', 300));
  },
  severe(g, t) {
    const {W, H} = g, ground = H - 12, cyc = Math.floor(t / 4), age = t % 4;
    g.still('sky', a => a.sky(['#141a33', '#232c4d', '#3c4668', '#5d5f74']));
    g.still('cloud', a => { a.oval(W * .5, H * .1, W * .62, H * .1, '#454e6e'); for (let i = 0; i < 26; i++) a.disc(W * (.18 + .66 * rnd(i)), H * (.14 + .24 * rnd(i + 30)), H * .05 + 9 * rnd(i + 60), ['#323a59', '#3b4465', '#2a314d'][i % 3]); for (let i = 0; i < 15; i++) a.disc(W * (.1 + .058 * i), H * .4, 11 + 5 * rnd(i), '#1e2440') });
    if (age < .7) { const x = W * (.25 + .5 * rnd(cyc)); g.see(.16 * (1 - age / .7), () => g.r(0, 0, W, H, '#dfe6ff')); g.see(1 - age * 1.2, () => { g.bolt(x + 1, H * .42, ground, cyc * 13 + 1, '#8fa2ff', 3); g.bolt(x, H * .42, ground, cyc * 13 + 1, '#fff6cf', 2) }) }
    const bend = 7 + 4 * Math.sin(t * 2.3); for (let i = 0; i < W / 44; i++) g.tree(20 + i * 44, ground + 1, (34 + 9 * rnd(i)) * (H < 130 ? .6 : 1), '#0f1a1e', bend);
    g.r(0, ground, W, 12, '#121a1b'); g.r(0, ground, W, 1, '#2a3838');
    g.rain(t, 150, .45, '#8494bb', 330, 9);
    for (let i = 0; i < 26; i++) { const p = (t * (1 + .3 * rnd(i)) + rnd(i + 5)) % 1.6, x = rnd(i + Math.floor(t + rnd(i + 5)) * 7) * W; if (p < 1) g.r(x + p * 30, p * ground, 2, 2, '#f2f7ff'); else g.r(x + 30 + (p - 1) * 14, ground - 14 * Math.sin((p - 1) / .6 * Math.PI), 2, 2, '#dbe6f7') }
  },
  winter(g, t) {
    const {W, H} = g, ground = H - 26;
    g.still('sky', a => { a.sky(['#1a2140', '#2b3459', '#4b5478', '#757b98']); a.town(ground - 2, '#2c3352', '#d8a95a', 9, 1.2) });
    g.flakes(t, 120, -70, 45, '#8f99bb');
    g.still('street', a => { a.house(W * .08, ground + 2, 62, 32, {snow: 4}); a.house(W * .66, ground + 2, 58, 30, {wall: '#4a4238', snow: 4}); a.r(0, ground, W, 26, '#b9c5e0'); a.r(0, ground, W, 3, '#e6eefc'); a.r(0, ground + 9, W, 12, '#7e8bad'); for (let i = 0; i < W; i += 9) a.disc(i, ground + 24, 5 + 3 * rnd(i), '#dce6f8') });
    const lx = Math.round(W * .52); g.see(.22, () => { for (let i = 0; i < 40; i++) g.r(lx - 3 - i * .55, ground - 44 + i, 8 + i * 1.1, 1, '#ffe3a0') }); g.r(lx, ground - 48, 2, 50, '#1b1f33'); g.r(lx - 4, ground - 50, 10, 4, '#1b1f33'); g.r(lx - 2, ground - 46, 6, 2, '#fff0c0');
    const px = wrap(t * 26, W + 130) - 70, y = ground + 17;  // the plough
    g.r(px, y - 20, 34, 14, '#d9842b'); g.r(px + 34, y - 24, 16, 18, '#e89a3c'); g.r(px + 39, y - 21, 9, 7, '#9fd0e8'); g.r(px, y - 7, 52, 3, '#33303c'); for (const w of [8, 24, 42]) { g.disc(px + w, y - 2, 4, '#17161f'); g.r(px + w, y - 2, 1, 1, '#8c8ca0') }
    for (let i = 0; i < 15; i++) g.r(px + 53 + i * .35, y - 14 + i, 4, 1, i < 2 ? '#fff' : '#f3c33c');
    if (Math.sin(t * 4) > 0) { g.r(px + 40, y - 27, 4, 3, '#ffd34d'); g.see(.2, () => g.disc(px + 42, y - 26, 10, '#ffd34d')) }
    for (let i = 0; i < 22; i++) { const p = (t * 1.6 + rnd(i)) % 1; g.r(px + 56 + p * 24, y - 1 - Math.sin(p * 3) * 13 * rnd(i + 5), 2, 2, '#ffffff') }
    g.flakes(t, 230, -120, 75, '#ffffff', .4);
  },
  squall(g, t) {
    const {W, H} = g, ground = H * .6, edge = W * (.74 - .2 * Math.min(1, t / 20));  // half the street stays in view, so the white reads as weather
    g.still('sky', a => { a.sky(['#3f6da3', '#6f9bc6', '#b3cbdf'], ground); a.r(0, ground, W, H - ground, '#c8d3dd'); a.town(ground, '#43546e', '#ffd98a', 3, 1.4) });
    ['#6f8299', '#90a1b5', '#b4c1cf', '#d5dde6'].forEach((c, j) => { const x = edge + j * 15; for (let y = -6; y < ground + 8; y += 9) g.disc(x + 8 * Math.sin(y * .07 + t * 1.3 + j) - (1 - y / H) * 14, y, 11, c); g.r(x, 0, Math.max(0, W - x), H, c) });
    for (let y = Math.floor(ground); y < H; y++) { const k = (y - ground) / (H - ground), w = 6 + k * W * .5; g.r(W * .5 - w, y, 2 * w, 1, '#4d5563'); const e = edge + 25; if (W * .5 + w > e) g.r(e, y, W * .5 + w - e, 1, '#aab6c4') }
    for (let i = 0; i < 7; i++) { const k = Math.pow(((i / 7 + t * .16) % 1), 2); g.r(W * .5 - 1 - k * 3, ground + k * (H - ground), 2 + k * 6, 2 + k * 9, '#e9d47a') }
    const car = (x, y, s, c, front) => { g.r(x - s / 2, y - s * .5, s, s * .4, c); g.r(x - s * .36, y - s * .82, s * .72, s * .34, c); g.r(x - s * .28, y - s * .76, s * .56, s * .24, '#1c2634'); for (const u of [-.42, .2]) { if (front) g.see(.3, () => g.disc(x + (u + .11) * s, y - s * .3, s * .28, '#fff3b8')); g.r(x + u * s, y - s * .38, s * .22, s * .15, front ? '#fff3b8' : '#ff4a3d'); g.r(x + u * s, y - s * .1, s * .2, s * .14, '#14161c') } };
    const q = H - ground; car(W * .5 - q * .28, ground + q * .36, q * .3, '#3e4a45', true); car(W * .5 + q * .42, ground + q * .62, q * .46, '#2f4a72', false); car(W * .5 - q * .8, ground + q * .97, q * .72, '#a8353c', true);
    for (let i = 0; i < 190; i++) { const x = W - wrap(rnd(i) * W + t * (110 + 60 * rnd(i + 3)), W * 1.1), y = wrap(rnd(i + 60) * H + t * 30 + x * -.15, H), in_ = x > edge + 20; if (in_ || i % 3 === 0) g.r(x, y, in_ ? 6 : 3, i % 4 ? 1 : 2, in_ && i % 2 ? '#8a9bb0' : '#ffffff') }
  },
  fog(g, t) {
    const {W, H} = g; g.still('sky', a => a.sky(['#87949e', '#a3adb3', '#c3c8c8', '#d0d2ce']));
    const cols = ['#a7b1b6', '#8b979e', '#66737c'];
    cols.forEach((c, j) => {
      const y = H * (.56 + .13 * j), s = 1 + j * .5;
      if (j === 0) g.town(y, c, '#efe3bd', 7, 1.3); else for (const u of j === 1 ? [.08, .3, .74, .95] : [.02, .97]) g.bare(W * u, y, 40 * s, c);
      if (j) { const x = W * (j === 1 ? .52 : .22), h = 34 * s; g.r(x, y - h, 2, h, '#4a565f'); g.r(x, y - h, 9, 2, '#4a565f'); g.see(.2 + .03 * Math.sin(t + j), () => { g.disc(x + 9, y - h + 3, 15 * s, '#ffe9b5'); g.disc(x + 9, y - h + 3, 8 * s, '#fff2cf') }); g.r(x + 6, y - h + 2, 6, 3, '#fffbe6') }
      g.r(0, y, W, H - y, c);
      g.see(.5, () => { for (let i = 0; i < 6; i++) { const x = wrap(i * W / 5 + t * (4 + 3 * j) * (j & 1 ? -1 : 1), W + 140) - 70; g.oval(x, y - 5 + 5 * rnd(i + j), 56, 6, '#d6dad8'); g.oval(x + 22, y - 13, 36, 4, '#ccd3d3') } });
    });
    const y = H * .95, x = W * (.95 - .6 * wrap(t / 26, 1)); g.r(0, y + 1, W, H, '#4a545c');  // one car, feeling its way
    for (let i = 0; i < 80; i++) g.see(.4 * (1 - i / 80), () => g.r(x - i, y - 11 - i * .16, 1, 4 + i * .3, '#fff4cc')); g.see(.45, () => g.disc(x + 1, y - 9, 13, '#fff1c0'));
    g.r(x, y - 15, 46, 13, '#26303a'); g.r(x + 11, y - 24, 25, 10, '#26303a'); g.r(x + 14, y - 22, 9, 7, '#8d9aa3'); g.r(x + 25, y - 22, 9, 7, '#8d9aa3'); g.r(x, y - 12, 4, 5, '#fffdf0'); g.r(x + 43, y - 12, 3, 4, '#d8453c'); for (const u of [10, 36]) { g.disc(x + u, y - 1, 5, '#10151a'); g.disc(x + u, y - 1, 2, '#7d8890') }
  },
  cold(g, t) {
    const {W, H} = g, ground = H - 18, sx = W * .5, sy = H * .36;
    g.still('sky', a => { a.sky(['#4d86c6', '#7fb0de', '#b5d5ec', '#e9ecdf'], ground) });
    for (let i = 0; i < 90; i++) { const q = i / 90 * Math.PI * 2; g.see(.55, () => g.r(sx + Math.cos(q) * H * .25, sy + Math.sin(q) * H * .25, 2, 2, '#f7fbff')) }  // sun, ring and sundogs
    g.see(.35, () => g.disc(sx, sy, 15 + Math.sin(t), '#fffbe0')); g.disc(sx, sy, 9, '#fffdf2');
    for (const s of [-1, 1]) { const x = sx + s * H * .25; g.see(.7, () => { g.r(x - s * 3 - 1, sy - 7, 3, 14, '#ffb37a'); g.r(x - 1, sy - 8, 3, 16, '#fff3c4'); g.r(x + s * 3 - 1, sy - 6, 3, 12, '#bfe4ff') }) }
    g.still('town', a => { a.town(ground, '#6f8fb4', '#ffdf9a', 6, 1.1); a.house(W * .12, ground + 1, 56, 29, {snow: 3, wall: '#7a4636'}); a.house(W * .62, ground + 1, 60, 31, {snow: 3, wall: '#6d5b49'}); a.r(0, ground, W, 18, '#dbe9f7'); a.r(0, ground, W, 2, '#ffffff'); for (let i = 0; i < 30; i++) a.r(rnd(i) * W, ground + 4 + 12 * rnd(i + 9), 6, 1, '#b9cfe6') });
    for (const [x, y] of [[W * .12 + 43, ground - 46], [W * .62 + 46, ground - 49]]) for (let i = 0; i < 12; i++) { const p = (t * .12 + i / 12) % 1; g.see(.85 * (1 - p), () => g.disc(x + Math.sin(p * 5 + i) * 3 * p, y - p * H * .42, 2 + p * 6, '#ffffff')) }
    for (let i = 0; i < 34; i++) if (Math.sin(t * 2.4 + i * 2.1) > .72) { const x = rnd(i) * W, y = rnd(i + 44) * ground; g.r(x - 1, y, 3, 1, '#fff'); g.r(x, y - 1, 1, 3, '#fff') }  // diamond dust
    const grow = Math.min(1, t / 14);  // frost grows in from the corners
    for (let q = 0; q < 4; q++) for (let i = 0; i < 9; i++) { const a = (i + .5) / 9 * Math.PI / 2, l = grow * (22 + 34 * rnd(i + q * 9)), dx = q & 1 ? -1 : 1, dy = q & 2 ? -1 : 1, ox = q & 1 ? W - 1 : 0, oy = q & 2 ? H - 1 : 0; g.line(ox, oy, ox + dx * Math.cos(a) * l, oy + dy * Math.sin(a) * l, '#f3faff'); for (let k = 8; k < l; k += 7) for (const s of [-.7, .7]) g.line(ox + dx * Math.cos(a) * k, oy + dy * Math.sin(a) * k, ox + dx * (Math.cos(a) * k + Math.cos(a + s) * 6), oy + dy * (Math.sin(a) * k + Math.sin(a + s) * 6), '#d8ecfb') }
  },
  snow(g, t) {
    const {W, H} = g, ground = H - 22, deep = Math.min(4, Math.floor(t / 5)), hx = Math.round(W * .5 - 50);
    g.still('sky', a => { a.sky(['#2d2a55', '#51447a', '#8c6590', '#d3928f'], ground); a.town(ground, '#3c3158', '#ffc66b', 12) });
    g.flakes(t, 60, 5, 13, '#b9a9cc');
    g.bare(W * .12, ground + 2, 62, '#241c33', Math.sin(t * .5)); g.bare(W * .9, ground + 2, 54, '#241c33', Math.sin(t * .6 + 1));
    g.house(hx, ground + 2, 100, 46, {wall: '#8a4b38', roof: '#3a2c40', snow: deep});
    g.r(hx + 11, ground - 24, 7, 7, '#1d1620'); g.r(hx + 11, ground - 27, 2, 3, '#1d1620'); g.r(hx + 16, ground - 27, 2, 3, '#1d1620'); g.line(hx + 18, ground - 19, hx + 23, ground - 22 - Math.round(2 * Math.sin(t * 2)), '#1d1620', 2);  // the cat in the window
    g.r(0, ground, W, 22, '#4a4552'); g.r(0, ground, W, 2, '#6a6276'); for (let i = 0; i < W * .8; i++) if (rnd(i + 4) * 22 < t) g.r(rnd(i) * W, ground + rnd(i + 70) * 21, 3, 1, '#e9e6f6'); if (deep) g.r(0, ground - deep + 1, W, deep, '#f2f0fb');
    const kx = W * .8; g.r(kx, ground - 14, 8, 12, '#c2423c'); g.disc(kx + 4, ground - 18, 4, '#e8b48f'); g.r(kx, ground - 23, 9, 3, '#2f6d8c'); g.disc(kx + 4, ground - 25, 1, '#fff'); g.r(kx + 1, ground - 2, 3, 5, '#28304a'); g.r(kx + 5, ground - 2, 3, 5, '#28304a'); const up = Math.sin(t * 1.5) > 0 ? 6 : 4; g.line(kx, ground - 12, kx - 5, ground - 12 - up, '#c2423c', 2); g.r(kx - 6, ground - 14 - up, 2, 2, '#ffd9b8');  // a child reaching for a flake
    g.flakes(t, 95, 8, 20, '#ffffff', .5);
  },
  lightning(g, t) {
    const {W, H} = g, ground = H - 22, cyc = Math.floor(t / 4), age = t % 4, base = ground - H * .36, n = 34;
    g.still('sky', a => a.sky(['#0a0c20', '#181a40', '#322a5c', '#5a3a68'], ground));
    const lit = [.15, .84, .3][Math.floor(rnd(cyc + 3) * 3)], glow = Math.max(0, 1 - age / 2.2);
    const cloud = (a, f) => { for (let row = 5; row >= 0; row--) for (let i = 0; i <= n; i++) { const u = i / n, tall = .45 + .55 * Math.abs(Math.sin(u * 7.5 + 1)); f(a, u, u * W, base - row * H * .085 * tall, H * .05 + 5 * rnd(i + row * 40), row) } };
    g.still('bank', a => cloud(a, (b, u, x, y, r, row) => b.disc(x, y, r, ['#15162e', '#1c1e3d', '#24264c', '#2c2f5b', '#34386a', '#3d4178'][row])));
    if (glow > 0) cloud(g, (b, u, x, y, r, row) => { const d = Math.abs(u - lit) / .17; if (d < 1) b.see(glow * .22 * (1 - d), () => b.disc(x, y, r, '#a59ae6')) });
    if (glow > 0) g.see(glow, () => { g.bolt(W * lit + 1, base + 3, ground, cyc * 7 + 2, '#8c7cf0', 3); g.bolt(W * lit, base + 3, ground, cyc * 7 + 2, '#fff3d6', 2) });
    g.still('city', a => { let x = 0, i = 0; while (x < W) { const mid = Math.max(0, 1 - Math.abs(x / W - .57) * 3.4), w = 7 + 9 * rnd(i + 2), h = H * (.05 + .05 * rnd(i + 4) + .3 * mid * (.45 + .55 * rnd(i))); a.r(x, ground - h, w, h + 1, i % 2 ? '#090a1a' : '#0e0f24'); for (let y = ground - h + 3; y < ground - 2; y += 4) for (let u = x + 1; u < x + w - 1; u += 3) if (rnd(u * 3 + y * 7) > .6) a.r(u, y, 1, 2, '#e9b65c'); if (h > H * .22) a.r(x + w / 2, ground - h - 9, 1, 9, '#0e0f24'); x += w; i++ } a.r(0, ground, W, 22, '#11122a') });
    for (let i = 0; i < 60; i++) { const y = ground + 2 + 19 * rnd(i + 8); g.r(rnd(i) * W + 3 * Math.sin(t * 1.2 + i), y, 3 + 8 * rnd(i + 3), 1, i % 5 ? '#2a2c58' : '#8a6c49') }
    g.see(.4, () => g.rain(t, 70, -.25, '#8d92c8', 280, 7));
  },
  iss(g, t) {
    const {W, H} = g, ground = H - 16; g.still('sky', a => a.sky(['#070b24', '#101a45', '#23346b', '#51558a', '#b87a70'], ground)); g.stars(t, 70, H * .6);
    const p = (t / 26) % 1, x = -30 + p * (W + 60), y = H * .55 - Math.sin(p * Math.PI) * H * .33;
    for (let i = 1; i < 60; i++) { const q = p - i * .005; if (q > 0) g.see(.5 * (1 - i / 60), () => g.r(-30 + q * (W + 60), H * .55 - Math.sin(q * Math.PI) * H * .33 + 1, 2, 2, '#fff5cf')) }
    g.see(.18, () => g.disc(x, y, 24, '#fff5cf')); g.r(x - 24, y, 49, 2, '#c9cfdb');  // truss, eight wings, modules, radiators
    for (const s of [-1, 1]) for (const u of [12, 20]) for (const v of [-1, 1]) { const wx = x + s * u - 2, wy = v < 0 ? y - 15 : y + 3; g.r(wx, wy, 6, 14, '#d98f32'); g.r(wx + 2, wy, 1, 14, '#7c4a1c'); for (let k = 2; k < 14; k += 4) g.r(wx, wy + k, 6, 1, '#f5c063') }
    g.r(x - 3, y - 8, 6, 18, '#eef1f7'); g.r(x - 3, y - 8, 2, 18, '#a7afc0'); g.r(x - 8, y + 4, 16, 4, '#dfe4ee'); g.r(x - 9, y - 6, 4, 5, '#ffffff'); g.r(x + 5, y - 6, 4, 5, '#ffffff'); if (Math.sin(t * 3) > .6) g.r(x, y + 10, 2, 2, '#ff6a5a');
    g.still('land', a => { a.town(ground + 1, '#141631', '#f1b65a', 5, 1.2); a.r(0, ground, W, 16, '#0e1024'); a.tree(W * .06, ground, 44, '#0c0e20'); a.tree(W * .95, ground, 52, '#0c0e20') });
    const m = W * .5; g.r(m, ground - 14, 7, 11, '#3f6fb0'); g.disc(m + 3, ground - 18, 3, '#e3a985'); g.r(m, ground - 22, 7, 2, '#3b2417'); g.r(m, ground - 3, 3, 6, '#20243c'); g.r(m + 4, ground - 3, 3, 6, '#20243c'); const an = Math.atan2(y - ground + 12, x - m); const sh = x > m ? m + 7 : m - 1; g.line(sh, ground - 12, sh + Math.cos(an) * 11, ground - 12 + Math.sin(an) * 11, '#e3a985', 2);  // someone pointing, and a dog
    g.r(m + 16, ground - 6, 10, 5, '#a5734a'); g.r(m + 24, ground - 10, 5, 5, '#a5734a'); g.r(m + 24, ground - 12, 2, 2, '#6d4628'); g.r(m + 17, ground - 1, 2, 4, '#a5734a'); g.r(m + 24, ground - 1, 2, 4, '#a5734a'); g.line(m + 15, ground - 6, m + 12, ground - 9 + Math.round(2 * Math.sin(t * 9)), '#a5734a', 2);
  },
  aurora(g, t) {
    const {W, H} = g, shore = Math.round(H * .74); g.still('sky', a => a.sky(['#050a1f', '#081634', '#0c2a45', '#12404c'], shore)); g.stars(t, 80, H * .6);
    const veil = (y0, dir, a) => { for (let j = 0; j < 3; j++) for (let x = 0; x < W; x += 2) {
      const w = Math.sin(x * .021 + t * (.22 + .07 * j) + j * 2.1) * H * .07 + Math.sin(x * .057 - t * .31 + j) * H * .03, base = y0 + (w + (j - 1) * H * .07) * dir, ray = .55 + .45 * Math.sin(x * .29 + t * 1.1 + j * 4 + 3 * Math.sin(x * .04 + t * .2)), h = H * (.12 + .2 * ray) * (1 - j * .16), n = 7;
      for (let k = 0; k < n; k++) { g.x.globalAlpha = a * (.62 - k * .075) * (.35 + .65 * ray); g.r(x, dir > 0 ? base - h * (k + 1) / n : base + h * k / n, 2, h / n + 1, k < 1 ? '#c8ffd0' : k < 4 ? '#3fe08a' : k < 5 ? '#2fa6a0' : '#b24fc0') } } g.x.globalAlpha = 1 };
    veil(H * .5, 1, 1); g.r(0, shore, W, H - shore, '#071527'); veil(shore + H * .05, -1, .35);
    for (let i = 0; i < 60; i++) g.r(rnd(i) * W + 4 * Math.sin(t + i), shore + 3 + rnd(i + 5) * (H - shore), 5 + 14 * rnd(i + 8), 1, '#0b2234');
    g.still('trees', a => { a.oval(W * .2, shore + 2, W * .4, 9, '#04101a'); a.oval(W * .86, shore + 2, W * .3, 11, '#04101a'); a.r(0, shore, W, 3, '#04101a'); for (let i = 0; i < W / 13; i++) { const x = i * 13 + 5 * rnd(i), k = Math.abs(x / W - .54) * 2; if (k > .2) a.pine(x, shore, 12 + k * 34 * (.6 + .4 * rnd(i + 3)), '#030c15') } });
  },
  meteor(g, t) {
    const {W, H} = g, ground = H - 18, rx = W * .72, ry = H * .16; g.still('sky', a => { a.sky(['#060821', '#0d1236', '#1b2150', '#34305c'], ground); for (let i = 0; i < 900; i++) { const k = rnd(i), x = k * W, y = H * .75 - k * H * .7 + (rnd(i + 1000) + rnd(i + 2000) - 1) * H * .16; a.r(x, y, 1, 1, i % 3 ? '#27305f' : '#4a4f86') } }); g.stars(t, 110, ground);
    for (let i = 0; i < 9; i++) { const life = 1.6, gap = 4.5, n = Math.floor((t + i * .5) / gap), p = ((t + i * .5) % gap) / life; if (p > 1) continue; const a = (.35 + .85 * rnd(n * 5 + i * 31)) * Math.PI, d = H * (.14 + .15 * rnd(n + i)), l = H * (.45 + .5 * rnd(n * 3 + i)); for (let k = 0; k < 60; k++) { const q = p - k * .009; if (q < 0) break; const s = d + l * q, y = ry + Math.sin(a) * s; if (y < ground) g.see((1 - k / 60) * (p > .7 ? (1 - p) / .3 : 1), () => g.r(rx + Math.cos(a) * s, y, k < 8 ? 3 : k < 34 ? 2 : 1, k < 8 ? 3 : k < 34 ? 2 : 1, k < 8 ? '#ffffff' : k < 28 ? '#c4f0d8' : '#7fa8e0')) } }
    g.still('land', a => { a.town(ground - 1, '#10122c', '#7a5c3a', 8, .9); a.r(0, ground, W, 18, '#0c1420'); a.tree(W * .07, ground + 2, 58, '#080b1a'); a.tree(W * .96, ground + 2, 50, '#080b1a'); const m = W * .42; a.r(m - 5, ground + 7, 62, 5, '#a33b45'); for (let i = 0; i < 62; i += 8) a.r(m - 5 + i, ground + 7, 4, 5, '#d9c7a0'); for (const [x, c] of [[m, '#3c6d9a'], [m + 29, '#4c8a5c']]) { a.disc(x + 2, ground + 4, 3, '#dba383'); a.r(x + 6, ground + 2, 11, 5, c); a.r(x + 17, ground + 3, 8, 3, '#262b49') } });
  },
  planet(g, t, c) {
    const {W, H} = g, ground = H - 16, r = Math.min(W * .28, H * .33), x = W * .62, y = H * .4, name = c && c.planet || 'saturn'; g.still('sky', a => a.sky(['#080a22', '#121638', '#23234f', '#3b2f58'], ground)); g.stars(t, 90, ground);
    g.still('land', a => { a.town(ground, '#121230', '#e7ad55', 15); a.r(0, ground, W, 16, '#0d0f20'); const m = W * .2; a.line(m, ground - 24, m - 12, ground + 5, '#5c4632', 2); a.line(m, ground - 24, m + 12, ground + 5, '#5c4632', 2); a.line(m, ground - 24, m + 1, ground + 6, '#7a5d41', 2); for (let i = -4; i < 5; i++) a.line(m - 14 + i * .6, ground - 13 + i * .6, m + 18 + i * .6, ground - 45 + i * .6, i < 0 ? '#e8ecf4' : '#9aa4ba', 2); a.r(m - 18, ground - 14, 5, 5, '#30354c'); const k = m - 30; a.r(k, ground - 12, 8, 14, '#a8495a'); a.disc(k + 5, ground - 16, 4, '#d9a07e'); a.r(k, ground - 21, 9, 3, '#2a1a14') });
    g.see(.16, () => { const ex = W * .2 + 22, ey = ground - 47; for (let i = 0; i < 60; i++) { const k = i / 60; g.r(ex + (x - ex) * k, ey + (y - ey) * k - r * k * .9, 3, r * k * 1.8 + 2, '#a9b8ff') } });
    g.disc(x, y, r + 5, '#22263f'); g.disc(x, y, r + 3, '#5a6388'); g.disc(x, y, r, '#04050f'); for (let i = 0; i < 16; i++) { const a = rnd(i) * 6.28, d = r * .92 * Math.sqrt(rnd(i + 20)); g.r(x + Math.cos(a) * d, y + Math.sin(a) * d, 1, 1, '#8f9ad0') }
    const wob = Math.sin(t * .8), X = x + wob, Y = y + Math.cos(t * .6), q = Math.round(r * (name === 'saturn' ? .38 : name === 'mars' ? .42 : .56));
    const ball = f => { for (let j = -q; j <= q; j++) { const w = Math.floor(Math.sqrt(q * q - j * j)); f(j, w); g.see(.38, () => g.r(X + w * .45, Y + j, w * .55 + 1, 1, '#04050f')) } };
    if (name === 'jupiter') { ball((j, w) => g.r(X - w, Y + j, 2 * w + 1, 1, ['#e9d3ad', '#b77a52', '#f3e4c6', '#d8a878', '#a8623f', '#efdcb8', '#c99468'][Math.floor((j + q) / (2 * q + 1) * 7)])); const s = Math.cos(t * .25) * q * .6; if (Math.sin(t * .25) > -.2) g.oval(X + s, Y + q * .32, 6, 3, '#c04a34'); for (let i = 0; i < 4; i++) { const a = t * (.3 - i * .055) + i * 2, d = q * (1.12 + i * .2); if (d < r) g.disc(X + Math.cos(a) * d, Y + (i & 1), 1, '#fff2d8') } }
    else if (name === 'mars') { ball((j, w) => g.r(X - w, Y + j, 2 * w + 1, 1, j < -q * .8 ? '#f4eee6' : '#c9603a')); for (let i = 0; i < 9; i++) { const u = wrap(i * q * .62 + t * 1.5, q * 4) - q * 2, v = (rnd(i + 5) - .5) * q * 1.1, w = Math.sqrt(q * q - v * v) - q * .3; if (Math.abs(u) < w) { g.oval(X + u, Y + v, q * .28, q * .1, '#8c3a26'); g.oval(X + u + 3, Y + v + 3, q * .18, q * .07, '#a34a2e') } } }
    else { const ring = front => { for (const [a, c1] of [[2.15, '#8e7a58'], [1.95, '#d9c08c'], [1.72, '#efd9a6'], [1.5, '#a58c62']]) for (let i = 0; i < 260; i++) { const th = i / 260 * Math.PI * 2; if (Math.sin(th) > 0 === front) g.r(X + Math.cos(th) * q * a, Y + Math.sin(th) * q * a * .3 + Math.cos(th) * -q * .22, 2, 1, c1) } }; ring(false); ball((j, w) => g.r(X - w, Y + j, 2 * w + 1, 1, ['#d8b878', '#f0d79c', '#e2c284', '#f5e2b4', '#cda866'][Math.floor((j + q) / (2 * q + 1) * 5)])); ring(true); g.r(X + r * .72, Y + r * .4, 2, 2, '#ffe9c0') }
  },
  pairing(g, t, c) {
    const {W, H} = g, ground = H - 14, mx = W * .42, my = H * .34, r = Math.round(H * .13), px = mx + r * 2.1, py = my + r * .5; g.still('sky', a => a.sky(['#0b1030', '#1a2150', '#3a3a72', '#74507c'], ground)); g.stars(t, 70, H * .7);
    g.see(.09, () => { g.disc(mx, my, r * 2.1 + 2 * Math.sin(t), '#f5edcf'); g.disc(mx, my, r * 1.5, '#f5edcf') });
    g.still('moon', a => { a.disc(mx, my, r, '#f3ead0'); for (const [x, y, s] of [[-.3, -.3, .28], [.2, -.1, .2], [-.1, .35, .24], [.4, .35, .13], [-.55, .15, .12], [.1, -.6, .1]]) a.disc(mx + x * r, my + y * r, s * r, '#d3c6a8') });
    const s = 5 + 1.5 * Math.sin(t * 2.3), col = c && c.planet === 'venus' ? '#ffffff' : '#ffe2b0'; g.see(.2, () => g.disc(px, py, 9, col)); g.r(px - s, py, 2 * s + 2, 2, col); g.r(px, py - s, 2, 2 * s + 2, col); g.disc(px, py, 3, '#fffaf0');
    for (let i = 0; i < 4; i++) { const x = wrap(i * W / 3 + t * (3 + i), W + 100) - 50; g.see(.3, () => { g.oval(x, H * (.52 + .06 * i), 34, 3, '#a58bb8'); g.oval(x + 12, H * (.52 + .06 * i) - 3, 18, 3, '#a58bb8') }) }
    g.still('roofs', a => { a.town(ground + 2, '#24204a', '#ffc069', 21, 1.7); a.r(0, ground, W, 14, '#15132e'); a.house(W * .56, ground + 14, 84, 38, {wall: '#1c1836', roof: '#110f26'}) });
    const k = W * .56 + 34, ky = ground - 47; g.r(k, ky - 7, 7, 8, '#07060f'); g.r(k + 1, ky - 12, 6, 6, '#07060f'); g.r(k + 1, ky - 14, 2, 2, '#07060f'); g.r(k + 5, ky - 14, 2, 2, '#07060f'); g.line(k + 7, ky - 1, k + 13, ky - 4 + Math.round(3 * Math.sin(t * 1.4)), '#07060f', 2);
  },
  moon(g, t) {
    const {W, H} = g, lake = Math.round(H * .68), r = Math.round(H * .24), x = W * .5, y = Math.round(lake + r * .35 - Math.min(1, t / 18) * r * 1.75); g.still('sky', a => a.sky(['#141437', '#2c2455', '#5c3767', '#a9566a', '#e58e67'], lake)); g.stars(t, 36, H * .35);
    g.see(.12, () => g.disc(x, y, r * 1.3 + Math.sin(t), '#ffdca0')); g.disc(x, y, r, '#ffdf9e'); g.disc(x - 2, y - 2, r - 3, '#ffe9ba'); for (const [u, v, s] of [[-.35, -.3, .26], [.1, -.35, .2], [.3, 0, .24], [-.15, .25, .2], [-.6, .1, .13], [.5, .45, .12], [.05, .62, .1]]) g.disc(x + u * r, y + v * r, s * r, '#eec488');
    for (let i = 0; i < 3; i++) g.see(.55, () => g.oval(wrap(i * W * .4 + t * 2.5, W + 90) - 45, lake - 12 - i * 17, 40, 2, '#8c4a68'));
    for (let i = 0; i < 6; i++) { const u = wrap(t * 13 - (i < 3 ? i : 5 - i) * 6, W + 60) - 30, v = H * .2 + Math.abs(i - 2) * 4, f = Math.sin(t * 6 + i) > 0 ? -2 : 1; g.line(u - 3, v + f, u, v, '#20173a'); g.line(u, v, u + 3, v + f, '#20173a') }
    g.r(0, lake, W, H - lake, '#33264f'); for (let j = 0; j < (H - lake) / 3; j++) { const w = r * (.95 - j * .02) * (.55 + .45 * Math.sin(j * 1.7 + t * 1.8)); g.r(x - w, lake + j * 3 + 1, 2 * w, 1, j % 2 ? '#ffd592' : '#e59c6c'); for (let i = 0; i < 4; i++) g.r(wrap(rnd(j * 9 + i) * W + 4 * Math.sin(t + j), W), lake + j * 3, 8, 1, '#4b3666') }
    const b = wrap(t * 4, W + 60) - 30; g.r(b - 11, lake + 11, 24, 4, '#1a1230'); g.r(b, lake - 12, 1, 23, '#1a1230'); for (let i = 0; i < 20; i++) g.r(b + 2, lake - 11 + i, i * .55, 1, '#f3d9c0');
    g.still('pier', a => { a.r(0, lake - 2, W * .16, 4, '#150f28'); a.r(W * .11, lake - 26, 7, 25, '#150f28'); a.r(W * .11 - 2, lake - 28, 11, 3, '#150f28') }); if (Math.sin(t * 1.6) > .3) g.r(W * .11 + 2, lake - 32, 3, 3, '#ff5e4a'); g.r(W * .11 + 2, lake - 32, 3, 1, '#7a2a30');
  },
  twilight(g, t, c) {
    const {W, H} = g, ground = H - 18, x = W * .4, y = H * .32; g.still('sky', a => a.sky(['#16224d', '#304681', '#7a6d9c', '#dd8d7c', '#f8c375'], ground)); g.stars(t, 14, H * .3);
    const s = 9 + 2 * Math.sin(t * 2.6); g.see(.22, () => g.disc(x, y, 15, '#fff8dc')); g.r(x - s, y, 2 * s + 2, 2, '#fffbe8'); g.r(x, y - s, 2, 2 * s + 2, '#fffbe8'); g.disc(x, y, 4, '#fff'); if (c && /Venus and Mars/.test(c.line)) g.disc(x + 16, y + 8, 2, '#ff9c6a');
    for (let i = 0; i < 4; i++) g.see(.5, () => g.oval(wrap(i * W * .3 + t * (2 + i * .6), W + 100) - 50, H * (.62 + .055 * i), 44, 2, '#b4637c'));
    const p = wrap(t * 17, W + 80) - 40; g.see(.5, () => g.line(p - 40, H * .1 + 6, p, H * .1, '#e8b7b0')); g.r(p, H * .1, 4, 2, '#fff');  // a jet and its trail
    g.still('land', a => { a.town(ground, '#33264a', '#ffd27a', 25, 1.3); a.r(0, ground, W, 18, '#1d1730'); a.bare(W * .13, ground + 2, 78, '#1d1730'); a.tree(W * .88, ground + 2, 64, '#1d1730'); a.r(W * .58, ground - 58, 2, 60, '#1d1730'); a.r(W * .58 - 9, ground - 54, 20, 2, '#1d1730'); for (let u = 0; u < W; u++) a.r(u, ground - 54 + 9 * Math.pow(Math.sin(wrap(u - W * .58, W) / W * Math.PI), 2), 1, 1, '#1d1730') });
    for (let i = 0; i < 5; i++) { const b = W * .66 + i * 9, v = ground - 54 + Math.round(9 * Math.pow(Math.sin(wrap(b - W * .58, W) / W * Math.PI), 2)), h = Math.sin(t * 1.7 + i * 2) > .8 ? 2 : 0; g.r(b, v - 4 - h, 4, 4, '#1d1730'); g.r(b + 3, v - 6 - h, 3, 3, '#1d1730') }
  },
};

// Draws one moment of a scene with its line of text underneath.
function paint(ctx, W, H, c, t, keep) {
  // Every scene has the same quiet dark band. No red panel, so that a decoration is not mistaken for an official alert screen.
  const alert = !!(TRIGGERS[c.trigger] || {}).events, type = setType(c.line, W, H, alert ? .63 : .46, c.lead), top = H - type.h, id = c.scene + W + 'x' + H + c.line;
  if (keep.id !== id) { keep.id = id; keep.art = new Art(ctx, W, top) }
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, top); ctx.clip(); ctx.imageSmoothingEnabled = false; SCENES[c.scene](keep.art, t, c); ctx.restore();
  const g = keep.art; g.r(0, top, W, type.h, '#0b0d18'); g.r(0, top, W, 2, '#ffc764');
  const write = (l, y, s, col) => {
    let x = Math.floor((W - (l.length * 6 - 1) * s) / 2);
    for (const ch of l) { const f = FONT[ch.charCodeAt(0) - 32]; if (f) for (let k = 0; k < 5; k++) for (let b = 0; b < 9; b++) { if (f[k] >> b & 1) g.r(x + k * s, y + b * s, s, s, col) } else { ctx.fillStyle = col; ctx.font = 8 * s + 'px monospace'; ctx.fillText(ch, x, y + 7 * s) } x += 6 * s }
  };
  let y = top + 6; type.lines.forEach((l, i) => { write(l, y, type.sizes[i], i < type.leads ? '#ffd27a' : '#fff7e6'); y += 10 * type.sizes[i] });
  if (c.tag) { g.r(0, 0, W, 19, '#0b0d18'); write(c.tag, 3, 2, '#ffffff') }
}

// ---- made-up moments for the test mode. The warnings carry a band across the top that says so.
const T = (e, line) => ({trigger: e, scene: e, tag: 'DEMO, NOT REAL', lead: line.split(' issued ')[0], line});
const DEMOS = {
  tornado: T('tornado', 'Tornado Warning issued July 4 at 5:12PM CDT until July 4 at 5:45PM CDT by NWS Chicago IL'),
  severe: T('severe', 'Severe Thunderstorm Warning issued July 4 at 5:12PM CDT until July 4 at 6:00PM CDT by NWS Chicago IL'),
  winter: T('winter', 'Winter Storm Warning issued January 9 at 3:04PM CST until January 10 at 6:00PM CST by NWS Chicago IL'),
  squall: T('squall', 'Snow Squall Warning issued January 9 at 3:04PM CST until January 9 at 3:45PM CST by NWS Chicago IL'),
  fog: T('fog', 'Dense Fog Advisory issued March 2 at 4:10AM CST until March 2 at 10:00AM CST by NWS Chicago IL'),
  cold: T('cold', 'Extreme Cold Warning issued January 20 at 2:30PM CST until January 21 at 12:00PM CST by NWS Chicago IL'),
  snow: {trigger: 'snow', scene: 'snow', line: 'First snow of the season, reported at KMDW.'},
  lightning: {trigger: 'lightning', scene: 'lightning', line: 'Thunderstorm reported at KMDW.'},
  iss: {trigger: 'iss', scene: 'iss', line: 'The Space Station is crossing the sky now. Look northwest.'},
  aurora: {trigger: 'aurora', scene: 'aurora', line: 'Northern lights are possible now. Kp is 7.3. Look north.'},
  meteor: {trigger: 'sky', scene: 'meteor', line: 'Perseids meteor shower. Face the darkest part of the sky and look high.'},
  saturn: {trigger: 'sky', scene: 'planet', planet: 'saturn', line: 'Saturn at opposition. Look south, high, at 12:37 am.'},
  jupiter: {trigger: 'sky', scene: 'planet', planet: 'jupiter', line: 'Jupiter at opposition. Look south, high, at 12:04 am.'},
  mars: {trigger: 'sky', scene: 'planet', planet: 'mars', line: 'Mars at opposition. Look south, high, at 12:14 am.'},
  pairing: {trigger: 'sky', scene: 'pairing', planet: 'jupiter', line: 'Moon and Jupiter close together. Look southeast, high, at 10:00 pm.'},
  moon: {trigger: 'sky', scene: 'moon', line: 'Full Wolf Moon, largest of the year. Look east-northeast at moonrise.'},
  twilight: {trigger: 'sky', scene: 'twilight', planet: 'venus', line: 'Venus at greatest elongation, morning sky. Look south-southeast, partway up.'},
};

// ==== the page side: reading the feeds, and laying the picture over the screen ====
let api = null, engine = new Engine(), on = true, active = null, box = null, cv = null, ctx = null, keep = {}, lastLook = 0, watch = null, where = null;
const got = {alerts: null, obs: null, grid: null, kp: null, ovation: null, orbit: null, calendar: null}, health = {};
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v) } catch { return null } };
const parse = s => { try { return JSON.parse(s) } catch { return null } };
const safe = f => (...a) => { try { return f(...a) } catch (e) { if (typeof console !== 'undefined') console.warn('interrupt', e) } };
const URLS = {
  alerts: 'https://api.weather.gov/alerts/active?point=' + HOME.lat + ',' + HOME.lon, point: 'https://api.weather.gov/points/' + HOME.lat + ',' + HOME.lon,
  kp: 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json', ovation: 'https://services.swpc.noaa.gov/json/ovation_aurora_latest.json',
  orbit: 'https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=CSV', calendar: 'sky-2027.json',
};
const get = async (name, url, text) => {
  const c = new AbortController(), timer = setTimeout(() => c.abort(), 15000);
  try { const r = await fetch(url, {signal: c.signal, cache: name === 'alerts' ? 'no-store' : 'default'}); if (!r.ok) throw new Error('HTTP ' + r.status); const b = text ? await r.text() : await r.json(); health[name] = {ok: true, at: Date.now()}; return b }
  catch (e) { health[name] = {ok: false, at: Date.now(), why: String(e && e.message || e)}; return null } finally { clearTimeout(timer) }
};
const place = async () => {  // the service says which grid and which station are home's; ask once
  if (where) return where; const p = await get('point', URLS.point), q = p && p.properties; if (!q || !/^https:\/\/api\.weather\.gov\//.test(q.forecastGridData || '') || !/^https:\/\/api\.weather\.gov\//.test(q.observationStations || '')) return null;
  const s = await get('stations', q.observationStations), id = s && s.features && s.features[0] && s.features[0].properties.stationIdentifier; if (!/^[A-Z0-9]{3,8}$/.test(id || '')) return null;
  return where = {zones: [q.forecastZone, q.county, q.fireWeatherZone].map(z => (/([A-Z]{2}[CZ]\d{3})$/.exec(z || '') || [])[1]).filter(Boolean), grid: q.forecastGridData, obs: 'https://api.weather.gov/stations/' + id + '/observations/latest'};
};
const JOBS = [  // minutes between reads
  [1, async () => { const b = await get('alerts', URLS.alerts); if (b && Array.isArray(b.features)) got.alerts = b; else if (b) health.alerts = {ok: false, at: Date.now(), why: 'not an alert list'} }],  // a failed read keeps the last answer; each warning still ends at its own time
  [10, async () => { const w = await place(), b = w && await get('obs', w.obs); if (b) { got.obs = b; watch = watchSnow(watch, Date.now()) } }],
  [60, async () => { const w = await place(), b = w && await get('grid', w.grid); if (b) got.grid = b; else if (w) where = null }],
  [15, async () => { const now = Date.now(); if (sunHeight(now) > -10) return; const b = await get('kp', URLS.kp); if (b) got.kp = b; if (readKp(got.kp, now) >= AURORA_KP) { const o = await get('ovation', URLS.ovation); if (o) got.ovation = o } }],
  [30, async () => {  // the orbit: at most twice a day, as CelesTrak asks for few requests, kept across reloads
    const k = parse(store('interruptorbit')) || {}; if (k.text) got.orbit = readOrbit(k.text); if (Date.now() - (k.at || 0) < (k.text ? 12 : 2) * HOUR) return;  // CelesTrak looks for new data every 2 hours and answers 403 to a repeat download
    const text = await get('orbit', URLS.orbit, true), o = text && readOrbit(text); if (o) got.orbit = o; store('interruptorbit', JSON.stringify({at: Date.now(), text: o ? text : k.text || ''}));
  }],
  [720, async () => { const b = await get('calendar', URLS.calendar); if (b) got.calendar = b; label() }],
];
function candidates(now) {
  const zones = where && where.zones && where.zones.some(z => z[2] === 'Z') ? where.zones : [], out = [];  // each reader runs alone, so a broken sky feed can never hide a warning
  for (const read of [() => readAlerts(got.alerts, now, zones), () => readStation(got.obs, now, watch), () => readAurora(got.kp, got.ovation, now, got.grid), () => readPass(got.orbit, now, got.grid), () => readCalendar(got.calendar, now, got.grid)]) out.push(...(safe(read)() || []));
  if (watch) store('interruptsnow', JSON.stringify(watch)); return out;
}
function show(c, demo) {
  if (!box) { box = document.createElement('div'); box.style.cssText = 'position:fixed;z-index:9;overflow:hidden;background:#000;pointer-events:none'; cv = document.createElement('canvas'); cv.setAttribute('role', 'img'); cv.style.cssText = 'display:block;position:absolute;left:0;top:0;width:auto;aspect-ratio:auto;max-width:none;border-radius:0;image-rendering:pixelated'; box.append(cv); ctx = cv.getContext('2d') }
  document.body.append(box); cv.setAttribute('aria-label', (c.tag ? c.tag + '. ' : '') + c.line); keep = {}; active = {c, demo: !!demo, from: performance.now(), hold: TRIGGERS[c.trigger].hold};
  if (TRIGGERS[c.trigger].urgent && api && api.M && api.M.cheer_ && api.M.cheering_()) api.M.cheer_(0);
  draw();
}
function hide() { active = null; if (box) box.remove() }
function draw() {
  const r = api.screen.getBoundingClientRect(), d = window.devicePixelRatio || 1, w = r.width * d, h = r.height * d; if (w < 2 || h < 2) return;
  const k = Math.max(1, Math.round(Math.min(w, h) / 240)), W = Math.ceil(w / k), H = Math.ceil(h / k);  // one dot is k whole screen pixels
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; keep = {} }
  const set = (el, o) => { for (const p in o) if (el.style[p] !== o[p]) el.style[p] = o[p] };
  set(box, {left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', filter: !TRIGGERS[active.c.trigger].urgent && /brightness\(0?\.4\)/.test(api.screen.style.filter) ? 'brightness(0.4)' : ''}); set(cv, {width: W * k / d + 'px', height: H * k / d + 'px'});
  paint(ctx, W, H, active.c, active.at !== undefined ? active.at : (performance.now() - active.from) / 1e3, keep);
}
const busy = () => !!(api && api.M && api.M.cheering_ && api.M.cheering_());
const frame = safe(() => {
  if (!api) return; const now = Date.now();
  if (active) {
    const t = TRIGGERS[active.c.trigger];
    if (busy()) { if (t.urgent) api.M.cheer_(0); else return hide() }  // a score may break into a pretty sky, never into a warning
    if ((performance.now() - active.from) / 1e3 > active.hold && active.at === undefined || !active.demo && active.c.ends <= now) hide(); else draw();
  }
  if (!on || !api.live() || now - lastLook < 5000) return; lastLook = now;
  const list = candidates(now);
  if (active && !active.demo && t100(active.c) && got.alerts) { const same = list.find(c => c.key === active.c.key); if (!same) hide(); else active.c = same }  // cancelled, or updated with a new headline
  const c = engine.pick(list, now, {on: active && (active.demo ? {trigger: 'sky'} : active.c), busy: busy(), late: late(now)}); if (c) { engine.mark(c, now); store('interruptmemory', JSON.stringify(engine.memory())); show(c) }
});
const t100 = c => TRIGGERS[c.trigger].source === 'alerts';
const demo = safe((name, at) => { const c = DEMOS[name]; if (!c || !api) return false; show({...c, key: 'demo-' + name}, true); if (at !== undefined) { active.at = at; draw() } return true });
const init = safe(a => {
  api = {live: () => false, ...a}; on = store('interrupt') !== '0'; engine = new Engine(parse(store('interruptmemory'))); watch = parse(store('interruptsnow'));
  if (api.box) settings(api.box);
  for (const [mins, job] of JOBS) { let next = 0; const turn = async () => { if (on && api.live() && Date.now() >= next) { next = Date.now() + mins * MIN; try { await job() } catch {} } setTimeout(turn, 5000) }; turn() }
});
const late = now => store('interruptlate') === nightOf(now);  // asked for tonight only, so it is off again by noon
const lateSky = yes => { store('interruptlate', yes ? nightOf(Date.now()) : ''); label(); return yes };
let label = () => {};
function settings(el) {
  const b = document.createElement('button'), set = () => { b.setAttribute('aria-pressed', on); b.textContent = 'Break in for sky and storms' }; set(); b.onclick = () => { on = !on; store('interrupt', on ? '1' : '0'); if (!on) hide(); set() };
  const s = document.createElement('select'); s.setAttribute('aria-label', 'Scene to try'); for (const k in DEMOS) s.add(new Option(k, k)); const g = document.createElement('button'); g.textContent = 'Try it'; g.onclick = () => demo(s.value); const n = document.createElement('button'); label = () => { const now = Date.now(), e = lateTonight(got.calendar, now), yes = late(now); n.setAttribute('aria-pressed', yes); n.textContent = 'Late sky events tonight: ' + (yes ? 'on' : 'off') + (e ? ' (' + e.title + ')' : '') }; label(); n.onclick = () => lateSky(!late(Date.now())); setInterval(label, 10 * MIN);
  el.append(b, ' ', n, ' ', s, ' ', g);
}

const Interrupts = {init, frame, demo, lateSky, hide: safe(hide), on: () => !!active, state: () => ({on, late: late(Date.now()), active: active && {...active.c}, health: {...health}, demos: Object.keys(DEMOS)}),
  Engine, TRIGGERS, DEMOS, SCENES, readAlerts, elsewhere, lateTonight, nightOf, paint, readStation, watchSnow, readCalendar, readKp, readOvation, readAurora, readOrbit, readPass, station, look, sunHeight, clouds, isQuiet, fold, setType, compass};
if (typeof module !== 'undefined' && module.exports) module.exports = Interrupts;
if (typeof window !== 'undefined') window.Interrupts = Interrupts;
})();
