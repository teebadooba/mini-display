/* A moth at the lamp. Lives on "Bonsai", "Baker Street" and "Night train". No dependencies.
   Browser: window.Moth. Node (tests): require('./moth.js'). Measurements in NOTES.md. */
(function (root) {
'use strict';
const LAT = 41.89, LON = -87.61, RAD = Math.PI / 180;
const HOMES = ['Bonsai', 'Baker Street', 'Night train'];
const ACTS = ['eight', 'bonk', 'visit', 'shadow', 'luna'];          // 'luna' is the rare one
const DUR = { eight: 6, bonk: 6, visit: 9, shadow: 8, luna: 18 };   // about how long each lasts; bonk, visit and luna end when their own story does

/* ---------- the three lamps. keep = rectangles [x0, y0, x1, y1] (inclusive) that hold words and digits ---------- */
const SCENES = {
  'Bonsai': {
    outdoor: false, keep: [[6, 12, 84, 116]],
    lamps: [{ cx: 214, cy: 177, glass: [203, 162, 225, 193], r: 30,
      probes: [[206, 166], [222, 166], [206, 188], [222, 188]], lit: (r, g, b) => r > 200 && g > 140 && r - b > 80,
      perch: [[208, 170], [220, 183], [209, 185], [219, 167]], low: [[220, 185], [208, 187]], sleep: [214, 156], top: [214, 148], visit: [167, 156], floor: [199, 193], cast: [207, 128] }]
  },
  'Baker Street': {
    outdoor: true, keep: [[8, 106, 47, 126], [3, 131, 63, 146], [147, 129, 182, 144], [203, 27, 228, 51]],
    lamps: [62, 188].map((x, i) => ({ cx: x, cy: 126, glass: [x - 5, 121, x + 5, 131], r: 24,
      probes: [[x - 3, 124], [x + 3, 124], [x - 3, 128]], lit: (r, g, b) => r > 190 && g > 160 && r - b > 55,
      perch: [[x - 4, 115], [x + 4, 115], [x + 6, 135]],   /* on the cap and the right end of the cross bar (the left end is under a sign): the glass is too small to sit on and still be seen */
      sleep: [x + 4, 115], top: [x, 112], visit: i ? [168, 125] /* on top of the 221B plate */ : [79, 132], floor: [x + 6, 135], watch: [x + 6, 135], side: 1 /* it bumps the glass from the right, above the bar it then falls on */ }))
  },
  'Night train': {
    outdoor: false, keep: [[83, 180, 159, 208], [218, 21, 236, 38]],
    lamps: [{ cx: 178, cy: 168, glass: [161, 160, 195, 176], r: 28,
      probes: [[170, 167], [178, 165], [186, 171], [172, 173]], lit: (r, g, b) => r > 190 && r - b > 90,
      perch: [[172, 170], [184, 167], [178, 172], [180, 164]], sleep: [180, 168], top: [178, 154], visit: [202, 150] /* on the curtain, where pale wings show */, floor: [160, 175] }]
  }
};

/* ---------- sprites ('.' empty). w wing, s wing band, b body, e feeler, g luna green, k luna spot ---------- */
const ART = {
  up:    ['w.....w', 'ww.e.ww', '.wsbsw.', '..wbw..'],
  mid:   ['..e.e..', 'wwsbsww', 'wwwbwww', '.w.b.w.'],
  down:  ['..e.e..', '..sbs..', '.wwbww.', 'ww.b.ww', 'w.....w'],
  rest:  ['.e.e.', '..b..', '.wbw.', 'wsbsw', 'wwbww', 'w...w'],       // wings folded flat, a little tent
  shake: ['.e.e.', '..b..', 'wwbww', 'wsbsw', '.wbw.', '.w.w.'],
  small: ['w...w', 'wwbww', '.wbw.'],                                  // the second moth
  small2:['..b..', '.wbw.', 'wwbww', 'w...w'],
  luna:  ['...e...e...', '....e.e....', 'gggg.b.gggg', 'ggkggbggkgg', '.ggggbgggg.', '..gggbggg..', '...g.b.g...', '..gg...gg..', '..g.....g..', '.g.......g.'],
  // the shadow: rounded wings and feathery feelers, so it reads as a moth and not a bat
  cast1: ['...x.......x...', '....x.....x....', '.....x...x.....', '.xxxx.xxx.xxxx.', 'xxxxxxxxxxxxxxx', 'xxxxxxxxxxxxxxx', '.xxxxxxxxxxxxx.', '..xxxxxxxxxxx..', '..xxxxx.xxxxx..', '...xxx...xxx...'],
  cast2: ['....x.....x....', '.....x...x.....', '......x.x......', '...xx.xxx.xx...', '..xxxxxxxxxxx..', '..xxxxxxxxxxx..', '...xxxxxxxxx...', '...xxxxxxxxx...', '...xxxx.xxxx...', '....xx...xx....'],
  luna2: ['...e...e...', '....e.e....', '..gg.b.gg..', '.gkggbggkg.', '..gggbggg..', '...ggbgg...', '...g.b.g...', '..gg...gg..', '..g.....g..', '.g.......g.']
};
const FLAP = ['up', 'mid', 'down', 'mid'];
const INK = { w: [156, 98, 50], s: [108, 64, 36], b: [44, 24, 16], e: [96, 58, 34] };   // against light: the wings let some of it through, the body does not
const PALE = [255, 236, 190], DIM = [190, 170, 146];                                  // out in the room, near and far
const LUNA = { g: [190, 240, 170], k: [250, 214, 120], b: [240, 248, 214], e: [214, 196, 128], o: [30, 56, 40] };

function compile(rows, outline) {
  const pad = outline ? 1 : 0, w = rows[0].length + 2 * pad, h = rows.length + 2 * pad, dots = [];
  const at = (x, y) => { const r = rows[y - pad]; const c = r && r[x - pad]; return c && c !== '.' ? c : null; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let c = at(x, y);
    if (!c && outline && (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1))) c = 'o';
    if (c) dots.push([x - (w >> 1), y - (h >> 1), c]);
  }
  return { w, h, dots };
}
const SPR = {};
for (const n in ART) SPR[n] = compile(ART[n], n.startsWith('luna'));

/* ---------- time ---------- */
function nthSunday(year, month, n) { return 1 + (7 - new Date(Date.UTC(year, month, 1)).getUTCDay()) % 7 + 7 * (n - 1); }
function chicagoHour(ms) {
  const y = new Date(ms).getUTCFullYear();
  const start = Date.UTC(y, 2, nthSunday(y, 2, 2), 8), end = Date.UTC(y, 10, nthSunday(y, 10, 1), 7);
  const t = ms - (ms >= start && ms < end ? 5 : 6) * 36e5;
  return ((t % 864e5) + 864e5) % 864e5 / 36e5;
}
function sunUp(ms) {
  const d = ms / 864e5 + 2440587.5 - 2451545;
  const g = (357.529 + 0.98560028 * d) * RAD;
  const L = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * RAD;
  const e = (23.439 - 3.6e-7 * d) * RAD;
  const dec = Math.asin(Math.sin(e) * Math.sin(L)), ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const ha = (280.46061837 + 360.98564736629 * d + LON) * RAD - ra;
  return Math.asin(Math.sin(LAT * RAD) * Math.sin(dec) + Math.cos(LAT * RAD) * Math.cos(dec) * Math.cos(ha)) > -0.833 * RAD;
}

/* what kind of night it is for a moth (pure) */
function moodOf(env, mode) {
  env = env || {};
  const sc = SCENES[mode || env.mode] || SCENES.Bonsai;
  const timed = typeof env.ms === 'number' && Math.abs(env.ms) < 8e15;
  const temp = typeof env.temp === 'number' && isFinite(env.temp) ? env.temp : 55;
  const day = timed && sunUp(env.ms), h = timed ? chicagoHour(env.ms) : 21;
  const out = sc.outdoor && (env.wx === 2 || env.wx === 3 || env.wx === 4 || temp < 45);
  return { day, late: !day && h >= 0 && h < 6, temp, cold: temp <= 40, warm: temp >= 60, hot: temp >= 70,
    none: out, slow: sc.outdoor && env.wx === 5 };
}

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

function create(opts) {
  let seed = ((opts && opts.seed) | 0) ^ 0x3a7c1, visits = 0;
  const rnd = () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const between = (a, b) => a + rnd() * (b - a);

  let clock = 0, mode = null, sc = null, lamp = null, lampNo = 0, mood = null;
  let lit = [], litFor = [], moths = [], act = null, actT = 0, ph = 0, phT = 0, actDone = false, from = null, queued = null, queuedT = 0;
  let plan = null, visitT = 0, nextAct = between(150, 300);
  let luna = null, second = false, ctx, tone, at, drawn = null, shadowOn = false, shadowK = 0, guest = 0;

  const inKeep = (x, y, px, py) => sc.keep.some(k => x >= k[0] - px && x <= k[2] + px && y >= k[1] - py && y <= k[3] + py);
  /* ease a point back onto the screen (never faster than a moth flies) and keep it out of the words */
  function fence(m, dt, loose) {
    if (!loose) {
      const s = 90 * dt;
      if (m.x < 5) m.x = Math.min(5, m.x + s); else if (m.x > 234) m.x = Math.max(234, m.x - s);
      if (m.y < 6) m.y = Math.min(6, m.y + s); else if (m.y > 233) m.y = Math.max(233, m.y - s);
    }
    for (const k of sc.keep) {
      const x0 = k[0] - 4, y0 = k[1] - 4, x1 = k[2] + 4, y1 = k[3] + 4;
      if (m.x <= x0 || m.x >= x1 || m.y <= y0 || m.y >= y1) continue;
      const d = [m.x - x0, x1 - m.x, m.y - y0, y1 - m.y];
      if (x0 < 5) d[0] = 1e9;
      const i = d.indexOf(Math.min(...d)), s = Math.max(1, 90 * dt);      // out by the nearest side, a step at a time
      if (i === 0) { m.x = Math.max(x0, m.x - s); m.vx = -Math.abs(m.vx); } else if (i === 1) { m.x = Math.min(x1, m.x + s); m.vx = Math.abs(m.vx); }
      else if (i === 2) { m.y = Math.max(y0, m.y - s); m.vy = -Math.abs(m.vy); } else { m.y = Math.min(y1, m.y + s); m.vy = Math.abs(m.vy); }
    }
  }

  /* ---------- drawing ---------- */
  function dot(x, y, c) {
    if (x < 0 || y < 0 || x > 239 || y > 239 || inKeep(x, y, 0, 0)) return;
    if (tone) c = tone(c[0], c[1], c[2], x, y) || c;
    ctx.fillStyle = 'rgb(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ')';
    ctx.fillRect(x, y, 1, 1);
  }
  const see = (x, y) => { const c = at && at(clamp(x, 0, 239), clamp(y, 0, 239)); return c && c.length > 2 ? c : [60, 50, 50]; };
  /* how bright it is behind a moth: the middle one of five readings, so a thin glazing bar does not count */
  function lumAt(x, y) {
    const v = [[0, 0], [-2, 0], [2, 0], [0, -2], [0, 2]].map(([dx, dy]) => { const c = see(x + dx, y + dy); return c[0] * .3 + c[1] * .59 + c[2] * .11; });
    v.sort((a, b) => a - b);
    return v[2];
  }
  /* how well the lamps light a spot, 0 to 1. Out past the light a moth cannot be seen, so that is where it comes from and goes to */
  function glow(x, y) {
    if (mood.day) return 1;
    let best = 0;
    sc.lamps.forEach((l, i) => { if (lit[i]) best = Math.max(best, clamp(1 - (Math.hypot(x - l.cx, y - l.cy) - l.r) / 26, 0, 1)); });
    return best;
  }
  function paintMoth(m, name) {
    const a = m.a;
    if (!(a >= .04)) return;
    const sp = SPR[name], x = Math.round(m.x), y = Math.round(m.y);
    const lum = lumAt(x, y);
    /* dark against light, pale against dark. Round a lit lamp only the glass itself counts as light (its halo on the wall must not flip the colour) */
    const g = lamp.glass, onGlass = mood.day || !lit[lampNo] || (x >= g[0] && x <= g[2] && y >= g[1] && y <= g[3]);
    if (!onGlass) m.dark = false;
    else if (m.dark === null) m.dark = lum > 138;
    else if (lum > 150) m.dark = true; else if (lum < 125) m.dark = false;   // two thresholds: no flicker on an edge
    const d = Math.hypot(x - lamp.cx, y - lamp.cy), near = clamp(1 - (d - 12) / 40, 0, 1);
    const w = [0, 1, 2].map(i => DIM[i] + (PALE[i] - DIM[i]) * near);
    const col = m.dark ? INK : { w, s: w.map(v => v * .72), b: [112, 82, 60], e: w.map(v => v * .8) };
    for (const [dx, dy, c] of sp.dots) {
      let k = col[c];
      if (a < .98) { const bg = see(x + dx, y + dy); k = [bg[0] + (k[0] - bg[0]) * a, bg[1] + (k[1] - bg[1]) * a, bg[2] + (k[2] - bg[2]) * a]; }
      dot(x + dx, y + dy, k);
    }
  }
  function paintLuna(l) {
    const sp = SPR[l.sit || (clock * 5 | 0) % 2 ? (l.sit ? 'luna' : 'luna2') : 'luna'], x = Math.round(l.x), y = Math.round(l.y);
    for (const [dx, dy, c] of sp.dots) dot(x + dx, y + dy, LUNA[c]);
  }
  /* the moth's shadow, huge, on the wall behind the lamp. k 0..1: how dark */
  function paintShadow(m, k) {
    if (!lamp.cast || k <= 0) return;
    const sp = SPR[(clock * 3 | 0) % 2 ? 'cast2' : 'cast1'], S = 2;
    const has = new Set(sp.dots.map(d => d[0] + ',' + d[1]));
    const cx = Math.round(lamp.cast[0] + (m.x - lamp.cx) * .6), cy = Math.round(lamp.cast[1] + (m.y - lamp.cy) * .4);
    for (const [dx, dy] of sp.dots) for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const x = cx + dx * S + i, y = cy + dy * S + j, g = lamp.glass;
      if (x >= g[0] - 2 && x <= g[2] + 2 && y >= g[1] - 2 && y <= g[3] + 2) continue;   // never on the light itself
      if (x < 0 || y < 0 || x > 239 || y > 239) continue;
      const edge = !(has.has((dx - 1) + ',' + dy) && has.has((dx + 1) + ',' + dy) && has.has(dx + ',' + (dy - 1)) && has.has(dx + ',' + (dy + 1)));
      const c = see(x, y), f = 1 - (edge ? .22 : .38) * k;            // a soft rim round a darker middle
      dot(x, y, [c[0] * f, c[1] * f, c[2] * f]);
    }
    shadowOn = true;
  }

  /* ---------- the Bonsai screen's own winter moth ----------
     In winter that screen draws a bigger cream moth round the same lantern for 15 s of every 67 (two cream wings either side of a
     brown body one dot wide). While it is about, ours sit still low on the glass and watch, and nothing odd begins. */
  const isCream = c => Math.abs(c[0] - 234) <= 12 && Math.abs(c[1] - 220) <= 10 && Math.abs(c[2] - 193) <= 14;
  const isBody = c => Math.abs(c[0] - 106) <= 9 && Math.abs(c[1] - 80) <= 6 && Math.abs(c[2] - 65) <= 9;
  function guestThere() {
    const wing = (x, y) => { for (let k = -2; k <= 2; k++) if (isCream(see(x, y + k))) return true; return false; };
    for (let y = 140; y <= 185; y += 2) for (let x = 184; x <= 239; x += 3) {
      if (!isCream(see(x, y))) continue;
      for (let by = y - 3; by <= y + 3; by++) for (let bx = x - 5; bx <= x + 5; bx++)
        if (bx >= 2 && bx <= 237 && isBody(see(bx, by)) && wing(bx - 2, by) && wing(bx + 2, by)) return true;
    }
    return false;
  }

  /* ---------- a moth ---------- */
  function newMoth(no) {
    return { no, x: 0, y: 0, vx: 0, vy: 0, doing: 'away', t: 0, left: 0, wx: 0, wy: 0, wt: 0, dark: null, a: 0, flap: rnd() * 4, spot: null, lamp: 0, walk: 0, step: 0 };
  }
  const go = (m, doing, left) => { m.doing = doing; m.t = 0; m.left = left; m.wt = 0; };
  const restFor = () => (mood.cold ? between(8, 15) : mood.warm ? between(1, 2.5) : between(2, 5)) * (mood.late ? 2.5 : 1);
  const flyFor = () => (mood.cold ? between(2, 4) : mood.warm ? between(11, 20) : between(6, 12)) * (mood.late ? .6 : 1);
  function enter(m) {                                     // from out in the dark, past the edge of the lamp's light
    const far = lamp.r + 30;
    let a = 0, x = 0, y = 0;
    for (let i = 0; i < 6; i++) { a = rnd() * Math.PI * 2; x = lamp.cx + Math.cos(a) * far; y = lamp.cy - Math.abs(Math.sin(a)) * far; if (!inKeep(x, y, 8, 8)) break; }
    m.x = x; m.y = y; m.vx = m.vy = 0; m.a = 0; m.dark = null;
    go(m, 'come', 0);
  }
  function leave(m) {                                     // off by the nearest way out; at night the dark takes it first
    let best = null, bd = 1e9;
    for (const p of [[-14, m.y - 18], [254, m.y - 18], [m.x + (m.x < lamp.cx ? -30 : 30), -14]]) { const d = Math.hypot(p[0] - m.x, p[1] - m.y); if (d < bd) { bd = d; best = p; } }
    m.spot = best; go(m, 'leave', 0);
  }
  function settle(m, spot) { m.spot = spot; m.x = spot[0]; m.y = spot[1]; m.vx = m.vy = 0; }
  const pickPerch = m => lamp.perch[(Math.floor(rnd() * lamp.perch.length) + m.no) % lamp.perch.length];
  const inside = m => m.x >= 5 && m.x <= 234 && m.y >= 6 && m.y <= 233;

  /* steer toward (tx, ty): quick, a bit under-damped, so the turns overshoot and loop */
  function steer(m, dt, tx, ty, pull, top) {
    m.vx += ((tx - m.x) * pull - m.vx * 3.2) * dt; m.vy += ((ty - m.y) * pull - m.vy * 3.2) * dt;
    const v = Math.hypot(m.vx, m.vy);
    if (v > top) { m.vx *= top / v; m.vy *= top / v; }
    m.x += m.vx * dt; m.y += m.vy * dt;
  }
  const reached = (m, p, r) => Math.hypot(m.x - p[0], m.y - p[1]) < r;
  function move(m, dt) {
    m.t += dt;
    const speed = mood.slow ? .55 : mood.cold ? .8 : mood.warm ? 1.15 : 1;
    m.flap += dt * 13 * (mood.slow ? .7 : 1);
    if (m.doing === 'come') {
      steer(m, dt, lamp.cx + Math.sin(clock * 5 + m.no) * 6, lamp.cy - 6 + Math.cos(clock * 7) * 5, 9 * speed, 46 * speed);
      fence(m, dt, true);
      if (inside(m) && reached(m, [lamp.cx, lamp.cy], lamp.r)) go(m, 'fly', flyFor());
    } else if (m.doing === 'fly') {
      m.wt -= dt;
      if (m.wt <= 0) {                                    // a sudden change of mind
        const a = rnd() * Math.PI * 2, bump = rnd() < .16, r = bump ? 0 : between(9, lamp.r);
        m.wt = between(.25, .8) / speed; m.wx = clamp(lamp.cx + Math.cos(a) * r, 8, 231); m.wy = lamp.cy + Math.sin(a) * r * .75 - (bump ? 0 : 5);
      }
      steer(m, dt, m.wx + Math.sin(clock * 11 + m.no * 2) * 3, m.wy + Math.cos(clock * 14 + m.no) * 3, 22 * speed, 55 * speed);
      if (m.t > m.left && reached(m, [lamp.cx, lamp.cy], lamp.r + 8)) { go(m, 'land', 0); m.spot = pickPerch(m); m.lamp = lampNo; }
    } else if (m.doing === 'land') {
      steer(m, dt, m.spot[0], m.spot[1], 30, 40 * speed);
      if (reached(m, m.spot, 1.6)) { settle(m, m.spot); go(m, 'perch', restFor()); }
    } else if (m.doing === 'perch') {
      m.walk -= dt;                                       // now and then a few steps
      if (m.walk <= 0) { m.walk = between(1.5, 4); m.step = rnd() < .6 ? (rnd() < .5 ? -1 : 1) * 3 : 0; }
      if (m.step && m.walk < .8) {
        const d = Math.sign(m.step);
        m.x = clamp(m.x + d, m.spot[0] - 3, m.spot[0] + 3); m.step -= d; m.walk = m.step ? .79 : between(1.5, 4);
      }
      if (m.t > m.left) { go(m, 'fly', flyFor()); m.vx = between(-30, 30); m.vy = -between(10, 35); }
    } else if (m.doing === 'home') {
      steer(m, dt, m.spot[0], m.spot[1], 30, 40 * speed);
      if (reached(m, m.spot, 1.6)) { settle(m, m.spot); go(m, mood.day ? 'sleep' : 'dark', 0); }
    } else if (m.doing === 'leave') {
      steer(m, dt, m.spot[0], m.spot[1], 5, 50 * speed);
      fence(m, dt, true);
      if (m.x < -8 || m.x > 247 || m.y < -8 || (!mood.day && m.a < .03 && m.t > .6)) { m.doing = 'away'; m.a = 0; }
    }
    if (m.doing === 'fly' || m.doing === 'land') fence(m, dt);
    else if (m.doing === 'home') fence(m, dt, true);
  }
  function poseOf(m) {
    if (m.doing === 'sleep' || m.doing === 'dark') return 'rest';
    if (m.doing === 'perch') {
      const shiver = mood.cold ? m.t % 5 > 1.6 || m.t > m.left - 2 : m.left - m.t < .5;
      return shiver && (clock * 7 | 0) % 2 ? 'shake' : 'rest';
    }
    if (m.no) return (m.flap | 0) % 2 ? 'small2' : 'small';
    return FLAP[(m.flap | 0) % 4];
  }

  /* ---------- odd moments. Each starts where the moth is and ends by letting it fly on from where it is ---------- */
  function start(name) {
    const m = moths[0];
    if (name === 'shadow' && !lamp.cast) name = 'eight';   // a shadow needs a wall behind the lamp; only Bonsai's paper wall is one
    if (name === 'luna' && luna) name = 'eight';            // one great visitor at a time: the last is still on her way out
    act = name; actT = 0; ph = 0; phT = 0; actDone = false; from = null;
    go(m, 'act', DUR[name]);
    if (name === 'luna') {                                 // she comes down out of the top of the screen, on the side clear of words
      const top = lamp.top, clear = s => { for (let i = 0; i <= 12; i++) { const k = i / 12; if (inKeep(top[0] + s * 46 * (1 - k), -12 + (top[1] + 12) * k, 8, 8)) return false; } return true; };
      let side = top[0] > 120 ? -1 : 1;
      if (!clear(side) && clear(-side)) side = -side;
      luna = { ph: 'in', t: 0, side, top, x0: top[0] + side * 46, y0: -12, x: top[0] + side * 46, y: -12, sit: false };
    }
  }
  function finish() {
    const m = moths[0];
    if (luna && luna.ph !== 'out') { luna.ph = 'out'; luna.t = 0; luna.x0 = luna.x; luna.y0 = luna.y; luna.sit = false; }   // she leaves the way she came, from wherever she is
    act = null; actT = 0;
    if (m && m.doing === 'act') go(m, 'fly', flyFor());
  }
  function moveLuna(dt) {
    const l = luna, top = l.top;
    l.t += dt;
    if (l.ph === 'in') {
      const k = clamp(l.t / 6, 0, 1), e = k * k * (3 - 2 * k), w = Math.sin(k * Math.PI);   // the sway is nothing at both ends
      l.x = l.x0 + (top[0] - l.x0) * e + Math.sin(l.t * 2.2) * 7 * w; l.y = l.y0 + (top[1] - l.y0) * e + Math.sin(l.t * 4) * 4 * w;
      if (k >= 1) { l.ph = 'sit'; l.t = 0; l.sit = true; l.x = top[0]; l.y = top[1]; }
    } else if (l.ph === 'sit') {
      if (l.t > 7) { l.ph = 'out'; l.t = 0; l.x0 = l.x; l.y0 = l.y; l.sit = false; }
    } else {
      const k = clamp(l.t / 5, 0, 1), w = Math.min(1, k * 4);
      l.x = l.x0 + l.side * 60 * k + Math.sin(l.t * 2.2) * 7 * w; l.y = l.y0 + (-20 - l.y0) * k * k + Math.sin(l.t * 4) * 4 * w;
      if (k >= 1) luna = null;                             // by now she is above the top of the screen
    }
  }
  function playAct(m, dt) {
    const cx = lamp.cx, cy = lamp.cy, flap = () => FLAP[(m.flap | 0) % 4];
    const next = n => { ph = n === undefined ? ph + 1 : n; phT = 0; };
    m.t += dt; m.flap += dt * 13; phT += dt;
    if (act === 'eight') {
      const a = actT / DUR.eight * Math.PI * 4;           // twice round
      const k = clamp(actT / .8, 0, 1);
      steer(m, dt, cx + Math.sin(a) * 24 * k, cy - 8 + Math.sin(2 * a) * 11 * k, 90, 120);
      fence(m, dt);
      if (actT >= DUR.eight) actDone = true;
      return flap();
    }
    if (act === 'bonk') {                                 // back off, charge the glass, bounce, fall, see stars, get up
      const g = lamp.glass, sd = lamp.side || -1, edge = sd < 0 ? g[0] : g[2], pre = [edge + sd * 14, cy - 6], hit = [edge - sd * 3, cy], fl = lamp.floor;
      if (ph === 0) { steer(m, dt, pre[0], pre[1], 40, 60); fence(m, dt); if (reached(m, pre, 4) || phT > 2.5) next(); }
      else if (ph === 1) { steer(m, dt, hit[0] - sd * 8, hit[1], 120, 90); if ((hit[0] - m.x) * sd >= -.5) { from = [m.x, m.y]; m.vx = m.vy = 0; next(); } else if (phT > 1.5) next(5); }
      else if (ph === 2) { m.x = from[0] + sd * Math.min(phT, .3) * 20; m.y = from[1]; if (phT >= .3) { from = [m.x, m.y]; next(); } }
      else if (ph === 3) { const k = Math.min(phT / .7, 1); m.x = from[0] + (fl[0] - from[0]) * k + Math.sin(k * 9) * 3 * (1 - k); m.y = from[1] + (fl[1] - from[1]) * k * k; if (k >= 1) next(); }
      else if (ph === 4) { m.x = fl[0]; m.y = fl[1]; m.vx = m.vy = 0; if (phT > 2.1) next(); return 'rest'; }
      else { steer(m, dt, cx + sd * 10, cy - 14, 30, 45); fence(m, dt); if (phT > .9) actDone = true; }
      return flap();
    }
    if (act === 'visit') {                                // off to sit on something else in the room for a while
      const s = lamp.visit;
      if (ph === 0) { steer(m, dt, s[0], s[1] - clamp(2.5 - phT, 0, 2.5) * 5, 26, 55); fence(m, dt); if (reached(m, s, 1.6)) { settle(m, s); next(); } else if (phT > 6) next(2); }
      else if (ph === 1) { if (phT > 5) next(); return phT > 3.5 && (clock * 7 | 0) % 2 ? 'shake' : 'rest'; }
      else { steer(m, dt, cx, cy - 16, 22, 55); fence(m, dt); if (phT > 1.5) actDone = true; }
      return flap();
    }
    if (act === 'shadow') {                               // close to the flame, slow, and enormous on the wall
      const g = lamp.glass;
      steer(m, dt, cx + Math.sin(actT * 1.9) * (g[2] - g[0]) * .35, cy + Math.cos(actT * 2.7) * 4, 30, 40);
      fence(m, dt);
      if (actT >= DUR.shadow) actDone = true;
      return flap();
    }
    /* luna: a great pale green visitor glides in, sits on top of the lamp, and leaves. The little one flies to the glass and watches */
    const p = lamp.watch || lamp.perch[0];
    if (!luna) { actDone = true; return ph ? 'rest' : flap(); }
    if (ph === 0) { steer(m, dt, p[0], p[1], 30, 40); fence(m, dt); if (reached(m, p, 1.6)) { settle(m, p); next(); } return flap(); }
    return 'rest';
  }

  /* ---------- the visit ---------- */
  function readLamps(dt, now) {
    sc.lamps.forEach((l, i) => {
      let n = 0;
      for (const [x, y] of l.probes) { const c = see(x, y); if (l.lit(c[0], c[1], c[2])) n++; }
      const v = n * 2 > l.probes.length;
      if (now) { lit[i] = v; litFor[i] = 0; }
      else if (v !== lit[i]) { litFor[i] += dt; if (litFor[i] > .25) { lit[i] = v; litFor[i] = 0; } }
      else litFor[i] = 0;
    });
  }
  function arrive() {
    visits++; visitT = 0; act = null; luna = null; moths = [newMoth(0)]; lit = []; litFor = []; guest = 0; shadowK = 0;
    second = !sc.outdoor && rnd() < .8;
    plan = { at: between(1.5, 4.5), there: rnd() < .4, act: rnd() < .22 ? between(8, 16) : 0, luna: rnd() < 1 / 50, who: rnd() };
    lampNo = 0; lamp = sc.lamps[0];
  }

  function frame(context, dt, env) {
    if (!context || !env || !Object.prototype.hasOwnProperty.call(SCENES, env.mode)) { drawn = null; return; }
    ctx = context; at = typeof env.at === 'function' ? env.at : null;
    tone = typeof env.tone === 'function' ? env.tone : null;
    dt = dt > 0 ? Math.min(dt, .5) : 0;
    const fresh = !!env.fresh || env.mode !== mode || !moths.length;
    mode = env.mode; sc = SCENES[mode];
    if (fresh) arrive();
    mood = moodOf(env, mode);
    clock += dt; visitT += dt; shadowOn = false; drawn = null;
    readLamps(dt, fresh);
    if (fresh) {                                          // choose a lamp that is lit (or any, by day)
      const on = sc.lamps.map((l, i) => i).filter(i => mood.day || lit[i]);
      if (on.length) lampNo = on[Math.floor(plan.who * on.length)];
    }
    const night = !mood.none && !mood.day;
    if (act && !(night && lit[lampNo])) finish();         // the light went, or the day or the rain came: the show is over
    if (night && !lit[lampNo] && lit.indexOf(true) >= 0) lampNo = lit.indexOf(true);   // this lamp is out and another burns: go there
    lamp = sc.lamps[lampNo];
    const lively = night && !!lit[lampNo];
    guest = mode === 'Bonsai' && lively && at && guestThere() ? 2.5 : Math.max(0, guest - dt);
    const shy = guest > 0;
    if (act && shy && act !== 'luna') finish();
    const m = moths[0];

    moths.forEach((q, i) => {
      if (q.doing === 'away' || q.doing === 'act') return;
      const unseen = (q.doing === 'come' || q.doing === 'leave') && q.a < .3;
      if (mood.none || (i && !(lively && mood.hot))) {    // rain or cold outdoors, or no night for a second moth: off it goes
        if (unseen) q.doing = 'away'; else if (q.doing !== 'leave') leave(q);
        return;
      }
      if (!lively) {                                      // by day asleep; with the light out, still and waiting where it was
        if (q.doing === 'sleep' || q.doing === 'dark') q.doing = mood.day ? 'sleep' : 'dark';
        else if (unseen) q.doing = 'away';
        else { if (q.doing !== 'home') go(q, 'home', 0); q.spot = lamp.sleep; }
        return;
      }
      if (q.doing === 'sleep' || q.doing === 'dark') { go(q, 'fly', flyFor()); q.vx = between(-20, 20); q.vy = -between(10, 25); }
      else if (q.doing === 'home') go(q, 'fly', flyFor());
      else if (q.doing === 'leave') go(q, 'come', 0);
      else if ((q.doing === 'perch' || q.doing === 'land') && q.lamp !== lampNo) go(q, 'fly', flyFor());
      if (shy) {
        if (q.doing === 'fly') { go(q, 'land', 0); q.spot = (lamp.low || lamp.perch)[q.no % 2]; q.lamp = lampNo; }
        else if (q.doing === 'perch') q.left = Math.max(q.left, q.t + 1.5);
      }
    });

    if (m.doing === 'away' && !mood.none) {
      if (mood.day) { if (fresh) { settle(m, lamp.sleep); go(m, 'sleep', 0); m.a = null; m.dark = null; } }   // found asleep, wings flat
      else if (lively) {
        if (fresh && (plan.there || mood.cold) && (mood.cold || rnd() < .4)) { settle(m, pickPerch(m)); m.lamp = lampNo; go(m, 'perch', mood.cold ? between(5, 7) : between(1, 3)); m.a = null; m.dark = null; }
        else if ((fresh && plan.there) || visitT >= plan.at) enter(m);
      }
    }
    if (second && lively && mood.hot && !shy && moths.length < 2 && m.doing !== 'away' && visitT > plan.at + 3) { const q = newMoth(1); moths.push(q); enter(q); }

    if (queued) { queuedT += dt; if (!lively || queuedT > 8) queued = null; else if (m.doing === 'away') enter(m); }   // no lit lamp, no show
    if (lively && !act && !shy && m.a > .7 && (m.doing === 'fly' || m.doing === 'land' || m.doing === 'perch')) {
      nextAct -= dt;
      if (queued) { start(queued); queued = null; }
      else if (plan.luna && visitT > (mode === 'Bonsai' ? 28 : 7)) { plan.luna = false; start('luna'); }
      else if (nextAct <= 0 || (plan.act && visitT > plan.act && !mood.cold)) {
        nextAct = between(150, 300); plan.act = 0;
        const can = ACTS.filter(a => a !== 'luna' && (a !== 'shadow' || lamp.cast));
        start(can[Math.floor(rnd() * can.length)]);
      }
    }
    if (act) actT += dt;

    /* move, then draw: shadow behind, then moths, then the visitor */
    const poses = [];
    for (let left = dt, first = true; left > 1e-9 || first; first = false) {
      const h = Math.min(left, 1 / 60); left -= h;
      moths.forEach((q, i) => {
        if (q.doing === 'act') poses[i] = playAct(q, h);
        else if (q.doing !== 'away') { move(q, h); poses[i] = poseOf(q); }
      });
      if (luna) moveLuna(h);
    }
    if (act && (actDone || actT > DUR[act] + 6)) finish();
    shadowK = clamp(shadowK + (act === 'shadow' && actT < DUR.shadow - 1.2 ? dt : -dt) / 1.2, 0, 1);
    if (shadowK > 0) paintShadow(m, shadowK);
    moths.forEach((q, i) => {
      if (q.doing === 'away') return;
      const g = glow(q.x, q.y), want = q.doing === 'come' || q.doing === 'leave' ? g : Math.max(g, .8);
      q.a = q.a === null ? want : q.a + clamp(want - q.a, -dt * 2.2, dt * 2.2);
      let p = poses[i] || poseOf(q);
      if (q.doing === 'sleep' && (clock % 13) > 12.6) p = 'shake';     // one small twitch
      paintMoth(q, p);
      q.pose = p;
    });
    moths = moths.filter((q, i) => !i || q.doing !== 'away');
    if (luna) paintLuna(luna);
    if (act === 'bonk' && ph === 2 && from) { const g = lamp.glass, sd = lamp.side || -1; for (const [dx, dy] of [[0, -5], [2, -4], [2, 5], [0, 6]]) dot((sd < 0 ? g[0] + 1 : g[2] - 1) - sd * dx, lamp.cy + dy, [90, 40, 20]); }
    if (act === 'bonk' && ph === 4) {                      // seeing stars
      for (let i = 0; i < 3; i++) {
        const a = actT * 3.2 + i * 2.09, x = Math.round(m.x + Math.cos(a) * 5), y = Math.round(m.y - 5 + Math.sin(a) * 2);
        dot(x, y, [255, 255, 255]); dot(x - 1, y, [255, 214, 56]); dot(x + 1, y, [255, 214, 56]); dot(x, y - 1, [255, 214, 56]); dot(x, y + 1, [255, 214, 56]);
      }
    }
    if (m.doing !== 'away' && m.a >= .04) drawn = m;
  }

  return {
    frame(context, dt, env) {
      try { frame(context, dt, env); } catch (err) { moths = []; drawn = null; act = null; luna = null; /* a moth never takes the screen down */ }
    },
    inner: frame,                                          // the same without the safety net, for the tests
    state() {
      const m = drawn;
      return { mode, on: !!m, doing: m ? m.doing : 'away', pose: m ? m.pose : null, x: m ? Math.round(m.x) : 0, y: m ? Math.round(m.y) : 0,
        dark: m ? !!m.dark : false, a: m ? m.a : 0, act, ph, lamp: lampNo, lit: lit.slice(), shadow: shadowOn, guest: guest > 0,
        moths: moths.filter(q => q.doing !== 'away').map(q => ({ no: q.no, x: q.x, y: q.y, a: q.a, doing: q.doing, pose: q.pose })),
        luna: luna ? { x: luna.x, y: luna.y, sit: luna.sit, ph: luna.ph } : null };
    },
    force(name) {
      if (ACTS.indexOf(name) < 0) return false;
      queued = name; queuedT = 0; return true;
    }
  };
}

const Moth = { HOMES, ACTS, DUR, SCENES, ART, create, chicagoHour, sunUp, mood: moodOf };
if (typeof module !== 'undefined' && module.exports) module.exports = Moth;
else root.Moth = Moth;
})(typeof window !== 'undefined' ? window : globalThis);
