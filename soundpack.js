/* soundpack.js: an original chiptune sound pack for the mini display.
   Every sound is note data written for this pack, turned into samples by the small synthesizer below and played through the Web Audio API.
   No audio files, no recordings, no borrowed tunes. Works in a page (window.SoundPack) and in node (require), from the same note data.
   Nothing here makes a sound, or creates an AudioContext, until unlock() is called from a tap. */
(function (root, make) { const api = make(); if (typeof module === 'object' && module.exports) module.exports = api; else root.SoundPack = api; })(typeof self !== 'undefined' ? self : this, function () {
'use strict';
const SR = 24000;               // samples a second. Plenty for this style, and it halves the memory of the long loops.

// ---------------------------------------------------------------- notation
const STEP = {C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11};
const hz = n => { const m = /^([A-G])(#?)(\d)$/.exec(n); if (!m) throw new Error('bad note ' + n); return 440 * 2 ** ((STEP[m[1]] + (m[2] ? 1 : 0) - 9) / 12 + (+m[3] - 4)); };
// Voices. w: width of the pulse, 't' triangle, 'b' bell, 'n' stepped noise. a: attack seconds. k: how fast it dies away over its length. r: release seconds. v: level.
// tau: a bell rings on for this many seconds whatever its step is. cut: the filter opens at cut[0] times the note and closes to cut[1] times it. det: a second pulse this many cents away.
const VOICE = {
  lead: {w: .25, a: .008, k: 2.3, r: .07, v: .5, cut: [9, 3.5], det: 7}, sq: {w: .5, a: .01, k: 2.2, r: .07, v: .45, cut: [7, 2.5], det: 5}, thin: {w: .125, a: .008, k: 3, r: .05, v: .5, cut: [9, 4]},
  bass: {w: .5, a: .008, k: 2, r: .06, v: .42, cut: [8, 3]}, bell: {w: 'b', a: .003, tau: .3, r: .12, v: .8}, tri: {w: 't', a: .012, k: 1.8, r: .08, v: .8}, pad: {w: 't', a: .15, k: .6, r: .35, v: .4, det: 6},
};
// seq('lead', seconds per step, start, 'D5 F#5:2 - D4+A4:3 C4>G4:2'): a colon gives the length in steps, - rests, + stacks a chord, > slides. ln marks which line a note belongs to.
let line = 0;
const seq = (voice, step, t, text, over) => {
  const out = [], V = Object.assign({}, VOICE[voice], over), ln = ++line;
  for (const word of text.trim().split(/\s+/)) {
    const [what, len] = word.split(':'), d = step * (+len || 1);
    if (what !== '-') for (const n of what.split('+')) { const [f, to] = n.split('>'); out.push(Object.assign({ln}, V, {t, d: V.w === 'b' ? V.tau * (len > 2 ? 1.5 : 1) * 4 : d * (V.gate || 1.15), f: hz(f), to: to ? hz(to) : 0}, V.w === 'b' ? {tau: V.tau * (len > 2 ? 1.5 : 1)} : {}, V.cut && d > .4 ? {wob: 1} : {})); }
    t += d;
  }
  return out;
};
// The same for notes at times of their own, not on a grid.
const seqAt = (voice, times, notes, d, over) => { const ln = ++line, V = Object.assign({}, VOICE[voice], over); return notes.map((n, i) => Object.assign({ln}, V, {t: times[i], d, f: hz(n), to: 0})); };
const kick = (t, v = .6) => ({w: 't', t, d: .15, f: 200, to: 60, a: .002, k: 3, r: .04, v});
const snare = (t, v = .3) => ({w: 'n', t, d: .14, f: 5200, a: .001, k: 5, r: .04, v});
const hat = (t, v = .1) => ({w: 'n', t, d: .045, f: 9000, a: .001, k: 4, r: .02, v});
const puff = (t, d, v, f = 3000, to = 0) => ({w: 'n', t, d, f, to, a: d * .4, k: 1, r: d * .4, v});
const slide = (w, t, d, f, to, v, more) => Object.assign({w, t, d, f, to, a: .012, k: .8, r: .07, v}, w > 0 ? {cut: [7, 3]} : {}, more);
const every = (n, step, t0, make) => Array.from({length: n}, (_, i) => make(t0 + i * step, i)).flat();
const dice = seed => () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };

// ---------------------------------------------------------------- the sounds
// aim: loudness in LUFS (loudest 0.4 s; a loop's is taken over its whole length). PEAK holds the loudest sample that gives that loudness, worked out by levels.js: run it after changing any note.
// echo: [seconds, level] two repeats, each darker than the last. room: a short soft tail. lp: softening filter in Hz. drive: rounds off drum peaks.
// pri: 0 surprise, 1 chime, 2 event, 3 celebration, 4 warning. night: the quiet version. len is only set for loops.
const PEAK = {/*LEVELS*/'sound-on': 0.2181, 'headline': 0.1979, 'rain-start': 0.1932, 'rain-end': 0.2155, 'snow-start': 0.1707, 'train-arriving': 0.2928, 'train-delay': 0.1834, 'score-any': 0.3592, 'hour': 0.2110, 'sunrise': 0.2103, 'sunset': 0.2056, 'sky-event': 0.2033, 'score-football': 0.4965, 'score-hockey': 0.6086, 'score-basketball': 0.5380, 'score-baseball': 0.5230, 'win': 0.5815, 'loss': 0.2251, 'weather-warning': 0.5028, 'weather-watch': 0.4005, 'all-clear': 0.1858, 'night-headline': 0.0859, 'night-rain-start': 0.0829, 'night-rain-end': 0.0641, 'night-snow': 0.0610, 'night-train': 0.1103, 'night-delay': 0.0578, 'night-hour': 0.0847, 'night-score': 0.0783, 'night-win': 0.0938, 'night-loss': 0.0620, 'night-warning': 0.1075, 'egg-saucer': 0.1424, 'egg-cat': 0.1543, 'egg-duck': 0.3612, 'egg-mouse': 0.1349, 'egg-ghost': 0.1584, 'egg-whale': 0.1645, 'egg-wink': 0.1584, 'egg-teapot': 0.1625, 'egg-snail': 0.1651, 'egg-robot': 0.2523, 'rain-room': 0.0675, 'night-city': 0.0840, 'arcade-idle': 0.1013/*END*/};
const CHIME = -24, SMALL = -21, PARTY = -18, ALARM = -17, HUSH = -31, JOKE = -26, BED = -37;
const S = {};
const add = (name, group, about, pri, aim, ev, o) => { S[name] = Object.assign({name, group, about, pri, aim, pk: PEAK[name] || .3, ev, echo: [.13, .25], room: .16, lp: 5500}, o); };
const NIGHT = {night: null, echo: [.24, .3], room: .2, lp: 1300};
const hush = (step, text, k) => seq('tri', step, 0, text, {a: .045, k: k || 2.4, r: .14});

// Chimes
add('sound-on', 'Chimes', 'Sound was switched on', 1, CHIME, () => [...seq('lead', .1, 0, 'D5 A5 F#5:4', {v: .35}), ...seq('bell', .1, 0, 'D5 A5 F#5:4', {v: .4}), ...seq('bass', .1, .2, 'D4:4', {v: .2})]);
add('headline', 'Chimes', 'A new top headline', 1, CHIME, () => [...seq('bell', .12, 0, 'B4 E5 D5:4'), ...seq('thin', .12, 0, 'B4 E5 D5:4', {v: .1})], {night: 'night-headline'});
add('rain-start', 'Chimes', 'Rain is starting', 1, CHIME, () => [...seq('bell', .11, 0, 'A5 - - F#5 - D5 E5 B4 C#5 A4 F#4:4', {tau: .24}), puff(.2, 1.7, .06, 3600)], {night: 'night-rain-start'});
add('rain-end', 'Chimes', 'Rain is ending', 1, CHIME, () => [...seq('bell', .12, 0, 'A4 C#5 B4 E5 - F#5 - - A5:4'), ...seq('pad', .12, .72, 'D4+F#4:8', {v: .22})], {night: 'night-rain-end'});
add('snow-start', 'Chimes', 'Snow is starting', 1, CHIME, () => seq('bell', .15, 0, 'F#6:2 E6 B5:3 C#6:2 F#5:4', {tau: .34, a: .006}), {echo: [.3, .36], room: .26, night: 'night-snow'});
add('train-arriving', 'Chimes', 'A train is close to the home stop', 2, CHIME, () => [...[0, .12, .26, .42, .6, .8, 1.02].flatMap((t, i) => [puff(t, .09, .2 - i * .015, 2200), slide('t', t, .08, 230, 150, .34)]), ...seq('lead', .13, 1.02, 'G4 A4 D5+B4:5', {v: .3}), ...seq('bell', .13, 1.02, 'G4 A4 D5+B4:5', {v: .35}), ...seq('bass', .13, 1.28, 'G3:5', {v: .2})], {night: 'night-train'});
add('train-delay', 'Chimes', 'The train is delayed', 2, CHIME, () => [...seq('sq', .14, 0, 'A4 G4 - - A4 G4 - F4>E4:5', {v: .4}), ...seq('bass', .14, .98, 'C4:5', {v: .22})], {lp: 3800, night: 'night-delay'});
add('score-any', 'Chimes', 'One of your teams scored, any sport', 2, SMALL, () => [...seq('lead', .08, 0, 'G4 C5 - D5 G5:5'), ...seq('lead', .08, 0, 'D4 G4 - A4 B4:5', {v: .22}), ...seq('bass', .08, 0, 'G3:4 G3:5', {v: .3})], {night: 'night-score'});
add('hour', 'Chimes', 'The top of the hour', 1, CHIME, () => [...seq('bell', .16, 0, 'D4:3 A4:2 G4:2 B4:6', {tau: .42}), ...seq('bell', .16, 0, 'D5:3 A5:2 G5:2 B5:6', {v: .1}), ...seq('pad', .16, 0, 'D4:6 G4:7', {v: .16})], {echo: [.32, .26], room: .24, night: 'night-hour'});
add('sunrise', 'Chimes', 'The sun is coming up', 1, CHIME, () => [...seq('bell', .22, 0, 'D4 F#4 A4 G#4 B4 C#5 E5 F#5:6'), ...seq('pad', .22, .3, 'D4+A3:6 E4+G#4+B4:6', {a: .4, r: .7, v: .24}), ...seq('bell', .11, 1.54, 'F#6 C#6 B5 C#6 F#5', {v: .1})], {echo: [.22, .28], room: .24});
add('sunset', 'Chimes', 'The sun is going down', 1, CHIME, () => [...seq('bell', .2, 0, 'E5:2 C#5:2 B4 F#4:2 G#4 E4:3 C#4:5', {tau: .36}), ...seq('pad', .2, .2, 'A3+C#4:7 E4+G#3:8', {a: .4, r: .8, v: .24})], {echo: [.3, .28], room: .24, lp: 3600});
add('sky-event', 'Chimes', 'Something to see in the sky tonight', 1, CHIME, () => [...seq('bell', .09, 0, 'B5 F#5 A#5 D#5 F#5 C#5 G#5:5'), ...seq('pad', .09, .4, 'B3+D#4+G#4:12', {v: .2})], {echo: [.18, .34], room: .28});

// Celebrations. Each sport has its own shape and its own clock: football falls and climbs back in heavy dotted steps, hockey tumbles in even fast notes and leaps back up,
// basketball falls with a ball that bounces quicker and quicker, baseball goes out and comes home in three-time, the win climbs three terraces in long and short notes.
add('score-football', 'Celebrations', 'Touchdown: a stomping march', 3, PARTY, () => [
  ...seq('lead', .12, 0, 'D5:3 A4 G4:4 F4:3 G4 C5:2 G4:2 D5:8'), ...seq('lead', .12, 0, 'A4:3 F4 E4:4 D4:3 E4 G4:2 E4:2 A4:8', {v: .28}),
  ...seq('bass', .12, 0, 'D3:4 C3:4 D3:4 C3:4 D3:8', {k: 1.8, v: .26}), ...[0, .48, .96, 1.44, 1.92].map(t => kick(t, .48)), ...[.48, 1.44].map(t => snare(t, .32)), ...every(4, .06, 1.68, (t, i) => snare(t, .1 + i * .05)), snare(1.92, .34), kick(2.16, .5), snare(2.16, .24), kick(2.4)], {night: 'night-score', echo: [.12, .14], room: .2, lp: 5000, drive: 1.4});
add('score-hockey', 'Celebrations', 'Goal: slap shot, then a fast skate', 3, PARTY, () => [
  snare(0, .5), kick(0, .6), slide('n', .04, .24, 6000, 2000, .16), ...seq('bell', .3, .24, 'B5', {v: .35}),
  ...seq('lead', .085, .42, 'F#5 D#5 E5 C#5 D#5 B4 C#5 F#4 B4 A5:3 G#5 F#5 D#5 F#5:8'), ...seq('sq', .085, .42, 'B3:3 F#4:3 E4:3 A4:3 E4:3 D#4+B4:8', {v: .2}),
  ...seq('bass', .085, .42, 'B2:3 B2:3 E3:3 A2:3 E3:3 B2:8'), ...every(15, .085, .42, (t, i) => hat(t, i % 3 ? .06 : .15)), snare(1.695, .32), kick(1.695)], {night: 'night-score', echo: [.17, .2]});
add('score-basketball', 'Celebrations', 'Bucket: the ball bounces quicker and quicker, then a swish', 3, PARTY, () => {
  const at = [0, .4, .73, 1, 1.21, 1.37, 1.48], down = ['C5', 'A#4', 'G4', 'F4', 'D#4', 'D4', 'C4'], low = ['C4', 'C4', 'A#3', 'G#3', 'G3', 'G3', 'G3'], ring = down.map(n => n.replace(/\d/, o => +o + 1));
  return [...at.flatMap((t, i) => [kick(t, .5 - i * .04), hat(t, .12 - i * .01)]), ...seqAt('sq', at, down, .17, {v: .42, k: 3}), ...seqAt('thin', at, ring, .15, {v: .16}), ...seqAt('bass', at, low, .2, {v: .2, k: 3}),
    puff(1.62, .42, .2, 6500, 2600), ...seq('lead', .11, 2.05, 'G4 - D#5 C5:6', {v: .45}), ...seq('sq', .11, 2.05, 'D#4 - G4 G4+D#4:6', {v: .24}), ...seq('bass', .11, 2.05, 'G3:2 G3 C3:6', {v: .26}), snare(2.05, .2), kick(2.38), snare(2.38, .24)]; }, {night: 'night-score', echo: [.19, .16], drive: 1.3});
add('score-baseball', 'Celebrations', 'Home run: crack, long fly ball, then a waltz', 3, PARTY, () => [
  {w: 'n', t: 0, d: .08, f: 6500, a: .001, k: 5, r: .02, v: .55}, slide('t', 0, .07, 900, 300, .6), slide('t', .1, .55, 330, 1250, .3, {vib: [8, .2]}), slide('t', .65, .45, 1250, 520, .26, {vib: [8, .2]}),
  puff(.8, 2.3, .06, 3500), ...seq('sq', .155, 1.14, 'A4:2 C5 F5:2 E5 D5 A#4 G4 F4:4', {v: .42}), ...seq('sq', .155, 1.14, '- F4+C4 F4+C4 - A4+F4 A4+F4 - D4 E4', {v: .13, gate: .7}), ...seq('bass', .155, 1.14, 'F3:3 D3:3 A#2:2 C3 F3:4'), ...[1.295, 1.45, 1.76, 1.915, 2.225, 2.38].map(t => hat(t, .1))], {night: 'night-score', echo: [.155, .16], room: .2});
add('win', 'Celebrations', 'Your team won: the full fanfare', 3, PARTY, () => [
  ...seq('lead', .12, 0, 'D4:3 F#4 B4:4 A4:3 C#5 E5:4 D5:2 F#5 G5 A5 D6:7'), ...seq('lead', .12, 0, 'A3:3 D4 G4:4 E4:3 A4 C#5:4 A4:2 D5 E5 F#5 A5:7', {v: .28}),
  ...seq('bass', .12, 0, 'D3:4 G3:4 A3:4 A3:4 B3:2 G3:2 A3 D4:7', {k: 1.8}), ...[0, .48, .96, 1.44, 1.92, 2.52].map(t => kick(t)), ...[.36, .48, 1.32, 1.44, 2.16, 2.28, 2.4, 2.52].map(t => snare(t, .22)),
  ...seq('bell', .12, 2.64, 'F#6 D6 A5', {v: .12, tau: .19})], {night: 'night-win', echo: [.18, .2], room: .22});
add('loss', 'Celebrations', 'Your team lost: a sigh, and a kind ending', 2, SMALL, () => [...seq('tri', .17, 0, 'A4:3 B4 F#4:3 G4:2 E4 D4:6', {k: 1.4, vib: [5, .1]}), ...seq('pad', .17, 0, 'F#4+D4:4 D4+B3:5 A3+F#3:7', {v: .2})], {lp: 2800, room: .26, night: 'night-loss'});

// Warnings. Low, stepped and rhythmic on purpose: far from the tones and data bursts of the official emergency systems, and no siren sweep.
add('weather-warning', 'Warnings', 'A weather warning was issued', 4, ALARM, () => [
  ...[0, .92].flatMap(t => [...seq('sq', .14, t, 'D4 A4 G#4:3', {k: 1.5}), ...seq('lead', .14, t, 'D5 A5 G#5:3', {v: .17}), kick(t, .34), kick(t + .14, .28)]), ...seq('sq', .14, 1.84, 'D4 A4 A#4 A4 E4:4', {k: 1.5}), ...seq('lead', .14, 1.84, 'D5 A5 A#5 A5 E5:4', {v: .17}), ...seq('bass', .14, 1.84, 'D3:4 A3:4', {v: .2}), kick(1.84, .34), kick(1.98, .28), kick(2.4, .34)], {echo: [.07, .16], room: .12, lp: 3800, drive: 2, night: 'night-warning'});
add('weather-watch', 'Warnings', 'A milder heads-up: a watch or advisory', 3, SMALL, () => [...seq('sq', .15, 0, 'D4 G#4:3 - D4 G4:4', {v: .4}), ...seq('thin', .15, 0, 'D5 G#5:3 - D5 G5:4', {v: .14}), ...seq('bass', .15, 0, 'D3:4 - G3:5', {v: .13})], {lp: 3400, night: 'night-warning'});
add('all-clear', 'Warnings', 'The warning has ended', 2, CHIME, () => [...seq('bell', .15, 0, 'B3 D4 G4 F#4:2 A4:5', {tau: .36}), ...seq('pad', .15, .5, 'D4+A3:9', {v: .22})], {room: .22, lp: 4000});

// Night versions: triangle only, middle register, slow to start, much softer. Used in quiet hours when the mode is 'soft'.
add('night-headline', 'Night versions', 'New headline, whispered', 1, HUSH, () => hush(.2, 'E4 D4:4'), NIGHT);
add('night-rain-start', 'Night versions', 'Rain starting, whispered', 1, HUSH, () => hush(.18, 'A4:2 F#4 E4 D4:5'), NIGHT);
add('night-rain-end', 'Night versions', 'Rain ending, whispered', 1, HUSH, () => hush(.18, 'A3 B3 E4:2 F#4:5'), NIGHT);
add('night-snow', 'Night versions', 'Snow starting, whispered', 1, HUSH, () => hush(.26, 'F#5 B4:2 C#5:5', 3), NIGHT);
add('night-train', 'Night versions', 'Train arriving, whispered', 2, HUSH, () => [...hush(.17, 'G4 G4 - G4 D5:6'), ...hush(.17, '- - - - B4:6')], NIGHT);
add('night-delay', 'Night versions', 'Train delayed, whispered', 2, HUSH, () => hush(.2, 'G4 F4 - F4>E4:5'), NIGHT);
add('night-hour', 'Night versions', 'Top of the hour, two slow notes', 1, HUSH, () => hush(.3, 'D4:3 A4:5', 3), NIGHT);
add('night-score', 'Night versions', 'Any score, kept small', 3, HUSH, () => hush(.12, 'D4 G4 - A4 D5:6'), NIGHT);
add('night-win', 'Night versions', 'A win, kept small', 3, HUSH, () => [...hush(.17, 'D4:2 F#4 B4:3 A4:2 D5:6'), ...hush(.17, 'D4:3 G4:3 F#4:8').map(e => Object.assign(e, {v: .35}))], NIGHT);
add('night-loss', 'Night versions', 'A loss, kept small', 2, HUSH, () => hush(.24, 'A4:2 B4 F#4:5'), NIGHT);
add('night-warning', 'Night versions', 'A warning at night: soft, but it repeats', 4, -28, () => hush(.17, 'D4 A4 G#4:3 - D4 A4 G#4:3 - D4 A#4 A4:4', 1.8), Object.assign({}, NIGHT, {lp: 1800}));

// Surprises, for the hidden jokes in the scenes
add('egg-saucer', 'Surprises', 'A flying saucer goes by', 0, JOKE, () => [slide('t', 0, .7, 420, 900, .6, {vib: [13, 1.4], a: .15}), slide('t', .66, .56, 900, 300, .5, {vib: [17, 1.4], a: .04, r: .3})], {echo: [.1, .25], lp: 4000});
add('egg-cat', 'Surprises', 'A cat has an opinion', 0, JOKE, () => [slide(.25, 0, .16, 480, 760, .5, {a: .05, k: .1, r: .03}), slide(.25, .13, .4, 760, 430, .5, {vib: [7, .4], a: .03, r: .2})], {lp: 2600, echo: [.1, .1], room: .1});
add('egg-duck', 'Surprises', 'Three small quacks', 0, JOKE, () => [0, .17, .4].map((t, i) => slide(.125, t, .12, 390 - i * 25, 240, .6, {vib: [42, 1.2], k: 1.6, cut: [8, 5]})), {lp: 2800, echo: [.1, .08], room: .1});
add('egg-mouse', 'Surprises', 'A mouse, delighted', 0, JOKE, () => [0, .09, .24, .31].map((t, i) => slide('t', t, .065, 1350 + i * 80, 1850, .6, {a: .01, r: .03})), {lp: 3500, echo: [.08, .15], room: .12});
add('egg-ghost', 'Surprises', 'A polite ghost', 0, JOKE, () => [slide('t', 0, .55, 290, 520, .5, {vib: [6, .5], a: .15, r: .12}), slide('t', .45, .85, 520, 250, .5, {vib: [5, .8], a: .1, r: .5})], {lp: 1800, echo: [.21, .4], room: .3});
add('egg-whale', 'Surprises', 'Something large, far below', 0, JOKE, () => [slide('t', 0, .8, 280, 420, .7, {a: .3, r: .15}), slide('t', .72, .9, 420, 215, .7, {a: .1, r: .5}), slide('t', .1, 1.4, 140, 105, .3, {a: .4, r: .6})], {lp: 1300, echo: [.34, .36], room: .32});
add('egg-wink', 'Surprises', 'A wink', 0, JOKE, () => [{w: 'n', t: 0, d: .02, f: 5000, a: .002, k: 4, r: .01, v: .12}, slide('t', .03, .1, 1250, 830, .6, {a: .006}), slide('t', .17, .13, 1110, 1550, .45, {a: .01})], {echo: [.09, .2], lp: 4000});
add('egg-teapot', 'Surprises', 'A teapot pours, then whistles', 0, JOKE, () => [...[330, 410, 360, 470, 430, 560, 520, 650].map((f, i) => slide('t', i * .06, .06, f, f * 1.5, .6, {r: .03})), slide('t', .52, .55, 1000, 1600, .28, {vib: [9, .3], a: .15, r: .22})], {echo: [.1, .15]});
add('egg-snail', 'Surprises', 'A snail in no hurry', 0, JOKE, () => [0, .36, .72].flatMap((t, i) => [slide('t', t, .24, 262 + 38 * i, 330 + 38 * i, .7, {a: .05, r: .12}), {w: 'n', t: t + .22, d: .02, f: 2500, a: .002, k: 3, r: .01, v: .16}]), {lp: 2200, echo: [.18, .15]});
add('egg-robot', 'Surprises', 'A robot thinks out loud', 0, JOKE, () => seq('sq', .062, 0, 'A4 D#5 G4 - C5 F#4 A#4 - - E5 B4:3', {k: 1.4, gate: .85, a: .005, r: .02}), {lp: 3200, echo: [.12, .1]});

// Loops. Their ends are drawn round onto their beginnings, so they repeat with no seam. bed: filtered noise. hum: a tone fitted to a whole number of turns, [Hz, level, swells per loop, depth], so none of them ever stands still.
add('rain-room', 'Loops', 'Rain on the window of a warm room', 0, BED, L => {
  const r = dice(7011), ev = [], drops = ['D5', 'E5', 'F#5', 'A5', 'B5', 'D6'];
  for (let t = 0; t < L; t += .05 + r() * .26) ev.push({w: 'n', t, d: .02 + r() * .025, f: 2600 + r() * 2600, a: .003, k: 5, r: .01, v: .015 + r() * r() * .06});
  for (let t = .4; t < L; t += .8 + r() * 3.2) ev.push(...seq('bell', .3, t, drops[r() * 6 | 0], {v: .02 + r() * .035, tau: .28}));
  'D4+A3+F#4 B3+F#4+D4 G3+B3+E4 A3+C#4+E4'.split(' ').forEach((c, i) => ev.push(...seq('pad', 1, i * L / 4, c + ':8', {v: .07, a: 2.5, k: .3, r: 3})));
  return ev;
}, {len: 32, echo: [.4, .26], lp: 3200, bed: [{lp: 1000, hp: 250, v: 2, lfo: [3, .35]}, {lp: 420, hp: 90, v: 1, lfo: [2, .4]}]});
add('night-city', 'Loops', 'The city asleep, a train far off', 0, BED, L => {
  const r = dice(40961), ev = [];
  [[3, 5], [15.5, 6], [34, 5.5]].forEach(([t, d]) => ev.push(puff(t, d, .13, 1300, 600)));                                // cars far below
  for (let i = 0; i < 14; i++) ev.push(slide('t', 21 + i * .42 + (i & 1) * -.24, .07, 230, 150, .16 * Math.sin((i + 1) / 15 * Math.PI)));  // rail joints
  [['F#4:2 E4 B3:5', 1], ['C#4 E4:2 G#4:5', 10.5], ['B4:2 G#4 F#4 C#4:5', 19.5], ['E4 F#4 B3:6', 31]].forEach(([s, t]) => ev.push(...seq('tri', .42, t, s, {v: .13, a: .06, k: 2.2, r: .35})));
  for (const [a, z] of [[6, 10], [25, 29.5], [35.5, 38]]) for (let t = a; t < z; t += .9 + r() * 1.3) for (let i = 0; i < 3; i++) ev.push({w: 't', t: t + i * .06, d: .045, f: 2900 + r() * 60, a: .014, k: 1, r: .025, v: .008});   // a cricket that comes and goes
  return ev;
}, {len: 40, echo: [.55, .36], room: .3, lp: 2800, bed: [{lp: 420, hp: 90, v: 1.3, lfo: [2, .5]}], hum: [[138.6, .07, 3, 1], [185, .05, 5, 1], [277.2, .025, 4, 1]]});
add('arcade-idle', 'Loops', 'An arcade with nobody at the machines', 0, BED, L => {
  const r = dice(90210), ev = [], b = L / 192;                                                                                // 192 steps of 3/16 s
  const one = 'D3 - - D3 - - F#3 - G3 - - G3 - - B3 - E3 - - E3 - - G3 - A3 - - A3 - B3 C#4 -', two = 'B2 - - - - - D3 - G3 - - - - - - - E3 - - - - - B3 - A3 - - - - - - -';
  const arps = [['D5 F#4 A4 E5', 'D5 G4 B4 F#4', 'B4 E4 G4 D5', 'C#5 E4 A4 B4'], ['F#4 D5 B4 A4', 'G4 B4 D5 A4', 'E5 B4 G4 F#4', 'G4 C#5 A4 E4']];
  for (let k = 0; k < 6; k++) { const calm = k % 3 === 2; ev.push(...seq('bass', b, k * 32 * b, calm ? two : one, {v: .12, k: 2.5, cut: [5, 2]}));
    for (let q = 0; q < 4; q++) if (!(calm && q & 1) && !(k === 4 && q === 0)) { const a = arps[(k + (q >> 1)) & 1][q]; ev.push(...seq('thin', b, (k * 32 + q * 8) * b, calm ? a.split(' ').join(' - ') : a + ' - ' + a.split(' ').slice((q + k) % 3, 3).join(' '), {v: calm ? .07 : .1, k: 4, cut: [6, 3]})); } }
  for (let k = 0; k < 96; k++) if (k >> 4 !== 2 && k >> 4 !== 5) ev.push(hat(k * 2 * b, (k & 1 ? .03 : .015) * (.6 + r() * .4)));
  [[20, 700, 1200], [61, 1100, 500], [101, 500, 950], [118, 800, 1250], [150, 1250, 600], [181, 620, 1100]].forEach(([s, f, to]) => ev.push(...every(2 + (r() * 3 | 0), b / 2, s * b, t => slide(.5, t, .08, f, to, .05, {k: 2}))));  // other machines calling
  return ev;
}, {len: 36, echo: [.28125, .3], room: .3, lp: 3000, bed: [{lp: 600, hp: 120, v: .3, lfo: [3, .4]}]});

// ---------------------------------------------------------------- the synthesizer: note data in, samples out
const blep = (p, dp) => { if (p < dp) { p /= dp; return p + p - p * p - 1; } if (p > 1 - dp) { p = (p - 1) / dp; return p * p + p + p + 1; } return 0; };
const saw = (p, dp) => 2 * p - 1 - blep(p, dp);
const pulse = (p, dp, w) => { const q = p + w; return (saw(q >= 1 ? q - 1 : q, dp) - saw(p, dp)) * .5; };
const TAU = 2 * Math.PI, BELL = [[1, 1, 1], [2.002, .3, .55], [2.76, .13, .3], [5.4, .05, .12]];                                 // partials of a small struck bar: ratio, level, how long it rings
// One event is added into buf. With wrap, whatever runs past the end lands at the beginning.
function* voice(buf, e, n, wrap) {
  const N = buf.length, count = Math.max(8, Math.round(e.d * SR)), start = Math.round(e.t * SR), slideBy = e.to ? Math.log(e.to / e.f) : 0;
  const a = Math.max(1, (e.a || 0) * SR), r = Math.min(count * .6, Math.max(1, (e.r || 0) * SR)), rnd = dice(7919 * (n + 1) | 1), two = e.det ? 2 ** (e.det / 1200) : 0;
  let p = 0, p2 = .37, held = rnd() * 2 - 1, lo = 0, lo2 = 0, kf = 1;
  if (e.w === 'b') {                                                                                                              // bell: each partial is a decaying turn of a wheel, which costs four multiplications and no sine
    for (const [ratio, level, ring] of BELL) {
      const w = TAU * e.f * ratio / SR; if (w > 2.6) continue; const g = Math.exp(-1 / (e.tau * ring * SR)), c = Math.cos(w) * g, s = Math.sin(w) * g; let x = 0, y = level * e.v;
      for (let i = 0; i < count; i++) { let j = start + i; if (j >= N) { if (!wrap) break; j %= N; } buf[j] += x * Math.min(1, i / a) * Math.min(1, (count - i) / r); const x2 = x * c + y * s; y = y * c - x * s; x = x2; }
    }
    return;
  }
  for (let i = 0; i < count; i++) {
    let j = start + i; if (j >= N) { if (!wrap) break; j %= N; }
    const u = i / count; let f = e.f * (slideBy ? Math.exp(slideBy * u) : 1);
    if (e.vib) f *= 2 ** (e.vib[1] * Math.sin(TAU * e.vib[0] * i / SR) / 12);
    if (e.wob) f *= 1 + .006 * Math.min(1, Math.max(0, i / SR - .18) / .25) * Math.sin(TAU * 5.3 * i / SR);                       // a held note starts straight, then gently wavers
    const dp = f / SR; let x;
    if (e.w === 'n') { if (p >= 1) { p -= 1; held = rnd() * 2 - 1; } x = held; p += dp; }
    else {
      const tri = q => q < .25 ? 4 * q : q < .75 ? 2 - 4 * q : 4 * q - 4;
      x = e.w === 't' ? tri(p) : pulse(p, dp, e.w); p += dp; if (p >= 1) p -= 1;
      if (two) { const d2 = dp * two; x = x * .62 + (e.w === 't' ? tri(p2) : pulse(p2, d2, e.w)) * .38; p2 += d2; if (p2 >= 1) p2 -= 1; }
      if (e.cut) { if (!(i & 15)) kf = 1 - Math.exp(-TAU * Math.min(9000, f * (e.cut[1] + (e.cut[0] - e.cut[1]) * Math.exp(-i / SR / .09))) / SR); lo += kf * (x - lo); lo2 += kf * (lo - lo2); x = lo2; }
    }
    let env; if (e.hold) env = 1 - e.hold[1] * (.5 + .5 * Math.cos(TAU * (e.hold[0] * i / N + e.hold[0] * .29)));
    else { const z = Math.min(1, (count - i) / r); env = Math.min(1, i / a) * Math.exp(-e.k * u) * z * z * (3 - 2 * z); }
    buf[j] += x * env * e.v;
    if ((i & 32767) === 32767) yield;
  }
}
// Steady tones and noise beds are periodic in the loop itself, so the seam is an ordinary place in the sound.
function* bedInto(buf, b, seed) {
  const N = buf.length, src = new Float32Array(N), rnd = dice(seed), kl = 1 - Math.exp(-2 * Math.PI * b.lp / SR), kh = 1 - Math.exp(-2 * Math.PI * b.hp / SR); let lo = 0, hi = 0;
  for (let i = 0; i < N; i++) { src[i] = rnd() * 2 - 1; if ((i & 65535) === 65535) yield; }
  for (let i = -SR; i < N; i++) { lo += kl * (src[i < 0 ? i + N : i] - lo); hi += kh * (lo - hi); if (i >= 0) buf[i] += (lo - hi) * b.v * .3 * (1 - b.lfo[1] * (.5 + .5 * Math.cos(2 * Math.PI * b.lfo[0] * i / N))); if ((i & 65535) === 65535) yield; }
}
// Two repeats of the whole sound, each through a gentle filter so that it sits behind the first.
function* echoes(buf, [gap, level], loop) {
  const N = buf.length, D = Math.round(gap * SR), k = 1 - Math.exp(-TAU * 2600 / SR); let src = buf.slice();
  for (let rep = 1; rep < 3; rep++) { const far = new Float32Array(N); let lo = 0; for (let i = loop ? -4096 : 0; i < N; i++) { let j = i - D; if (j < 0) { if (!loop) continue; j = (j + N) % N; } lo += k * (src[j] * level - lo); if (i >= 0) far[i] = lo; if ((i & 65535) === 65535) yield; } for (let i = 0; i < N; i++) buf[i] += far[i]; src = far; yield; }
}
// A small room: four short feedback delays of unrelated lengths and one all-pass, about half a second long.
function* roomy(buf, level, loop) {
  const N = buf.length, D = [701, 887, 1021, 1187], g = D.map(d => 10 ** (-3 * d / SR / .55)), line = D.map(d => new Float32Array(d)), low = [0, 0, 0, 0], ap = new Float32Array(263), from = loop ? -2 * SR : 0, wet = new Float32Array(N);
  for (let i = from, m = 0; i < N; i++, m++) { const x = buf[i < 0 ? i + N : i]; let s = 0; for (let q = 0; q < 4; q++) { const l = line[q], c = m % D[q], y = l[c]; low[q] += .45 * (y - low[q]); l[c] = x + low[q] * g[q]; s += q & 1 ? -y : y; } const c = m % 263, y = ap[c], z = s + .5 * y; ap[c] = z; if (i >= 0) wet[i] = y - .5 * z; if ((i & 32767) === 32767) yield; }
  for (let i = 0; i < N; i++) buf[i] += wet[i] * level;
}
const rounded = (buf, drive) => { let top = 0; for (const x of buf) top = Math.max(top, Math.abs(x)); for (let i = 0; i < buf.length; i++) buf[i] = Math.tanh(buf[i] * drive / top); };   // drum peaks bend instead of standing out
function* soften(buf, s, loop) {
  const N = buf.length, kl = 1 - Math.exp(-2 * Math.PI * s.lp / SR), kh = 1 - Math.exp(-2 * Math.PI * 40 / SR); let lo = 0, lo2 = 0, dc = 0;
  const from = loop ? -SR : 0, head = loop ? buf.slice(N - SR) : null;                                                     // a loop warms its filters up on its own last second
  for (let i = from; i < N; i++) { const x = i < 0 ? head[i + SR] : buf[i]; lo += kl * (x - lo); lo2 += kl * (lo - lo2); dc += kh * (lo2 - dc); if (i >= 0) buf[i] = lo2 - dc; if ((i & 65535) === 65535) yield; }
}
function* rendering(name) {
  const s = S[name]; if (!s) throw new Error('no sound called ' + name);
  const loop = !!s.len, ev = s.ev(s.len), gap = s.echo[0];
  const end = loop ? s.len : ev.reduce((m, e) => Math.max(m, e.t + (e.tau ? e.tau * 3 : e.d)), 0) + gap + .22, buf = new Float32Array(Math.round(end * SR));
  if (loop) for (const [f, v, turns, depth] of s.hum || []) yield* voice(buf, {w: 't', t: 0, d: s.len, f: Math.round(f * s.len) / s.len, v, hold: [turns, depth]}, 0, true);
  for (let i = 0; i < ev.length; i++) { yield* voice(buf, ev[i], i, loop); if ((i & 7) === 7) yield; }
  yield* echoes(buf, s.echo, loop); yield* roomy(buf, s.room, loop); if (s.drive) rounded(buf, s.drive);
  if (loop) for (let i = 0; i < s.bed.length; i++) yield* bedInto(buf, s.bed[i], 1237 + 991 * i + name.length);                 // after the room, which would make steady noise ring
  yield* soften(buf, s, loop);
  const N = buf.length; let mean = 0, top = 0;
  if (loop) { for (let i = 0; i < N; i++) mean += buf[i]; mean /= N; for (let i = 0; i < N; i++) buf[i] -= mean; }
  else { const z = SR * .2 | 0; for (let i = 0; i < z; i++) buf[N - 1 - i] *= .5 - .5 * Math.cos(Math.PI * i / z); buf[0] = 0; }   // the last fifth of a second always leaves softly
  for (let i = 0; i < N; i++) top = Math.max(top, Math.abs(buf[i]));
  const g = s.pk / top; for (let i = 0; i < N; i++) buf[i] *= g;
  if (!loop) return buf;
  // Begin the round at a crossing of zero in the first two seconds where the 50 ms before and after are equally loud, so that no note starts on the join.
  const q = SR / 20, sum = new Float64Array(3 * SR + 1), at = i => buf[(i + N) % N]; for (let i = 0; i < 3 * SR; i++) sum[i + 1] = sum[i] + at(i - q) ** 2;
  let cut = 0, least = 9; for (let i = 1; i < 2 * SR; i++) if (at(i) * at(i - 1) <= 0 && Math.abs(at(i)) < s.pk * .01) { const a = sum[i + q] - sum[i], b = sum[i + 2 * q] - sum[i + q], m = Math.abs(a - b) / (a + b + 1e-9); if (m < least) { least = m; cut = i; } }
  const turned = new Float32Array(N); turned.set(buf.subarray(cut)); turned.set(buf.subarray(0, cut), N - cut); return turned;
}
const render = name => { const g = rendering(name); for (;;) { const s = g.next(); if (s.done) return s.value; } };
// The same work in slices of a few milliseconds, so that a long loop never holds up the picture.
const renderSoon = name => new Promise((done, fail) => {
  const g = rendering(name), go = () => { try { const t = Date.now(); for (;;) { const s = g.next(); if (s.done) return done(s.value); if (Date.now() - t > 6) break; } setTimeout(go, 8); } catch (e) { fail(e); } }; go();
});

// ---------------------------------------------------------------- the player
// Room under full scale: chimes and stingers share .7, a loop never gets more than .2. Together at most .9, whatever is asked for, before the master volume.
const ROOM = .7, LOOP_ROOM = .2, LEAD = .01, CUT = .05;
let ac = null, out = null, bed = null, master = .35, on = [], looping = null, wanted = null, ticket = 0, watch = null, last = {};
let cfg = {quietFrom: 22, quietTo: 7, quietMode: 'silent', awake: () => false, gate: () => true, volumes: {}, now: () => new Date()};
const store = new Map();
const clamp = (v, d) => { v = v === undefined || v === null ? d : +v; return v >= 0 ? Math.min(1, v) : d; };
const ready = () => !!ac && ac.state === 'running';
const safely = (f, d) => { try { return f(); } catch { return d; } };
const isQuiet = () => { const h = cfg.now().getHours(), a = cfg.quietFrom, b = cfg.quietTo; return a !== b && (a < b ? h >= a && h < b : h >= a || h < b) && !safely(cfg.awake, false); };
const pack = data => { const b = ac.createBuffer(1, data.length, SR); b.getChannelData(0).set(data); return b; };
const bufferOf = name => { let b = store.get(name); if (!b) { b = pack(render(name)); store.set(name, b); } return b; };
const fade = (v, t, over) => { const g = v.gain.gain; g.cancelScheduledValues(t); g.setValueAtTime(t < v.from ? 0 : v.level * (v.rise ? Math.min(1, (t - v.from) / v.rise) : 1), t); g.linearRampToValueAtTime(0, t + over); safely(() => v.src.stop(t + over + .01)); v.end = t + over; v.cut = true; };
const prune = t => { on = on.filter(v => v.end > t); };

// Call from a tap or key press. Give it the page's own AudioContext, or let it make one. Resolves to true once sound can play.
const unlock = async ctx => {
  try {
    if (ctx && ctx !== ac) { ac = ctx; out = null; store.clear(); on = []; looping = null; }
    if (!ac) { const C = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext); if (!C) return false; ac = new C(); }
    if (!out) { out = ac.createGain(); out.gain.value = master; out.connect(ac.destination); bed = ac.createGain(); bed.gain.value = 1; bed.connect(out); }
    if (ac.state !== 'running') await ac.resume();
    return ready();
  } catch { return false; }
};
// For a page with no sound button of its own: the first tap or key anywhere unlocks.
const unlockOnFirstTap = () => { const go = () => { unlock().then(ok => { if (ok) ['pointerup', 'keydown'].forEach(k => removeEventListener(k, go, true)); }); }; ['pointerup', 'keydown'].forEach(k => addEventListener(k, go, true)); };

// Returns true when the sound starts, false when it does not (locked, unknown, quiet hours, gate shut, or no room beside something more important).
const play = (name, o = {}) => {
  try {
    if (!S[name] || !ready() || !out || (!o.force && !safely(cfg.gate, false))) return false;
    if (S[name].len) return loop(name, o);
    if (!o.force && isQuiet()) { if (cfg.quietMode !== 'soft') return false; if (S[name].group !== 'Night versions') { name = S[name].night; if (!name) return false; } }
    const s = S[name], vol = clamp(o.volume, clamp(cfg.volumes[name], 1)); if (!vol) return false;
    const buffer = bufferOf(name), t = ac.currentTime; prune(t);                                                           // the clock is read after rendering, which can take a moment
    if (last[name] > t - .2 && !o.cut) return false;                                                                      // the same sound twice at once is a fault, not a wish
    let level = s.pk * vol, start = t + LEAD, left = ROOM - on.reduce((n, v) => n + v.peak, 0);
    if (o.cut || (level > left && on.some(v => !v.cut && v.pri < s.pri))) {
      on.filter(v => !v.cut && (o.cut || v.pri < s.pri)).forEach(v => fade(v, t, CUT));
      start = Math.max(start, ...on.filter(v => v.cut).map(v => v.end + LEAD)); left = ROOM - on.filter(v => v.end > start).reduce((n, v) => n + v.peak, 0);
    }
    if (level > left) { if (left < level / 2) return false; level = left; }
    const src = ac.createBufferSource(), gain = ac.createGain(), k = level / s.pk; src.buffer = buffer; gain.gain.setValueAtTime(k, t); src.connect(gain); gain.connect(out); src.start(start);
    const v = {name, src, gain, level: k, peak: level, pri: s.pri, from: start, end: start + buffer.duration, cut: false}; on.push(v); last[name] = t;
    src.onended = () => { safely(() => gain.disconnect()); on = on.filter(x => x !== v); };
    if (looping) { const g = bed.gain; g.cancelScheduledValues(t); g.setTargetAtTime(.4, t, .06); g.setTargetAtTime(1, v.end, .4); }  // the loop steps back while something speaks
    return true;
  } catch { return false; }
};
const endLoop = over => { if (!looping) return; const t = ac.currentTime; fade(looping, t, over); const g = looping.gain; looping.src.onended = () => safely(() => g.disconnect()); looping = null; };
const startLoop = async () => {
  const mine = ++ticket, w = wanted; if (!w || !ready()) return;
  const soft = !w.force && isQuiet(); if (soft && cfg.quietMode !== 'soft') return;
  let buffer; try { buffer = store.get(w.name) || pack(await renderSoon(w.name)); } catch { return; }
  if (mine !== ticket || wanted !== w || !ready()) return;                                                                 // stopped or replaced while it was being made
  for (const n of store.keys()) if (S[n].len && n !== w.name) store.delete(n); store.set(w.name, buffer);                  // one long loop in memory at a time
  const t = ac.currentTime, from = t + (looping ? .45 : LEAD); endLoop(.4);
  const src = ac.createBufferSource(), gain = ac.createGain(), level = Math.min(1, LOOP_ROOM / S[w.name].pk) * w.volume * (soft ? .4 : 1); src.buffer = buffer; src.loop = true;
  gain.gain.setValueAtTime(0, t); gain.gain.setValueAtTime(0, from); gain.gain.linearRampToValueAtTime(level, from + 1.2); src.connect(gain); gain.connect(bed); src.start(from);
  looping = {name: w.name, src, gain, level, from, rise: 1.2, soft};
};
// Every half minute: a loop goes silent when the quiet hours or the gate say so, and comes back after them.
const tend = () => { if (!wanted) return; if (!ready()) return; const shut = !wanted.force && (!safely(cfg.gate, false) || (isQuiet() && cfg.quietMode !== 'soft')); if (shut) { ticket++; endLoop(1); } else if (!looping || looping.soft !== (!wanted.force && isQuiet())) startLoop(); };
const loop = (name, o = {}) => {
  if (!S[name] || !S[name].len || !ready() || !out || (!o.force && !safely(cfg.gate, false))) return false;
  if (!o.force && isQuiet() && cfg.quietMode !== 'soft') return false;
  wanted = {name, volume: clamp(o.volume, clamp(cfg.volumes[name], 1)), force: !!o.force}; startLoop();
  if (!watch && typeof setInterval === 'function') { watch = setInterval(tend, 30000); watch.unref?.(); }
  return true;
};
// stop() ends everything. stop('rain-room') ends that one.
const stop = name => {
  if (!name || (wanted && wanted.name === name)) { wanted = null; ticket++; if (watch) { clearInterval(watch); watch = null; } if (ac && looping) endLoop(.15); }
  if (ac) { const t = ac.currentTime; prune(t); on.forEach(v => { if (!v.cut && (!name || v.name === name)) fade(v, t, CUT); }); }
};
const setMaster = v => { master = clamp(v, master); if (out) { const t = ac.currentTime; out.gain.cancelScheduledValues(t); out.gain.setTargetAtTime(master, t, .02); } return master; };
// setQuietHours(22, 7, 'silent' | 'soft' | 'off'). Equal hours, or 'off', means never quiet.
const setQuietHours = (from, to, mode = cfg.quietMode) => { if (mode === 'off') { from = to = 0; } else if (mode === 'soft' || mode === 'silent') cfg.quietMode = mode; const h = x => ((+x | 0) % 24 + 24) % 24; cfg.quietFrom = h(from); cfg.quietTo = h(to); tend(); };
const configure = o => { for (const k of ['awake', 'gate', 'now']) if (typeof o[k] === 'function') cfg[k] = o[k]; if (o.volumes) cfg.volumes = Object.assign({}, o.volumes); if (o.master !== undefined) setMaster(o.master); };
const list = () => Object.values(S).map(({name, group, about, pri, aim, pk, len, night}) => ({name, group, about, priority: pri, aim, peak: pk, loop: !!len, night: night || null}));
const state = () => ({unlocked: ready(), quiet: isQuiet(), quietMode: cfg.quietMode, master, playing: on.filter(v => !v.cut).map(v => v.name), loop: looping ? looping.name : null, wanted: wanted ? wanted.name : null});
return {SR, list, render, renderSoon, unlock, unlockOnFirstTap, play, loop, stop, setMaster, setQuietHours, configure, state, isQuiet, notes: name => S[name].ev(S[name].len)};
});
