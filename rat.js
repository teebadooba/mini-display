/* The rat in the steelwork under the "L trains" station. No dependencies.
   Browser: window.Rat. Node (tests): require('./rat.js'). Measurements in NOTES.md. */
(function (root) {
'use strict';
const LAT = 41.89, LON = -87.61, RAD = Math.PI / 180;
const HOMES = ['L trains'];
const ACTS = ['fry', 'stare', 'cup', 'pizza'];
const DUR = { fry: 10, stare: 6.5, cup: 11, pizza: 10 };
const TOP = 222, BOTTOM = 233;          // he never draws above the rail or onto the street (y 234)
const BASE = 230;                       // bottom edge of his outline: feet on row 229, the girder's lower lip
const COLS = [14, 56, 98, 140, 182, 224], CW = 5;   // steel columns, left edges
const HID = 16;                         // how far behind a column's middle he stands to be wholly out of sight

const PAL = {
  K: [20, 12, 18],                                            // outline
  f: [166, 138, 116], F: [122, 98, 86], l: [208, 188, 168],   // fur, shaded fur, belly
  p: [246, 146, 156], P: [196, 92, 112],                      // pink, inner ear
  k: [8, 6, 10], w: [255, 255, 255],                          // eye, glint
  y: [255, 212, 72], Y: [214, 150, 40],                       // fry, crust shade
  c: [255, 204, 70], r: [198, 44, 36], b: [200, 128, 58],     // cheese, pepperoni, crust
  W: [236, 238, 240], S: [150, 98, 58], G: [60, 130, 88],     // cup, sleeve, logo
  d: [170, 210, 255], s: [226, 236, 248], h: [214, 204, 196]                      // drip, breath
};

/* ---------- sprites, facing right ('.' empty; outline added by code) ---------- */
const ART = {
  stand: [
    '..............pp.....',
    '.........ffffpPff....',
    '.......ffffffffffff..',
    '......ffffffffffkwffp',
    'p....FfffffffffffllP.',
    '.p..pFFffflllllll....',
    '..pp..pp......pp.....'],
  runA: [                                   // stretched out
    '...............pp....',
    '..........ffffpPff...',
    '.......ffffffffffff..',
    'pp...fffffffffffkwffp',
    '..pppFffffffffffllP..',
    '.....FFfflllllll.....',
    '....pp..........pp...'],
  runB: [                                   // gathered, back humped
    '.........ffff.pp.....',
    '.......ffffffpPff....',
    '......fffffffffffff..',
    'p....fffffffffffkwffp',
    '.pp..Fffffffffffflll.',
    '...ppFFfffllllll.....',
    '.........pp.pp.......'],
  sniff: [                                  // up on his haunches
    '.........pp....',
    '.......ffpPf...',
    '......ffffffff.',
    '......ffffkwffp',
    '.....ffffflllP.',
    '....fffffllpp..',
    '...fffffflll...',
    '..Ffffffflll...',
    'ppppFFF..pp....'],
  groomA: [
    '............pp.......',
    '..........ffpPf......',
    '.......ffffffffff....',
    '.....ffffffffkkfff...',
    '....Fffffffffffpppf..',
    'p...FFfffflllllppp...',
    '.pppppp.....pp.......'],
  groomB: [
    '.....................',
    '..........ffffpp.....',
    '.......ffffffpPff....',
    '.....ffffffffffffff..',
    '....Fffffffffffkkpf..',
    'p...FFffffllllpppp...',
    '.pppppp.....pp.......'],
  freeze: [                                 // low, ears laid back, eye wide
    '.....................',
    '.....................',
    '.........fffppp......',
    '......fffffffPPfff...',
    '.....Fffffffffffwkfp.',
    '....FFfffffffffffllP.',
    'pppppppp......pp.....'],
  hunch: [                                  // fluffed against the cold
    '.........f.f.pp......',
    '......f.ffffpPf......',
    '.....fffffffffffff...',
    '....ffffffffffkkffp..',
    '...ffffffffffffflll..',
    'p..fFfflllllllll.....',
    '.pppp.pp....pp.......'],
  flat: [                                   // hot: spread on the steel
    '.....................',
    '.....................',
    '.....................',
    '..............pp.....',
    '.......fffffffpPff...',
    'ppppppFfffffffffkkffp',
    '....pppFllllllllllpp.'],
  front: [                                  // standing tall, looking at you
    '.pp.....pp...',
    '.pPfffffPp...',
    '..fffffff....',
    '..fwkfwkf....',
    '..fkkfkkf....',
    '...fflff.....',
    '....lpl......',
    '..fpflfpf...p',
    '..pp...pppppp'],
  fry: ['......yy', '....yyY.', '..yyY...', 'yyY.....', 'Y.......'],
  pizza: [
    'bb..........',
    'bbccc.......',
    'bbcrrccc....',
    'bbcrrcccccc.',
    'bbcccccrrccc',
    'bbcrccccccY.',
    'bbcccYY.....'],
  cup: [                                    // upside down, and walking
    '...WWWW...',
    '..WWWWWW..',
    '..SSSSSS..',
    '.SSSGGSSS.',
    '.SSSGGSSS.',
    '.WWWWWWWW.',
    'WWWWWWWWWW'],
  cupTail: ['......', '......', '......', '......', 'p.....', '.p...p', '..pppp'],
  nose: ['..pp..', '.fkwfp', '.ffllP']
};

function compile(rows) {
  const w = Math.max(...rows.map(r => r.length)) + 2, h = rows.length + 2;
  const at = (x, y) => { const r = rows[y - 1]; const c = r && r[x - 1]; return c && c !== '.' ? c : null; };
  const dots = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let c = at(x, y);
    if (!c && (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1))) c = 'K';
    if (c) dots.push([x, y, c]);
  }
  return { w, h, dots };
}
const SPR = {};
for (const n in ART) SPR[n] = compile(ART[n]);

/* ---------- time (same sums as frog.js) ---------- */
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
  const alt = Math.asin(Math.sin(LAT * RAD) * Math.sin(dec) + Math.cos(LAT * RAD) * Math.cos(dec) * Math.cos(ha));
  return alt > -0.833 * RAD;
}
/* 'night' | 'dusk' (within 45 minutes of sunrise or sunset) | 'day' */
function hourOf(ms) {
  if (typeof ms !== 'number' || !(Math.abs(ms) < 8e15)) return 'night';
  const a = sunUp(ms - 27e5), b = sunUp(ms + 27e5);
  return a !== b ? 'dusk' : sunUp(ms) ? 'day' : 'night';
}

const isWheel = c => c && Math.abs(c[0] - 32) < 10 && Math.abs(c[1] - 34) < 10 && Math.abs(c[2] - 44) < 10;


function create(opts) {
  let seed = ((opts && opts.seed) | 0) ^ 0x7a27;
  const rnd = () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const between = (a, b) => a + rnd() * (b - a);

  let x = 119, face = 1, doing = 'sniff', left = 2, t = 0, target = 119, speed = 45, then = 'pause';
  let col = 2, side = 1, clip = null, dashTo = 0;          // the column he hides behind, and the part of the picture he can be seen in
  let coming = null, forced = null, act = null, actT = 0, path = null, wait = between(90, 220), pizzaAt = -1, dashAt = -1, visitT = 0;
  let wheels = null, stillFor = 9, rumble = false, near = false, clock = 0;
  const lastWheel = new Float64Array(240).fill(-99);
  let hour = 'night', wet = false, snow = false, cold = false, hot = false;
  let ctx = null, tone, box = null, count = 0, mine = true, started = false, steel = null;

  /* ----- drawing ----- */
  function dot(px, py, c) {
    px = Math.round(px); py = Math.round(py);
    if (px < 0 || px > 239 || py < TOP || py > BOTTOM) return;
    if (clip && (px < clip[0] || px > clip[1])) return;
    if (tone) c = tone(c[0], c[1], c[2], px, py) || c;
    ctx.fillStyle = 'rgb(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ')';
    ctx.fillRect(px, py, 1, 1);
    if (!mine) return;                                      // drips and steel are not him
    count++;
    if (!box) box = [px, py, px, py];
    else { if (px < box[0]) box[0] = px; if (py < box[1]) box[1] = py; if (px > box[2]) box[2] = px; if (py > box[3]) box[3] = py; }
  }
  /* sprite with its middle at cx and its bottom outline on `base` */
  function paint(name, cx, flip, base) {
    const s = SPR[name], x0 = Math.round(cx - s.w / 2), y0 = (base || BASE) - s.h + 1;
    for (const [dx, dy, c] of s.dots) dot(flip ? x0 + s.w - 1 - dx : x0 + dx, y0 + dy, PAL[c]);
  }

  /* ----- the train: four-dot wheels on row 220. Rain and snow only ever hide a wheel for a moment; they never make one
     somewhere new. So "moving" means a wheel dot where there has been none for over a second. ----- */
  function feel(at, dt) {
    let fresh = false, close = false, any = false;
    clock += dt;
    const first = wheels === null;
    if (typeof at === 'function') for (let px = 0, run = 0; px <= 240; px++) {
      if (px < 240 && isWheel(at(px, 220))) { run++; continue; }
      if (run >= 3 && run <= 6) for (let q = px - run; q < px; q++) {   // a wheel is four dots; people's legs are one
        any = true; if (Math.abs(q - x) < 30) close = true;
        if (clock - lastWheel[q] > 1.2) fresh = true;
        lastWheel[q] = clock;
      }
      run = 0;
    }
    stillFor = !first && fresh ? 0 : stillFor + dt;         // the first look has nothing to compare
    wheels = '';
    rumble = any && stillFor < 0.35;
    near = rumble && close;
  }

  /* ----- the steel he hides behind: each column carried up over the face of the girder, on every frame, whatever he is
     doing, in the girder's own colour of the moment. Drawn after him, so he is always behind the posts. ----- */
  function posts(at, now) {
    let c = [76, 70, 80];
    if (typeof at === 'function') {                         // the middle colour of five dots of plain girder: a raindrop or a rivet cannot swing it
      const s = [31, 73, 115, 157, 199].map(px => at(px, 227)).filter(v => v && v.length > 2);
      if (s.length) c = [0, 1, 2].map(k => s.map(v => v[k]).sort((a, b) => a - b)[s.length >> 1]);
    }
    steel = !steel || now ? c : steel.map((v, k) => v + (c[k] - v) * 0.08);   // eased, so a passing headlamp does not make them blink
    const body = steel.map(v => v * 0.8), lit = steel.map(v => Math.min(255, v * 1.22 + 6)), dark = steel.map(v => v * 0.62);
    const keep = clip; clip = null; mine = false;
    for (const cx of COLS) for (let py = 224; py <= 228; py++) {
      dot(cx, py, lit); dot(cx + CW - 1, py, dark);
      for (let px = cx + 1; px < cx + CW - 1; px++) dot(px, py, px === cx + 2 && (py === 225 || py === 227) ? lit : body);
    }
    clip = keep; mine = true;
  }

  /* ----- choosing what to do ----- */
  const colMid = i => COLS[i] + 2, LAST = COLS.length - 1;
  const nearestCol = () => [1, 2, 3, 4].reduce((best, i) => Math.abs(colMid(i) - x) < Math.abs(colMid(best) - x) ? i : best, 1);   // never the end columns: the frog has that corner
  const inward = i => i <= 1 ? 1 : i >= LAST - 1 ? -1 : rnd() < 0.5 ? 1 : -1;
  const hidX = (i, s) => colMid(i) - s * HID;               // out of sight behind column i, about to look out on side s
  const peekX = (i, s) => colMid(i) + s * (hour === 'day' ? 3 : -3);   // by day he never comes out, so he leans out further
  const sideClip = (i, s) => s > 0 ? [COLS[i] + CW, 239] : [0, COLS[i] - 1];
  const TUCKING = { hidden: 1, peeking: 1, dashed: 1 };     // runs that end behind a column: the hiding holds all the way
  function go(to, v, next, anywhere) { target = anywhere ? to : Math.max(34, Math.min(206, to)); speed = v; then = next; face = target >= x ? 1 : -1; doing = 'run'; left = 20; }
  /* out of sight behind column i, ready for side s. Only ever called when nobody can see him. */
  function tuck(i, s, secs) { col = i; side = s; face = s; x = hidX(i, s); clip = sideClip(i, s); doing = 'hide'; left = secs; }
  const hideFor = () => hour === 'day' ? between(2, 5) : between(0.6, hour === 'dusk' ? 3 : 1.4);
  const peekFor = () => hour === 'day' ? between(3, 8) : between(1.5, hour === 'dusk' ? 5 : 3);
  /* runs to the nearest column and slips behind it. If he is standing across it he steps clear first: nothing of him ever vanishes in the open. */
  function toColumn() {
    if (clip) { go(hidX(col, side), 75, 'hidden', true); face = side; return; }   // still half behind his post: straight back in, backwards
    const i = nearestCol(); let s = x >= colMid(i) ? 1 : -1;
    if (i <= 1 && s < 0 && x < 30) s = 1; if (i >= LAST - 1 && s > 0 && x > 210) s = -1;
    const clear = s > 0 ? x - 13 >= COLS[i] + CW : x + 13 <= COLS[i] - 1;
    if (!clear) { const keep = clip; go(colMid(i) + s * 19, 60, 'tuck'); clip = keep; return; }
    col = i; side = s; clip = sideClip(i, s); go(hidX(i, s), 75, 'hidden', true);
  }
  function lookOut() {                                      // from out of sight: nose first, slowly
    if (rnd() < 0.5) side = inward(col);
    tuck(col, side, 0); go(peekX(col, side), 16, 'peeking', true);
  }
  function duckIn() { go(hidX(col, side), 30, 'hidden', true); face = side; }   // backs in, still looking out
  function comeOut(dist, v, next) { go(colMid(col) + side * dist, v, next || 'pause'); }   // the hiding lasts until he is clear of the post
  function rest() {                                         // he has just stopped somewhere
    const r = rnd();
    if (hot) { doing = 'flat'; left = between(6, 14); }
    else if (snow) { doing = 'hunch'; left = between(3, 7); }
    else if (r < 0.4) { doing = 'sniff'; left = between(1.6, 3.5); }
    else if (r < 0.65) { doing = 'groom'; left = between(2, 4); }
    else { doing = 'pause'; left = between(0.5, 1.6); }
  }
  function next() {
    const shy = hour === 'day' && forced !== 'stare';
    if (doing === 'hide') {
      if (shy && rnd() < 0.12) { tuck(col, inward(col), between(2, 4)); return; }   // stays in a little longer
      lookOut(); return;
    }
    if (doing === 'peek') {
      if (shy || (hour === 'dusk' && rnd() < 0.3)) { duckIn(); return; }
      comeOut(between(14, wet || cold ? 18 : 34), 40, 'pause'); return;
    }
    if (shy) { toColumn(); return; }                        // caught out by the daylight
    const r = rnd();
    if (cold) { toColumn(); return; }
    if (hour === 'dusk' && r < 0.45) { toColumn(); return; }
    if (wet) {                                              // from nook to nook, then a shake
      if (r < 0.3) { toColumn(); return; }
      const i = nearestCol(), s = x >= colMid(i) ? 1 : -1;
      go(colMid(i) + (rnd() < 0.5 ? -s : s) * between(9, 15), 48, 'shake'); return;
    }
    if (hot) { if (r < 0.75) { doing = 'flat'; left = between(6, 12); } else go(x + between(-30, 30), 20, 'flat'); return; }
    if (r < 0.14) { toColumn(); return; }
    const d = between(18, 60) * (x < 70 ? 1 : x > 170 ? -1 : rnd() < 0.5 ? -1 : 1);
    go(x + d, between(34, 52), 'rest');
  }
  function arrive() {
    if (then === 'tuck') { toColumn(); return; }
    if (then === 'hidden') { face = side; doing = 'hide'; left = hideFor(); return; }
    if (then === 'peeking') { doing = 'peek'; left = peekFor(); return; }
    if (then === 'dashed') { tuck(dashTo, -side, between(2, 5)); return; }   // he ran in behind the next post: he is on its far side now
    clip = null;
    if (then === 'shake') { doing = 'shake'; left = 1.1; }
    else if (then === 'flat') { doing = 'flat'; left = between(6, 12); }
    else if (then === 'rest') rest();
    else { doing = 'pause'; left = between(0.4, 1); }
  }

  /* carried things set off from behind the column he is at and end behind one three along */
  function startAct(name) {
    act = name; actT = 0;
    if (name === 'stare') { clip = null; path = { d: face, from: 0, to: 0 }; return; }
    const d = col <= 2 ? 1 : -1, to = d > 0 ? 4 : 1;
    path = { d, from: COLS[col], to: COLS[to], end: to };
  }
  function endAct() {
    if (act !== 'stare') tuck(path.end, -path.d, 1.5);
    else { clip = null; doing = 'pause'; left = 1; }
    act = null;
  }

  function newVisit() {
    visitT = 0; act = null; clip = null; wheels = null; lastWheel.fill(-99); stillFor = 9; steel = null;
    dashAt = rnd() < 0.55 ? between(1.5, 5) : between(9, 18);
    pizzaAt = hour !== 'day' && rnd() < 1 / 50 ? between(1, 2) : -1;
    const gap = 1 + Math.floor(rnd() * 3);                  // one of the three middle gaps
    if (hour === 'day') { tuck(gap, rnd() < 0.5 ? 1 : -1, 0); x = peekX(col, side); doing = 'peek'; left = between(1.5, 3); }
    else {
      x = colMid(gap) + 21; face = rnd() < 0.5 ? 1 : -1; col = gap;
      if (hot) { doing = 'flat'; left = between(5, 9); }
      else if (cold) { doing = 'pause'; left = 0; toColumn(); }
      else { doing = snow ? 'hunch' : 'sniff'; left = between(1.5, 2.5); }
    }
  }

  function update(dt) {
    t += dt; visitT += dt; left -= dt;
    if (act) {
      if (!near) actT += dt;                                // the train stops even a pizza
      if (actT >= DUR[act]) endAct();
      return;
    }
    let name = forced;
    if (!name && hour !== 'day' && !wet) {
      wait -= dt;
      if (pizzaAt >= 0 && visitT >= pizzaAt) name = 'pizza';
      else if (wait <= 0) name = coming || (coming = ['fry', 'stare', 'cup'][Math.floor(rnd() * 3)]);
    }
    if (name && !rumble && doing !== 'run') {
      const hidden = doing === 'hide', tucked = hidden || doing === 'peek';
      // he never jumps: what he carries sets off from behind a column, and he only stands up to stare once he is out in the open
      if (name === 'stare' ? !tucked : hidden) {
        if (name === forced) forced = null; else if (name === 'pizza') pizzaAt = -1; else { coming = null; wait = between(150, 330); }
        startAct(name); return;
      }
      if (name === 'stare') { if (left > 0.3) left = 0.3; }
      else if (doing === 'peek') { duckIn(); return; }
      else { toColumn(); return; }
    }
    if (near) {                                             // wheels overhead
      if (doing === 'freeze') left = 0.5;
      else if (doing === 'run') { if (!TUCKING[then] && then !== 'tuck') toColumn(); }
      else if (doing !== 'hide' && doing !== 'peek') {
        if (Math.abs(colMid(nearestCol()) - x) < 24 && rnd() < 0.6) toColumn();
        else { doing = 'freeze'; left = 0.5; }
      }
    }
    if (dashAt >= 0 && visitT >= dashAt && hour === 'day' && !near && doing === 'hide' && !forced) {
      dashAt = visitT + between(14, 30);                    // parked on this screen by day, he moves house now and then
      const to = col <= 1 ? 2 : col >= LAST - 1 ? LAST - 2 : col + (rnd() < 0.5 ? -1 : 1), s = to > col ? 1 : -1;
      tuck(col, s, 0); clip = s > 0 ? [COLS[col] + CW, COLS[to] - 1] : [COLS[to] + CW, COLS[col] - 1];
      dashTo = to; go(colMid(to) + s * HID, 85, 'dashed', true);
      return;
    }
    if (doing === 'run') {
      const step = speed * dt;
      if (Math.abs(target - x) <= step) { x = target; arrive(); }
      else x += face0() * step;
      // once he is clear of the column he came out from, the hiding stops
      if (doing === 'run' && clip && !TUCKING[then] && (clip[0] > 0 ? x - 13 > clip[0] : x + 13 < clip[1])) clip = null;
    } else if (left <= 0) {
      if (doing === 'freeze' && near) left = 0.3;
      else if (doing === 'shake') rest();
      else if ((doing === 'peek' || doing === 'hide') && near) left = 0.5;
      else next();
    } else if (hour === 'day' && forced !== 'stare' && doing !== 'hide' && doing !== 'peek' && doing !== 'freeze') toColumn();   // the sun is up (or the clock was moved): under cover, at a run
  }
  const face0 = () => target >= x ? 1 : -1;                 // the way he is travelling (he backs in when he ducks, so not always the way he faces)

  /* ----- pictures ----- */
  function breath(mx, my) {
    const p = t % 2.2;
    if (p > 1) return;
    const bx = mx + face * (2 + p * 3), by = my - p * 3;
    dot(bx, by, PAL.s); dot(bx + face, by, PAL.s);
    if (p > 0.35) { dot(bx, by - 1, PAL.s); dot(bx + face, by - 1, PAL.s); dot(bx + 2 * face, by - 1, PAL.s); }
  }
  function whiskers(nx, ny) {                              // two thin hairs past the nose
    dot(nx, ny - 2, PAL.h); dot(nx + face, ny - 3, PAL.h); dot(nx, ny + 1, PAL.h); dot(nx + face, ny + 1, PAL.h);
  }
  function drawRat() {
    const flip = face < 0;
    if (doing === 'hide') return;
    if (doing === 'run') {
      if (then === 'peeking') paint('stand', x, flip);      // creeping out: no scurry
      else paint(Math.floor(t * speed / 6) % 2 ? 'runB' : 'runA', x, flip);
    } else if (doing === 'peek') {
      const sniffing = t % 1.1 < 0.25 ? 1 : 0, shy = rumble;
      paint(shy ? 'freeze' : 'stand', x + face * sniffing, flip);
      if (!shy) whiskers(x + face * (12 + sniffing), 227);
    } else if (doing === 'sniff') {
      paint('sniff', x, flip, 232);
      if (t % 0.5 < 0.22) dot(x + face * 8, 226, PAL.p);     // the nose twitches
    } else if (doing === 'groom') paint(t % 0.44 < 0.22 ? 'groomA' : 'groomB', x, flip);
    else if (doing === 'shake') {
      paint('hunch', x + (Math.floor(t * 16) % 2 ? 1 : -1), flip);
      for (let i = 0; i < 6; i++) { const f = (t * 2.3 + i / 6) % 1, s = i % 2 ? 1 : -1; dot(x + s * (5 + f * 9), 226 - Math.sin(f * 3) * 3 + f * 5 + (i % 3), PAL.d); }
    } else if (doing === 'freeze') paint('freeze', x, flip);
    else if (doing === 'hunch') paint('hunch', x, flip);
    else if (doing === 'flat') paint('flat', x, flip);
    else paint('stand', x, flip);
    if ((snow || cold) && doing !== 'run') { mine = false; breath(x + face * 10, 226); mine = true; }   // his breath is not him
  }
  function drawAct() {
    const d = path.d, flip = d < 0, k = actT / DUR[act];
    if (act === 'stare') {
      clip = null;
      const u = actT;
      if (u < 0.5 || u > 6) paint('sniff', x, face < 0, 232);
      else {
        const tilt = u > 3.4 && u < 4.4 ? 1 : 0;
        paint('front', x + 1 + tilt, false, 232);
        const y0 = 232 - SPR.front.h + 1, x0 = Math.round(x + 1 + tilt - SPR.front.w / 2);
        for (const o of [[0, 6], [1, 7], [12, 6], [11, 7]]) dot(x0 + o[0], y0 + o[1], PAL.h);
        if ((u > 2.4 && u < 2.6) || (u > 4.9 && u < 5.1)) for (const ex of [4, 5, 7, 8]) { dot(x0 + ex, y0 + 4, PAL.f); dot(x0 + ex, y0 + 5, PAL.k); }
      }
      return;
    }
    const lo = Math.min(path.from, path.to) + CW, hi = Math.max(path.from, path.to) - 1;
    clip = [lo, hi];
    const start = d > 0 ? lo - 16 : hi + 16, end = d > 0 ? hi + 20 : lo - 20, span = end - start;
    if (act === 'fry') {
      const halt = k < 0.4 ? k / 0.4 * 0.5 : k < 0.6 ? 0.5 : 0.5 + (k - 0.6) / 0.4 * 0.5;
      const moving = k < 0.4 || k >= 0.6;
      x = start + span * halt; face = d;
      paint(moving ? (Math.floor(actT * 7) % 2 ? 'runB' : 'runA') : 'stand', x, flip);
      paint('fry', x + d * 11, flip, 229);
    } else if (act === 'cup') {
      const stop = k > 0.4 && k < 0.62, p = k < 0.4 ? k / 0.4 * 0.5 : stop ? 0.5 : 0.5 + (k - 0.62) / 0.38 * 0.5;
      x = start + span * p; face = d;
      const bob = !stop && Math.floor(actT * 6) % 2 ? 1 : 0, lift = stop && k > 0.46 && k < 0.57 ? 2 : 0;
      paint('cupTail', x - d * 7, flip);
      for (const o of [-2, 3]) { const fx = x + o + (bob ? 1 : 0); dot(fx, 229, PAL.p); dot(fx + 1, 229, PAL.p); }
      if (lift) paint('nose', x + d * 3, flip, 230);
      paint('cup', x, flip, BASE - 1 - bob - lift);
    } else {                                                // pizza: backwards, in heaves
      const heave = Math.floor(actT / 0.8), f = Math.min(1, (actT % 0.8) / 0.45);
      const p = Math.min(1, (heave + f) / (DUR.pizza / 0.8 - 1));
      x = start + span * p; face = -d;
      paint('pizza', x - d * 13, d < 0, 231);
      paint(f < 1 ? (Math.floor(actT * 9) % 2 ? 'runB' : 'stand') : 'stand', x + d * 3 - (f >= 1 ? d : 0), d > 0);
    }
  }
  function drips() {                                        // off the lower edge of the girder
    for (let i = 0; i < 9; i++) {
      const dx = 24 + i * 25 + (i * 7) % 11, p = (t * (0.55 + (i % 3) * 0.13) + i * 0.37) % 1;
      if (COLS.some(c => dx >= c && dx < c + CW)) continue;
      const y = p < 0.55 ? 229 : 229 + (p - 0.55) / 0.45 * 5;
      dot(dx, y, PAL.d); if (p >= 0.55) dot(dx, y - 1, PAL.d);
    }
  }

  function readEnv(env) {
    const wx = env.wx, temp = typeof env.temp === 'number' && isFinite(env.temp) ? env.temp : null;
    hour = hourOf(env.ms);
    wet = wx === 2 || wx === 4; snow = wx === 3;
    cold = temp !== null && temp <= 20; hot = temp !== null && temp >= 88;
  }
  function frame(context, dt, env) {
    if (!context) return;
    env = env && typeof env === 'object' ? env : {};
    if (env.mode !== undefined && !HOMES.includes(env.mode)) return;
    ctx = context; tone = typeof env.tone === 'function' ? env.tone : null;
    dt = typeof dt === 'number' && dt > 0 && isFinite(dt) ? Math.min(dt, 1) : 0;
    readEnv(env);
    const fresh = env.fresh || !started;
    if (fresh) { started = true; newVisit(); }
    feel(env.at, dt);
    for (let rem = dt; rem > 1e-6; rem -= 0.05) update(Math.min(rem, 0.05));
    box = null; count = 0;
    const keep = clip;
    if (wet) { clip = null; mine = false; drips(); mine = true; clip = keep; }
    if (act) { drawAct(); clip = null; } else drawRat();
    posts(env.at, fresh);
  }

  return {
    frame(context, dt, env) {
      try { frame(context, dt, env); } catch (err) { /* a creature must never take the screen down with it */ }
    },
    inner: frame,                                           // the same without the safety net, for the tests
    state() {
      return { x: Math.round(x), face, doing: act ? 'act' : doing, then: doing === 'run' ? then : null, act, hour, wet, snow, cold, hot, rumble, near,
        visible: !!box, box: box && box.slice(), dots: count, col, side };
    },
    force(name) {
      if (!ACTS.includes(name)) return false;
      forced = name; return true;                           // he gets into place first, so nothing jumps
    }
  };
}

const Rat = { HOMES, ACTS, DUR, COLS, create, hourOf, chicagoHour, sunUp, art: ART };
if (typeof module !== 'undefined' && module.exports) module.exports = Rat; else root.Rat = Rat;
})(typeof window !== 'undefined' ? window : globalThis);
