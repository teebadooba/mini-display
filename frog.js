/* Tomato frog. Lives in a bottom corner of the display. No dependencies.
   Browser: window.Frog. Node (tests): require('./frog.js'). */
(function (root) {
'use strict';
const LAT = 41.89, LON = -87.61, RAD = Math.PI / 180;
const ACTS = ['fly', 'puff', 'hop', 'bubble', 'yawn', 'crown'];

/* Corner reading (measurements in NOTES.md). A dot is "detail" when it differs from its left
   neighbour by more than EDGE (sum of |dr|+|dg|+|db|). A corner with more than BUSY such dots has words. */
const CW = 26, CH = 18, EDGE = 90, BUSY = 30, CHECK = 3;

/* ---------- colours, one letter each ---------- */
const PAL = {
  K: [44, 14, 22],                                               // outline
  R: [232, 70, 38], r: [180, 42, 34], o: [252, 122, 58],         // tomato back, shade, shine
  y: [252, 200, 112], Y: [228, 158, 82],                         // belly
  s: [112, 28, 32], m: [96, 18, 30], t: [250, 128, 150],         // stripe, mouth, tongue
  k: [26, 14, 28], w: [255, 255, 255], e: [255, 232, 196],       // eye, glint, eye white
  g: [72, 168, 62], G: [36, 112, 52], v: [164, 218, 92],         // leaf
  d: [240, 246, 255], D: [170, 192, 226],                        // snow
  c: [255, 214, 56], C: [204, 138, 24],                          // crown
  f: [40, 40, 56], F: [208, 226, 255],                           // fly
  b: [150, 214, 255], z: [150, 192, 255]
};

/* ---------- sprites ('.' is empty; the dark outline is added by code) ---------- */
const SIT = [
  '....ooR......ooR....',
  '...okkkR....okkkR...',
  '..okwwkkRooRkwwkkR..',
  '..RkwkkkRooRkwkkkR..',
  '.ssRkkkRRRRRRkkkRss.',
  'ssRRRRRRrRRrRRRRRRss',
  'RRRRRmRRRRRRRRmRRRRR',
  'RRRRRRmmmmmmmmRRRRRR',
  'RRRRyyyyyyyyyyyyRRRR',
  'RRrrsRRsyyyysRRsrrRR',
  'RrRRsRRsyyyysRRsRRrR',
  'rRRRsRRsyyyysRRsRRRr',
  '.rrososoYYYYososorr.'];
const BASK = [
  '......ooR......ooR......',
  '.....oRRRR....oRRRR.....',
  '....RsssssRooRsssssR....',
  '..ooRRkwkRRRRRRkwkRRRR..',
  '.oRsssRRRRRRRRRRRRsssRR.',
  'oRssRRmRRRRRRRRRRmRRssRR',
  'RRRRRRRmmmmmmmmmmRRRRRRR',
  'RRrrrryyyyyyyyyyyyrrrrRR',
  'rrRRRRryyyyyyyyyyrRRRRrr',
  '.rroRoRoYYYYYYYYoRoRorr.'];
/* bask, stretching one back leg out to the left */
const KICK = BASK.map((row, i) => (['', '', '', '', '', '', '....', '..RR', 'oRRr', 'o.o.'][i] || '....').replace(/ /g, '.') + row);
const PUFF_MID = [
  '.....ooR......ooR.....',
  '....okkkR....okkkR....',
  '...okwwkkRooRkwwkkR...',
  '..ooRwkkkRooRwkkkRRR..',
  '.ooRRkkkRRRRRRkkkRRRR.',
  'ssRRRRRRRRRRRRRRRRRRss',
  'RRRRRRRmRRRRRRmRRRRRRR',
  'RRRRRRRRmmmmmmRRRRRRRR',
  'RRRRRyyyyyyyyyyyyRRRRR',
  'RRRyyyyyyyyyyyyyyyyRRR',
  'RRyyyyyyyyyyyyyyyyyyRR',
  'rRRyyyyyyyyyyyyyyyyRRr',
  'rRRRyyyyyyyyyyyyyyRRRr',
  '.rRRRRYyyyyyyyyYRRRRr.',
  '..rroRoRYYYYYYRoRorr..'];
const PUFF = [
  '........ooR......ooR........',
  '.......okkkR....okkkR.......',
  '......okwwkkRooRkwwkkR......',
  '....oooRwkkkRooRwkkkRRRR....',
  '...ooRRRkkkRRRRRRkkkRRRRR...',
  '..ssRRRRRRRRRRRRRRRRRRRRss..',
  '.ssRRRRRRRRmRRRRmRRRRRRRRss.',
  '.oRRRRRRRRRRmmmmRRRRRRRRRRR.',
  'ooRRRRRRyyyyyyyyyyyyRRRRRRRR',
  'oRRRRRyyyyyyyyyyyyyyyyRRRRRR',
  'RRRRyyyyyyyyyyyyyyyyyyyyRRRR',
  'RRRyyyyyyyyyyyyyyyyyyyyyyRRR',
  'RRRyyyyyyyyyyyyyyyyyyyyyyRRr',
  'rRRyyyyyyyyyyyyyyyyyyyyyyRRr',
  'rRRRyyyyyyyyyyyyyyyyyyyyRRRr',
  '.rRRRyyyyyyyyyyyyyyyyyyRRRr.',
  '..rRRRRYyyyyyyyyyyyyYRRRRr..',
  '...rrRRRRYYYYYYYYYYRRRRrr...',
  '....rroRoRRRRRRRRRRoRorr....'];
const HOP = [                               // side view, facing right
  '..............ooR.......',
  '..........oooRkkkR......',
  '........ooRRRkwwkkR.....',
  '.......oRRRRRkwkkkRR....',
  '......oRRRRRRRkkkRRRR...',
  '.....oRRRRRssssssRRRRR..',
  '....oRRRRssRRRRRmmmmmR..',
  '...oRrrrRRRRRmmmyyyyy...',
  '...RrRRRrRyyyyyyyyy.....',
  '..rRRRRrryyyyy..RR......',
  '..rrRrr..........RR.....',
  '.RRr..............oRoR..',
  'RRr.................o...',
  'RR......................',
  'oRoRo...................'];
const CROUCH = SIT.slice(0, 8).concat([
  'RRrrsRRsyyyysRRsrrRR',
  '.rrososoYYYYososorr.']);
const PEEK = [                              // only the eyes and the top of his head
  '....ooR......ooR....',
  '...okkkR....okkkR...',
  '..okwwkkRooRkwwkkR..',
  '..RkwkkkRooRkwkkkR..',
  '.RRRkkkRRRRRRkkkRRR.'];

/* face patches: [x, y, rows]; '.' leaves the dot underneath */
const EYES = {                              // one eye, 5 x 4, stamped on both
  closed: ['.RRR.', 'RRRRR', 'sRRRs', '.sss.'],
  blink:  ['.RRR.', 'RRRRR', 'sssss', '.RRR.'],
  half:   ['.RRR.', 'RRRRR', 'sssss', '.kwk.'],
  happy:  ['.RRR.', 'RsssR', 'sRRRs', 'RRRRR'],
  left:   ['.kke.', 'wwkee', 'wkkee', '.kke.'],
  right:  ['.ekk.', 'eekww', 'eekwk', '.ekk.']
};
const MOUTHS = {
  open:  [6, 6, ['mmmmmmmm', 'mttttttm', '.mttttm.']],
  chew:  [6, 6, ['RRRRRRRR', 'RmmmmmmR', 'yyyyyyyy']],
  yawn:  [5, 5, ['..mmmmmm..', '.mmmmmmmm.', 'mmmmmmmmmm', 'mmmttttmmm', '.mttttttm.', '..mmmmmm..']],
  throat:[6, 7, ['ymmmmmmy', 'yyyyyyyy', '.yyyyyy.']]
};
/* throat out on the in-breath: the yellow bag swells past the front legs */
const THROAT = [4, 8, ['yyyyyyyyyyyy', '.syyyyyyyys.']];

const LEAF = [
  '............GG............',
  '........GGGGvgGGGG........',
  '.....GGGgggvvgggggGGG.....',
  '...GGgggvgggvggggvgggGG...',
  '..GgggggggvgvggvvgggggvG..',
  '.GggvvggggggvvvgggggvvggG.',
  'GggggggvvvvvvvvvvvvggggggG',
  'GGgGGGgggGGGvvGGGgggGGGgGG',
  'G...GG...GG.GG.GG...GG...G'];
const MOUND = [
  '.........dddddddd.........',
  '.....dddddddddddddddd.....',
  '...ddddddddddddddddDDdd...',
  '.ddddDDddddddddddddddddd..',
  'dddddddddddddDDDddddddDDd.',
  'DDDddddDDDddddddddDDddddDD'];
const CAPS = [
  ['..dddd..'],
  ['...dd...', '.dddddd.'],
  ['...dddd...', '.dddddddd.', 'ddDddddDdd']];
const CROWN = ['c..c..c', 'cc.c.cc', 'cccwccc', 'CCCCCCC'];
const FLY = [['FF.FF', 'FFfFF', '.fff.', '..f..'], ['.....', '..f..', 'FfffF', 'F.f.F']];
const ZED = ['zzzzz', '...z.', '..z..', '.z...', 'zzzzz'];
const ZSHADE = ZED.map(r => r.replace(/z/g, 'K'));
const BUBBLES = [
  ['.bb.', 'bw.b', 'b..b', '.bb.'],
  ['.bbb.', 'bw..b', 'b...b', 'b...b', '.bbb.'],
  ['..bbb..', '.b...b.', 'bww...b', 'bw....b', 'b.....b', '.b...b.', '..bbb..']];
const DREAM = [
  '...wwwwwwww....',
  '.wwwwFFwFFwww..',
  'wwwwwFFfFFwwww.',
  'wwwwwwfffwwwwww',
  'wwwwwwwfwwwwww.',
  '.wwwwwwwwwwwww.',
  '..wwwwwwwwww...'];

/* ---------- sprite building ---------- */
function stamp(rows, x, y, patch) {
  const out = rows.slice();
  patch.forEach((p, j) => {
    if (out[y + j] == null) return;
    const a = out[y + j].split('');
    for (let i = 0; i < p.length; i++) if (p[i] !== '.') a[x + i] = p[i];
    out[y + j] = a.join('');
  });
  return out;
}
/* rows -> {w, h, runs:[x, y, len, letter,...]}, with the one-dot outline when asked */
function compile(rows, outline) {
  const pad = outline ? 1 : 0, w = Math.max(...rows.map(r => r.length)) + 2 * pad, h = rows.length + 2 * pad;
  const at = (x, y) => { const r = rows[y - pad]; const c = r && r[x - pad]; return c && c !== '.' ? c : null; };
  const runs = [];
  for (let y = 0; y < h; y++) {
    let start = 0, cur = null;
    for (let x = 0; x <= w; x++) {
      let c = x < w ? at(x, y) : null;
      if (!c && x < w && outline && (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1))) c = 'K';
      if (c !== cur) { if (cur) runs.push(start, y, x - start, cur); cur = c; start = x; }
    }
  }
  return { w, h, runs };
}
const BASES = { sit: SIT, bask: BASK, kick: KICK, mid: PUFF_MID, puff: PUFF, hop: HOP, crouch: CROUCH, peek: PEEK };
const EYE_AT = { sit: [3, 12, 1], crouch: [3, 12, 1], peek: [3, 12, 1], mid: [4, 13, 1], puff: [7, 16, 1] };
const cache = {};
function sprite(base, eyes, mouth, throat) {
  const key = base + '|' + (eyes || '') + '|' + (mouth || '') + '|' + (throat ? 1 : 0);
  if (cache[key]) return cache[key];
  let rows = BASES[base];
  if (throat && (base === 'sit')) rows = stamp(rows, THROAT[0], THROAT[1], THROAT[2]);
  const at = EYE_AT[base];
  if (eyes && at) {
    const patch = EYES[eyes].slice(0, base === 'peek' ? 4 : 4);
    rows = stamp(stamp(rows, at[0], at[2], patch), at[1], at[2], patch);
  } else if (eyes && (base === 'bask' || base === 'kick')) {
    const dx = base === 'kick' ? 4 : 0, line = eyes === 'closed' || eyes === 'blink' ? 'sssss' : null;
    if (line) rows = stamp(stamp(rows, 5 + dx, 3, [line]), 14 + dx, 3, [line]);
  }
  if (mouth && (base === 'sit' || base === 'crouch')) {
    const m = MOUTHS[mouth];
    rows = stamp(rows, m[0], m[1], m[2]);
  }
  return (cache[key] = compile(rows, true));
}
const props = {};
const prop = (name, rows, outline) => props[name] || (props[name] = compile(rows, outline));

/* ---------- time and mood (pure) ---------- */
function nthSunday(year, month, n) {                       // day of month of the n-th Sunday
  return 1 + (7 - new Date(Date.UTC(year, month, 1)).getUTCDay()) % 7 + 7 * (n - 1);
}
function chicagoHour(ms) {                                 // 0 <= hour < 24
  const y = new Date(ms).getUTCFullYear();
  const start = Date.UTC(y, 2, nthSunday(y, 2, 2), 8), end = Date.UTC(y, 10, nthSunday(y, 10, 1), 7);
  const t = ms - (ms >= start && ms < end ? 5 : 6) * 36e5;
  return ((t % 864e5) + 864e5) % 864e5 / 36e5;
}
function sunUp(ms) {                                       // sun's centre above -0.833 degrees
  const d = ms / 864e5 + 2440587.5 - 2451545;
  const g = (357.529 + 0.98560028 * d) * RAD;
  const L = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * RAD;
  const e = (23.439 - 3.6e-7 * d) * RAD;
  const dec = Math.asin(Math.sin(e) * Math.sin(L)), ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const ha = (280.46061837 + 360.98564736629 * d + LON) * RAD - ra;
  const alt = Math.asin(Math.sin(LAT * RAD) * Math.sin(dec) + Math.cos(LAT * RAD) * Math.cos(dec) * Math.cos(ha));
  return alt > -0.833 * RAD;
}
function moodOf(env) {
  const ms = env && env.ms, wx = env && env.wx, timed = typeof ms === 'number' && Math.abs(ms) < 8e15;
  if (timed) { const h = chicagoHour(ms); if (h >= 22 || h < 6) return 'asleep'; }
  if (wx === 2 || wx === 4) return 'rain';
  if (wx === 3) return 'snow';
  if (wx === 0 && timed && sunUp(ms)) return 'bask';
  return 'sit';
}

/* ---------- the frog ---------- */
const DUR = { fly: 9, puff: 7, hop: 3.6, bubble: 7, yawn: 4.5, crown: 20 };
const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
const smooth = v => { v = clamp01(v); return v * v * (3 - 2 * v); };

function create(opts) {
  let seed = ((opts && opts.seed) | 0) ^ 0x5f0c;
  const rnd = () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const hash = n => { let t = Math.imul((n | 0) + 1013, 0x45d9f3b); t ^= t >>> 15; return (Math.imul(t, 0x27d4eb2d) >>> 0) / 4294967296; };

  let clock = 0, side = 'right', mood = null, shown = null, moodT = 9, leaving = null;
  let act = null, actT = 0, wait = 180 + rnd() * 300, since = 0, bag = [];
  let duckK = 0, otherBusy = false, checkIn = 0, first = true, other = 0, mineBusy = 0, mineCalm = 0, peek = false, size = '', inBand = false;
  let blinkAt = 2 + rnd() * 3, lookAt = 5 + rnd() * 5, lookDir = 'left';
  let last = { x: 0, y: 0, w: 0, h: 0 }, hidden = false, pose = 'sit';
  let ctx, W, H, tone;

  const otherSide = () => side === 'left' ? 'right' : 'left';
  const home = s => s === 'left' ? 13 : W - 13;

  /* drawing */
  function paint(sp, x, y, flip) {
    x = Math.round(x); y = Math.round(y);
    const r = sp.runs;
    for (let i = 0; i < r.length; i += 4) {
      const px = flip ? x + sp.w - r[i] - r[i + 2] : x + r[i], py = y + r[i + 1], n = r[i + 2], c = PAL[r[i + 3]];
      if (py < 0 || py >= H) continue;
      if (!tone) { ctx.fillStyle = css[r[i + 3]]; ctx.fillRect(px, py, n, 1); }
      else for (let k = 0; k < n; k++) dot(px + k, py, c);
    }
  }
  function dot(x, y, c, n) {
    x = Math.round(x); y = Math.round(y);
    if (y >= H) return;                                   // never below the floor the page gave us
    if (tone) c = tone(c[0], c[1], c[2], x, y) || c;
    ctx.fillStyle = 'rgb(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ')';
    ctx.fillRect(x, y, n || 1, 1);
  }
  /* a sprite standing on the bottom edge, centred on cx, kept on the screen; sink pushes it down */
  function stand(sp, cx, sink, flip) {
    const x = Math.max(0, Math.min(W - sp.w, Math.round(cx - sp.w / 2))), y = Math.round(H - sp.h + (sink || 0));
    paint(sp, x, y, flip);
    last = { x, y: Math.max(0, y), w: sp.w, h: Math.max(0, Math.min(H, y + sp.h) - Math.max(0, y)) };
    return { x, y };
  }

  /* corners */
  function busyness(left) {
    try {
      const w = Math.min(CW, W), h = Math.min(CH, H);
      const d = ctx.getImageData(left ? 0 : W - w, H - h, w, h).data;
      let n = 0;
      for (let y = 0; y < h; y++) for (let x = 1; x < w; x++) {
        const i = (y * w + x) * 4;
        if (Math.abs(d[i] - d[i - 4]) + Math.abs(d[i + 1] - d[i - 3]) + Math.abs(d[i + 2] - d[i - 2]) > EDGE) n++;
      }
      return n;
    } catch (err) { return 0; }
  }
  function look() {
    const a = busyness(side === 'left'), b = busyness(side !== 'left');
    otherBusy = b > BUSY;
    const bad = a > BUSY, free = b <= BUSY && b < a * 0.6;
    other = bad && free ? other + 1 : 0;
    mineBusy = bad && b > BUSY ? mineBusy + 1 : 0;
    mineCalm = bad ? 0 : mineCalm + 1;
    if (first) {                                  // nobody has seen him yet: just start in the right place
      first = false;
      if (bad && free) side = otherSide();
      else if (bad && b > BUSY) { peek = true; duckK = 1; }
      other = 0;
      return;
    }
    if (other >= 2 && act !== 'hop') { other = 0; peek = false; start('hop'); return; }
    if (mineBusy >= 2) peek = true;
    if (!bad && (mineCalm >= 2)) peek = false;
  }

  function start(name) {
    if (act === 'hop') side = otherSide();
    act = name; actT = 0;
  }
  function finish() {
    if (act === 'hop') { side = otherSide(); other = 0; mineBusy = 0; mineCalm = 0; }
    act = null; actT = 0;
  }
  function pick() {
    if (rnd() < 1 / 30) return 'crown';
    if (!bag.length) bag = ['fly', 'puff', 'hop', 'bubble', 'yawn'];
    let i = Math.floor(rnd() * bag.length);
    if (bag[i] === 'hop' && otherBusy) {                  // never hop onto words for fun
      if (bag.length === 1) bag.push('fly', 'puff', 'bubble', 'yawn');
      i = (i + 1) % bag.length;
    }
    return bag.splice(i, 1)[0];
  }

  /* idle face */
  function blinking(slow) {
    const len = slow ? 0.9 : 0.16;
    if (clock >= blinkAt + len) blinkAt = clock + 2.5 + rnd() * 4;
    return clock >= blinkAt;
  }
  function looking() {
    if (clock >= lookAt + 1.6) { lookAt = clock + 6 + rnd() * 9; lookDir = rnd() < 0.5 ? 'left' : 'right'; }
    return clock >= lookAt ? lookDir : null;
  }

  /* ----- moods. k: 1 = fully in the pose, less while it comes or goes ----- */
  function drawMood(name, k, cx) {
    const t = clock;
    if (name === 'asleep') {
      const deep = k >= 1, inhale = t % 5 < 2.2;
      pose = 'asleep';
      let at;
      if (!deep && k < 0.65) at = stand(sprite('sit', 'closed', k > 0.15 ? 'yawn' : null), cx);
      else at = stand(sprite('sit', 'closed', null, inhale), cx, inhale ? 0 : 1);
      if (!deep) return;
      const dir = side === 'left' ? 1 : -1, z = (t % 7) / 4, dreamNo = Math.floor(t / 47), into = t % 47;
      const dreaming = dreamNo > 0 && hash(dreamNo) < 0.4 && into < 8;
      if (z < 1 && !dreaming) {
        const zx = cx + dir * (9 + z * 7 + Math.sin(z * 9)) - 3, zy = at.y - 3 - z * 12;
        paint(prop('zshade', ZSHADE, false), zx + 1, zy + 1); paint(prop('zed', ZED, false), zx, zy);
      }
      if (dreaming) {
        const bx = cx + dir * 17, by = at.y - 14;
        paint(prop('puffa', BUBBLES[0], true), cx + dir * 9 - 3, at.y - 4);
        if (into > 0.6) paint(prop('dream', DREAM, true), Math.max(0, Math.min(W - 17, bx - 8)), by);
      }
      return;
    }
    if (name === 'rain') {
      pose = 'leaf';
      const duck = env_wx === 4 && k >= 1 && (t % 11) < 2.2 ? 3 : 0;
      const up = smooth(k), e = k < 1 ? 'right' : blinking() ? 'blink' : looking();
      const at = stand(sprite('crouch', e), cx, duck);
      const lw = prop('leaf', LEAF, true);
      const dir = side === 'left' ? 1 : -1;
      const lx = Math.max(0, Math.min(W - lw.w, Math.round(cx - lw.w / 2)));
      const ly = Math.round(at.y - 8 + (1 - up) * 17);
      const stem = cx + dir * 10 - 1;
      const leafAndStem = () => {
        for (let y = ly + 7; y < ly + 17; y++) { dot(stem - 1, y, PAL.K); dot(stem, y, PAL.g); dot(stem + 1, y, PAL.K); }
        paint(lw, lx, ly);
      };
      const behind = up < 0.75;                           // it comes up from behind him
      if (behind) { leafAndStem(); stand(sprite('crouch', e), cx, duck); }
      else { leafAndStem(); paint(prop('hand', ['oRoR', 'RRRr'], true), stem - (dir > 0 ? 3 : 2), ly + 13); }
      last = { x: lx, y: Math.max(0, ly), w: lw.w, h: Math.min(H, H + duck) - Math.max(0, ly) };
      if (k < 1) return;
      for (let i = 0; i < 4; i++) {                       // drops land, run down the leaf, drip off the tip
        const p = (t * 0.9 + i * 0.27), n = Math.floor(p), f = p - n;
        const hx = 4 + Math.floor(hash(n * 7 + i) * (lw.w - 8)), dir = hx < lw.w / 2 ? -1 : 1;
        const top = q => ly + 1 + Math.round(Math.abs(q - lw.w / 2 + 0.5) * 0.42);
        if (f < 0.4) { const y = top(hx) - (0.4 - f) * 45; dot(lx + hx, y, PAL.b); dot(lx + hx, y - 1, PAL.b); }
        else if (f < 0.48) { dot(lx + hx - 2, top(hx) - 1, PAL.d); dot(lx + hx + 2, top(hx) - 1, PAL.d); }
        else if (f < 0.82) { const q = hx + (f - 0.48) / 0.34 * ((dir < 0 ? 0 : lw.w - 1) - hx); dot(lx + q, top(q), PAL.b); }
        else dot(lx + (dir < 0 ? 0 : lw.w - 1), ly + 8 + (f - 0.82) / 0.18 * 9, PAL.b);
      }
      return;
    }
    if (name === 'snow') {
      pose = 'burrow';
      const dig = smooth(k), period = 40, p = t % period;
      const shake = k >= 1 && t > period - 1 && (p < 1.2 && t > 2);
      const jx = shake ? (Math.floor(p * 9) % 2 ? 1 : -1) : 0;
      const e = k < 1 ? 'happy' : shake ? 'closed' : blinking() ? 'blink' : looking();
      const at = stand(sprite('crouch', e), cx + jx, Math.round(-2 * dig));
      const md = prop('mound', MOUND, true), mx = Math.max(0, Math.min(W - md.w, Math.round(cx - md.w / 2)));
      paint(md, mx, H - md.h + Math.round((1 - dig) * 7) + 1);
      last = { x: Math.min(at.x, mx), y: at.y, w: md.w, h: H - at.y };
      if (k < 1) {                                        // snow flung about while he digs
        for (let i = 0; i < 6; i++) { const f = (t * 1.7 + i / 6) % 1; dot(cx + (i % 2 ? 1 : -1) * (7 + f * 9), H - 4 - Math.sin(f * 3.1) * (5 + i), PAL.d); }
        return;
      }
      if (shake) { for (let i = 0; i < 8; i++) { const f = p / 1.2; dot(cx + (i - 3.5) * (2 + f * 5), at.y + 2 - Math.sin(f * 3.1) * (4 + i % 3 * 2) + f * 5, i % 2 ? PAL.D : PAL.d); } }
      else if (p > 8) {
        const cap = prop('cap' + (p > 28 ? 2 : p > 17 ? 1 : 0), CAPS[p > 28 ? 2 : p > 17 ? 1 : 0], false);
        paint(cap, cx - cap.w / 2, at.y + 2 - cap.h);
      }
      return;
    }
    if (name === 'bask') {
      pose = 'bask';
      if (k < 0.4) { stand(sprite('sit', 'half'), cx); return; }
      if (k < 0.75) { stand(sprite('crouch', 'half'), cx); return; }
      const kick = k >= 1 && (t % 23) > 19.5;
      const shut = blinking(true);
      const at = stand(sprite(kick ? 'kick' : 'bask', shut ? 'closed' : null), kick ? cx + (side === 'left' ? 2 : -2) : cx, 0, side === 'left');
      const sp = t % 9, n = Math.floor(t / 9);
      if (k >= 1 && sp < 1.2) {                           // a small sun sparkle
        const x = at.x + 3 + Math.floor(hash(n) * 18), y = at.y - 2 - Math.floor(hash(n + 99) * 4), r = sp > 0.3 && sp < 0.9 ? 2 : 1;
        for (let i = -r; i <= r; i++) { dot(x + i, y, i ? PAL.c : PAL.w); dot(x, y + i, i ? PAL.c : PAL.w); }
      }
      return;
    }
    pose = 'sit';
    const e = blinking() ? 'blink' : looking();
    stand(sprite('sit', e, null, (t % 2.4) < 0.7), cx);
  }

  /* ----- odd moments ----- */
  function drawAct(cx) {
    const t = actT, dir = side === 'left' ? 1 : -1;       // dir points into the screen
    pose = act;
    if (act === 'fly') {
      const sx = cx + dir * 17, sy = H - 19;              // where the fly stops
      let fx = null, fy = 0, eyes = null, mouth = null, tongue = 0;
      if (t < 5) {
        const k = t / 5;
        fx = cx + dir * (60 * (1 - k) + 17 * k + Math.sin(t * 5.1) * 7 * (1 - k * 0.8));
        fy = sy - 12 * (1 - k) + Math.sin(t * 7.3) * 6 * (1 - k * 0.8);
        eyes = fx < cx - 6 ? 'left' : fx > cx + 6 ? 'right' : null;
      } else if (t < 6) { fx = sx + Math.round(Math.sin(t * 19)); fy = sy; eyes = dir > 0 ? 'right' : 'left'; }
      else if (t < 6.5) {
        tongue = t < 6.2 ? (t - 6) / 0.2 : (6.5 - t) / 0.3;
        mouth = 'open'; eyes = dir > 0 ? 'right' : 'left';
        if (t < 6.2) { fx = sx; fy = sy; }
      } else if (t < 8.3) { eyes = 'happy'; mouth = (t * 3 | 0) % 2 ? 'chew' : null; }
      const at = stand(sprite('sit', eyes, mouth), cx);
      if (mouth === 'open') {
        const x0 = cx + dir * 3, y0 = at.y + 9, x1 = x0 + (sx - x0) * tongue, y1 = y0 + (sy + 2 - y0) * tongue;
        const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
        for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / n, y = y0 + (y1 - y0) * i / n; dot(x, y, PAL.t, 2); }
        for (let j = -1; j < 2; j++) dot(x1 - 1, y1 + j, PAL.t, 3);
        if (t >= 6.2) paint(prop('fly0', FLY[0], false), x1 - 2, y1 - 2);
      }
      if (fx != null) paint(prop('fly' + ((t * 9 | 0) % 2), FLY[(t * 9 | 0) % 2], false), fx - 2, fy - 2);
      return;
    }
    if (act === 'puff') {
      if (t < 0.5) stand(sprite('sit', 'closed', null, true), cx);
      else if (t < 1.1) stand(sprite('mid', null), cx);
      else if (t < 5) stand(sprite('puff', t > 3.2 && t < 4.2 ? 'right' : null), cx, (t % 1.6) < 0.8 ? 0 : 1);
      else if (t < 5.5) stand(sprite('mid', 'closed'), cx);
      else {                                              // wobble back
        const q = Math.floor((t - 5.5) * 6);
        if (q === 0) stand(sprite('crouch', 'closed'), cx);
        else if (q === 1) stand(sprite('mid', 'closed'), cx);
        else if (q === 2) stand(sprite('crouch', null), cx);
        else stand(sprite('sit', q < 6 ? 'happy' : null), cx);
      }
      return;
    }
    if (act === 'hop') {
      const from = home(side), to = home(otherSide()), n = 4, each = DUR.hop / n;
      const i = Math.min(n - 1, Math.floor(t / each)), f = (t - i * each) / each;
      const flip = to < from;
      if (f < 0.3) stand(sprite('crouch', flip ? 'left' : 'right'), from + (to - from) * i / n);
      else {
        const g = (f - 0.3) / 0.7, x = from + (to - from) * (i + g) / n;
        stand(sprite('hop'), x, -Math.round(Math.sin(g * Math.PI) * 18), flip);
      }
      return;
    }
    if (act === 'bubble') {
      const puffing = t < 2.6;
      const at = stand(sprite('sit', puffing ? 'closed' : t < 5.6 ? (dir > 0 ? 'right' : 'left') : 'happy', null, puffing && t > 0.4), cx);
      const mx = cx + dir * 7, my = at.y + 8;
      if (t > 0.6 && t < 5.8) {
        const s = t < 1.3 ? 0 : t < 2 ? 1 : 2, b = prop('bub' + s, BUBBLES[s], false), rise = Math.max(0, t - 2.6);
        paint(b, mx + dir * (rise * 4 + Math.sin(rise * 3) * 2 + 2) - b.w / 2, my - b.h / 2 - rise * 9);
      } else if (t >= 5.8 && t < 6.15) {
        const x = mx + dir * (3.2 * 4 + Math.sin(9.6) * 2 + 2), y = my - 3.2 * 9, r = 3 + (t - 5.8) * 12;
        for (let a = 0; a < 8; a++) dot(x + Math.cos(a * 0.785) * r, y + Math.sin(a * 0.785) * r, PAL.b);
      }
      return;
    }
    if (act === 'yawn') {
      if (t < 0.5) stand(sprite('sit', 'half'), cx);
      else if (t < 2.4) stand(sprite('sit', 'closed', 'yawn'), cx, t > 0.9 && t < 2 ? -1 : 0);
      else if (t < 3.9) stand(sprite('kick', 'closed'), cx - dir * -2, 0, side === 'left');
      else stand(sprite('sit', 'blink'), cx);
      return;
    }
    if (act === 'crown') {
      const at = stand(sprite('sit', t > 1.2 && t < 19 ? 'happy' : null, null, (t % 2.4) < 0.7), cx);
      const drop = smooth(t / 0.8), away = t > 19.2;
      if (!away) paint(prop('crown', CROWN, true), cx - 4, at.y - 3 - Math.round((1 - drop) * 14));
      else for (let i = 0; i < 6; i++) dot(cx + Math.cos(i) * (t - 19.2) * 12, at.y - 1 + Math.sin(i) * (t - 19.2) * 8, PAL.c);
      if (!away) last = { x: last.x, y: at.y - 3, w: last.w, h: H - at.y + 3 };
      if (t > 1 && t < 19 && (t % 3) < 0.6) { const x = cx + ((t / 3 | 0) % 2 ? 7 : -8); dot(x - 1, at.y - 3, PAL.c); dot(x, at.y - 3, PAL.w); dot(x + 1, at.y - 3, PAL.c); dot(x, at.y - 4, PAL.c); dot(x, at.y - 2, PAL.c); }
    }
  }

  let env_wx = 0;
  function frame(context, w, h, dt, env) {
    if (!context || !(w >= 1) || !(h >= 1) || !isFinite(w) || !isFinite(h)) return;
    env = env || {};
    hidden = !!env.busy;
    if (hidden) return;                                   // nothing moves while something else owns the screen
    ctx = context; W = Math.floor(w); H = Math.floor(h);
    tone = typeof env.tone === 'function' ? env.tone : null;
    dt = dt > 0 ? Math.min(dt, 0.25) : 0;
    clock += dt; env_wx = env.wx;

    const m = moodOf(env);
    if (mood === null) { mood = shown = m; moodT = 9; }
    if (m !== mood) {
      mood = m;
      if (act && m !== 'sit' && m !== 'bask') finish();
    }
    if (shown !== mood) {                                 // old pose goes away, then the new one arrives
      if (!leaving) { leaving = shown; moodT = 0; }
      shown = mood;
    }

    if (size !== W + 'x' + H) { if (act === 'hop') finish(); size = W + 'x' + H; checkIn = 0; first = true; peek = false; duckK = 0; }   // a hop cut short by a new screen size lands at once, then he looks afresh
    // env.band: rows at the bottom that are a scrolling ticker. Words only pass through there, so he sits in it without looking.
    const band = +env.band >= 10;
    if (band !== inBand) { inBand = band; checkIn = 0; other = mineBusy = mineCalm = 0; if (band) { first = false; peek = false; otherBusy = false; } }
    if (!band) {
      checkIn -= dt;
      if (checkIn <= 0) { checkIn += CHECK; if (checkIn <= 0) checkIn = CHECK; look(); }   // before drawing him
    }

    if (act) { actT += dt; if (actT >= DUR[act]) finish(); }
    if (!peek && (mood === 'sit' || mood === 'bask')) {   // the gap runs from one start to the next
      since += dt;
      if (!act && since >= wait) { since = 0; wait = 180 + rnd() * 300; start(pick()); }
    }

    const cx = home(side);
    moodT += dt;
    duckK = clamp01(duckK + (peek ? dt : -dt) * 2.5);      // half a second down, or up
    if (act) { leaving = null; moodT = 9; drawAct(cx); return; }
    if (duckK > 0 && duckK < 1) {
      pose = 'duck';
      stand(sprite('sit', mood === 'asleep' ? 'closed' : null), cx, Math.round(duckK * 9));
      return;
    }
    if (peek) {
      pose = 'peek';
      const sp = sprite('peek', mood === 'asleep' ? 'closed' : blinking() ? 'blink' : looking());
      stand(sp, cx, 1);
      return;
    }
    if (leaving) {
      const OUT = leaving === 'sit' || leaving === 'asleep' ? 0 : 0.8;
      if (moodT < OUT) { drawMood(leaving, 0.99 * (1 - moodT / OUT), cx); return; }
      const k = (moodT - OUT) / 1.4;
      if (k < 1) {
        if (leaving === 'asleep' && k < 0.8) { pose = 'yawn'; stand(sprite('sit', 'closed', 'yawn'), cx, k > 0.3 ? -1 : 0); return; }
        drawMood(mood, k, cx); return;
      }
      leaving = null;
    }
    drawMood(mood, 1, cx);
  }

  return {
    frame(context, w, h, dt, env) {
      try { frame(context, w, h, dt, env); } catch (err) { /* a frog never takes the screen down with him */ }
    },
    mood: moodOf,
    state() {
      return { mood: mood || 'sit', act, side, x: last.x, y: last.y, w: last.w, h: last.h, hidden, peek, pose };
    },
    force(name) {
      if (ACTS.indexOf(name) < 0) return false;
      start(name); return true;
    }
  };
}
const css = {};
for (const k in PAL) css[k] = 'rgb(' + PAL[k].join(',') + ')';

const Frog = { create, ACTS, chicagoHour, sunUp, mood: moodOf, BUSY, EDGE, CW, CH, DUR,
  art: { BASES, sprite, SIT, LEAF, MOUND } };
if (typeof module !== 'undefined' && module.exports) module.exports = Frog;
else root.Frog = Frog;
})(typeof window !== 'undefined' ? window : globalThis);
