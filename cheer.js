// Score celebrations for the mini display (the contract is in CHEER.md): watches the Chicago games, and when one of the teams scores or wins, starts its
// celebration in the picture with the team's song over it in YouTube's own player, or an 8-bit tune from the program when no video can play.
// Nothing here may ever stop the page: every way in from outside goes through safe().
(() => {
// The links the display ships with, as team number: {s: scoring link, w: winning link}. Filled in by the organizer; whatever is typed in the settings wins over it.
// Teams: 0 Bears, 1 Blackhawks, 2 Bulls (they only win), 3 Cubs, 4 White Sox.
const DEFAULTS = {
  0: {s: 'https://youtu.be/vjqCCOuzpFQ', w: 'https://youtu.be/vjqCCOuzpFQ'},   // "Bear Down, Chicago Bears" (the label's own upload)
  1: {s: 'https://youtu.be/sEXHeTcxQy4', w: 'https://youtu.be/sEXHeTcxQy4'},   // The Fratellis, "Chelsea Dagger" (the band's channel)
  2: {w: 'https://youtu.be/OkC_oi0ksuw'},                                       // The Alan Parsons Project, "Sirius" (the band's channel)
  3: {w: 'https://youtu.be/UxZVuBzFVyI'},                                       // Steve Goodman, "Go Cubs Go" (the label's own upload); a home run plays the 8-bit tune
  4: {s: 'https://youtu.be/x3YWJjOKnn0', w: 'https://youtu.be/FRlTjErEDPQ'}};  // "Let's Go, Go-Go White Sox" (the team's channel); Steam, "Na Na Hey Hey Kiss Him Goodbye" (the label's own upload)

const GOAL = 0, TOUCHDOWN = 1, HOMER = 2, WIN = 3, CHEER = 22;
const TEAMS = [  // l: league, a: ESPN's short names for the team, k: the score worth celebrating, then the made-up words "Try it" uses
  {n: 'Bears', l: 'nfl', a: ['CHI'], k: TOUCHDOWN, song: 'Touchdown song', who: 'NOWAK', line: 'GB 10  CHI 17'},
  {n: 'Blackhawks', l: 'nhl', a: ['CHI'], k: GOAL, song: 'Goal song', who: 'KOWALSKI', line: 'STL 1  CHI 3'},
  {n: 'Bulls', l: 'nba', a: ['CHI'], line: 'DET 98  CHI 104'},
  {n: 'Cubs', l: 'mlb', a: ['CHC'], k: HOMER, song: 'Home run song', who: 'MURPHY', line: 'STL 2  CHC 5'},
  {n: 'White Sox', l: 'mlb', a: ['CHW', 'CWS'], k: HOMER, song: 'Home run song', who: 'RAMIREZ', line: 'DET 3  CHW 4'}];
const FEED = {nfl: 5, nba: 6, nhl: 7, mlb: 8}, SPORT = {nfl: 'football/nfl', nhl: 'hockey/nhl', mlb: 'baseball/mlb'};
const PICTURE = 14, PATIENCE = 6, FIRST = 12, WAITING = 3;  // seconds of picture without a video, seconds a video gets to start (in a player that is there, and in a new one), celebrations that may wait
const GAP = 6e5;     // a game not seen for ten minutes (the network was out, the tablet slept) starts over from a new baseline: old news is not celebrated
const SETTLE = 6e4;  // a score that went down must stay down this long to be believed: ESPN's copies are not all equally fresh
const STALE = 3e5;   // a celebration that could not be shown for five minutes (the page was paused or hidden) is dropped

let api = null, M = null, on = true, last = null, tuneText = null;
const safe = (f, or) => (...a) => { try { return f(...a) } catch { return or } };
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v) } catch { return null } };
const apart = (a, b) => Math.abs(a - b);  // clocks get corrected, so a time may lie a little in the future
const sound = safe(() => api.audio() || null, null);

// ---- the links and clip lengths, as the person left them
let saved = {};
const parse = text => {  // any usual YouTube link, or a bare id, to {id, at}; null when there is no video in it
  const s = String(text ?? '').trim(); let id = '', rest = '';
  const bare = /^([\w-]{11})(?:[?&#](.*))?$/.exec(s);
  if (bare) { id = bare[1]; rest = bare[2] || '' }
  else {
    let u; try { u = new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s) } catch { return null }
    const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, ''), part = u.pathname.split('/').filter(Boolean);
    if (host === 'youtu.be') id = part[0];
    else if (host === 'youtube.com' || host === 'youtube-nocookie.com') id = /^(embed|shorts|live|v|e)$/.test(part[0]) ? part[1] : u.searchParams.get('v');
    rest = u.search.slice(1) + '&' + u.hash.slice(1);
  }
  if (!/^[\w-]{11}$/.test(id || '')) return null;
  const q = new URLSearchParams(rest), t = q.get('t') || q.get('start') || q.get('time_continue') || '';
  const w = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(t), c = /^(?:(\d+):)?(\d+):(\d+)$/.exec(t), p = w || c;
  return {id, at: p ? (+p[1] || 0) * 3600 + (+p[2] || 0) * 60 + (+p[3] || 0) : 0};
};
const link = (t, k) => { const f = k === WIN ? 'w' : 's', v = saved[t]?.[f] ?? DEFAULTS[t]?.[f]; return typeof v === 'string' ? v : '' };
const clip = t => { const c = Math.round(+saved[t]?.c); return c ? Math.min(60, Math.max(10, c)) : 30 };

// ---- the tune: "T150 E5 G5/2 C6*2 R | C3*2 G3*2" (see tune in core/gfx.hpp), one oscillator for each voice
const STEP = {C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2};
const notes = text => {
  const head = /^\s*T(\d{2,3})\s/.exec(text); if (!head) return null;
  const beat = 60 / Math.max(40, +head[1]), voices = [];
  for (const v of text.slice(head[0].length).split('|').slice(0, 2)) {
    const list = []; let at = 0;
    for (const n of v.split(/\s+/).filter(Boolean)) {
      const m = /^(?:R|([A-G])(#?)([2-7]))(?:([/*])(\d{1,2}))?$/.exec(n); if (!m) return null;
      const by = +m[5] || 1, len = beat * (m[4] === '/' ? 1 / by : by); if (at + len > 30) break;
      if (m[1]) list.push([440 * 2 ** ((STEP[m[1]] + (m[2] ? 1 : 0)) / 12 + (+m[3] - 4)), at, len]);
      at += len;
    }
    voices.push({list, len: at});
  }
  return voices;
};
let playing = null;
const hush = safe(() => {
  const p = playing; playing = null; if (!p) return;
  const t = p.ac.currentTime; p.out.gain.setValueAtTime(1, t); p.out.gain.linearRampToValueAtTime(0, t + .15);
  setTimeout(safe(() => { p.out.disconnect(); p.osc.forEach(o => o.stop()) }), 250);  // cut off even if the sound was asleep, so nothing plays later
});
const play = safe(text => {
  const ac = sound(), voices = ac && notes(text); if (!voices) return;
  hush(); ac.resume?.()?.catch?.(() => {}); tuneText = text;
  const out = ac.createGain(), osc = [], t0 = ac.currentTime + .06; out.connect(ac.destination); playing = {ac, out, osc};
  voices.forEach((v, i) => {
    if (!v.list.length) return;
    const o = ac.createOscillator(), g = ac.createGain(), vol = i ? .11 : .055; o.type = i ? 'triangle' : 'square'; g.gain.setValueAtTime(.0001, ac.currentTime);
    for (const [f, at, len] of v.list) {
      const t = t0 + at; o.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + .008); g.gain.exponentialRampToValueAtTime(.0001, t + Math.max(.03, len * .92));
    }
    o.connect(g).connect(out); o.start(t0); o.stop(t0 + v.len + .1); osc.push(o);
  });
});
// The program's tune. Read here rather than with api.word, which stops at 400 characters: a long tune would lose its second voice.
const asked = () => {
  const p = M.tune_(); if (!p) return null;
  const u = new Uint8Array(M.memory.buffer, p, Math.min(4000, M.memory.buffer.byteLength - p)), e = u.indexOf(0);
  return e < 0 ? null : new TextDecoder().decode(u.slice(0, e));
};

// ---- the video: YouTube's embedded player, exactly over its place in the picture. One player is made the first time a song is wanted, and kept:
// a phone or tablet lets a video start by itself only in a player that the person has started by hand once, and a player that is there starts sooner.
let loading = null, tube = null;  // tube: {box, note, player, ready, want, key, refused, state}
const youtube = () => loading = loading || new Promise((done, fail) => {
  if (window.YT?.Player) return done();
  if (window.YT) window.YT = undefined;  // a first try that stopped half way would make YouTube's script do nothing the second time
  const s = document.createElement('script'); window.onYouTubeIframeAPIReady = () => done();
  s.src = 'https://www.youtube.com/iframe_api'; s.onerror = () => { s.remove(); fail(new Error('YouTube could not be reached')) }; document.head.append(s);
});
const WHY = {2: 'the link is not right', 5: 'the player failed', 100: 'the video is gone or private', 101: 'its owner does not let other pages play it', 150: 'its owner does not let other pages play it', 153: 'YouTube wants the page on its real address'};
const NOTE = {'-1': 'If the song does not start, tap the video', 5: 'If the song does not start, tap the video', 3: 'Loading the song', 2: 'Paused. Tap the video'};
const STATE = {'-1': 'waiting for a tap on the video', 5: 'waiting for a tap on the video', 3: 'still loading the song', 2: 'paused', 0: 'at the end of the video'};
const caption = () => {  // "Try it" says on the video itself what it is waiting for; a playing video has nothing over it
  if (!tube) return; const a = active, t = a?.video && a.trial && tube.state !== 1 ? (tube.ready ? NOTE[tube.state] || NOTE[-1] : 'Loading YouTube') : '';
  if (tube.note.textContent !== t) { tube.note.textContent = t; tube.note.style.display = t ? 'block' : 'none' }
};
const REFUSED = 'this browser wants the first video started by hand: press Try it and tap the video once';
const layout = () => {
  const c = api.screen, r = c.getBoundingClientRect(), x = r.width / c.width, y = r.height / c.height, b = tube.box;  // one dot, across and down
  const at = [r.left + 20 * x, r.top + 100 * y, 200 * x, 112 * y].map(n => n.toFixed(2) + 'px'), key = at.join();
  if (tube.key !== key) { tube.key = key; [b.style.left, b.style.top, b.style.width, b.style.height] = at }
};
const show = yes => {  // the waiting player stays in the page, unseen and silent
  if (!tube) return; const b = tube.box;
  b.id = yes ? 'cheervideo' : 'cheeridle'; b.style.opacity = yes ? 1 : 0; b.style.pointerEvents = yes ? 'auto' : 'none';
  if (yes) layout(); else try { tube.player?.stopVideo?.() } catch {}
  caption();
};
const scrap = () => { const t = tube; tube = null; if (!t) return; try { t.player?.destroy?.() } catch {} t.box.remove() };
const unvideo = safe(a => {
  const v = a.video; a.video = null; if (!v) return;
  if (a.trial && !v.on) say('The video did not start. The player was ' + (tube?.ready ? STATE[tube.state] || 'not answering' : 'still loading YouTube') + '.');
  clearTimeout(v.timer); show(false);
});
const giveUp = (a, why) => {  // no video after all: the picture fills its middle, and the tune plays
  if (a !== active || !a.video) return;
  if (!window.YT?.Player) loading = null;  // YouTube's script never came: ask for it afresh next time
  unvideo(a); a.v = 0; feed(a); say('The video did not play (' + why + '), so this was the tune instead.');
  if (a.tune) play(a.tune);
  clearTimeout(a.timer); a.timer = setTimeout(() => finish(a), PICTURE * 1e3);
};
const slow = (a, refused) => {  // the video has not started
  const v = a.video; if (a !== active || !v || v.on) return;
  if (a.trial && tube) {  // "Try it": the player stays up, so that it can be started by hand, which is what a phone or tablet asks for once
    if (!tube.ready) { v.timer = setTimeout(() => slow(a), 2000); return }
    if (!v.asked) { v.asked = true; say('Tap the play button on the video once. After that the songs should start by themselves, until this page is loaded again.') }
    return;
  }
  if (tube?.ready) tube.refused = true;  // no use waiting next time: until a tap in "Try it", scores get the tune at once
  giveUp(a, refused || tube?.ready ? REFUSED : 'it had not started after ' + FIRST + ' seconds');
};
const began = safe(e => {  // the player says what it is doing; it only matters to the celebration that is showing it
  if (tube) tube.state = e.data; caption();
  const a = active, v = a?.video; if (!v) return;
  if (e.data === 1 && !v.on) {
    v.on = true; tube.refused = false; clearTimeout(v.timer); say('');
    if (v.asked) { M.cheer_(clip(a.t) + 2); clearTimeout(a.timer); a.timer = setTimeout(() => finish(a), (clip(a.t) + 5) * 1e3) }  // started late, by hand: the picture starts over with it
    v.timer = setTimeout(() => finish(a), clip(a.t) * 1e3);
  } else if (e.data === 0 && v.on) finish(a);  // a video shorter than its clip
});
const video = (a, want) => {
  const v = a.video = {on: false, asked: false, timer: 0};
  if (tube) {
    show(true); v.timer = setTimeout(() => slow(a), (tube.ready ? PATIENCE : FIRST) * 1e3);
    if (tube.ready) { tube.state = -1; tube.player.loadVideoById({videoId: want.id, startSeconds: want.at}) } else tube.want = want;
    caption(); return;
  }
  const box = document.createElement('div'), spot = document.createElement('div'), note = document.createElement('div'), mine = tube = {box, note, player: null, ready: false, want: null, key: '', refused: false, state: -1};
  note.style.cssText = 'display:none;position:absolute;z-index:1;left:0;right:0;bottom:0;padding:.35em .5em;background:rgba(0,0,0,.82);color:#fff;font:600 clamp(11px,3.4vw,17px)/1.2 system-ui,sans-serif;text-align:center;pointer-events:none';
  box.style.cssText = 'position:fixed;z-index:9;overflow:hidden;background:#000'; box.append(spot, note); document.body.append(box); show(true);
  v.timer = setTimeout(() => slow(a), FIRST * 1e3);
  youtube().then(safe(() => {
    if (tube !== mine) return;
    mine.player = new YT.Player(spot, {width: '100%', height: '100%', videoId: want.id,
      playerVars: {autoplay: 1, start: want.at, controls: 0, playsinline: 1, rel: 0, ...(/^http/.test(location.protocol) ? {origin: location.origin} : {})},
      events: {
        onReady: safe(e => {
          if (tube !== mine) return; mine.ready = true; caption(); const w = mine.want, now = active?.video; mine.want = null;
          if (!now) return show(false);  // the celebration it was made for is over
          clearTimeout(now.timer); now.timer = setTimeout(() => slow(active), PATIENCE * 1e3);
          if (w) e.target.loadVideoById({videoId: w.id, startSeconds: w.at}); else e.target.playVideo();
        }),
        onStateChange: began,
        onError: safe(e => { if (active?.video) giveUp(active, WHY[e.data] || 'error ' + e.data) }),
        onAutoplayBlocked: safe(() => { if (active?.video) slow(active, true) })}});
  })).catch(safe(e => { loading = null; if (tube === mine) scrap(); if (active?.video) giveUp(active, e.message) }));
};

// ---- celebrating: one at a time, a few may wait. Waiting ones start from frame(), so nothing starts while the picture stands still.
let active = null, waiting = [], drawn = 0;
const feed = a => { last = {t: a.t, k: a.k, who: a.who, line: a.line, v: a.v}; return api.give(CHEER, new TextEncoder().encode(JSON.stringify(last))) };
const finish = safe(a => {
  if (!a || a !== active) return;
  active = null; clearTimeout(a.timer); unvideo(a); hush(); M.cheer_(0);
});
const awakeHours = () => new Date().getHours() >= 7;  // seven in the morning to midnight
const start = safe(a => {
  const loud = sound() && (a.trial || awakeHours()), wish = loud ? parse(link(a.t, a.k)) : null, held = wish && tube?.refused && !a.trial;
  const want = held ? null : wish, secs = want ? clip(a.t) + 2 : PICTURE;  // held: this browser has refused to start a video by itself, so the tune at once
  if (held) say('The video did not play (' + REFUSED + '), so this was the tune instead.');
  a.v = want ? 1 : 0; a.mute = !loud; M.tune_(); if (!feed(a)) return;
  active = a; tuneText = null; M.cheer_(secs);
  a.timer = setTimeout(() => finish(a), (secs + 3) * 1e3);  // the picture ends by itself; this is for a page too slow, or paused, to get there
  if (want) try { video(a, want) } catch { giveUp(a, 'the player failed') }
});
const frame = safe(() => {
  if (!M) return; drawn = Date.now();
  if (!active) { while (on && waiting.length && !active) { const a = waiting.shift(); if (apart(drawn, a.at) < STALE) start(a) } return }
  const a = active; if (!M.cheering_()) return finish(a);
  if (!a.mute && !sound()) { a.mute = true; hush(); if (a.video) { unvideo(a); a.v = 0; feed(a) } }  // Sound was switched off half way
  if (!a.tune && (a.tune = asked()) && !a.video && !a.mute) play(a.tune);
  if (a.video && tube) layout();
});
const push = a => {
  if (!on || !M) return; a.at = Date.now();
  if (waiting.length >= WAITING) { if (a.k !== WIN) return; const i = waiting.findIndex(w => w.k !== WIN); if (i < 0) return; waiting.splice(i, 1) }  // a win takes a score's place
  waiting.push(a);
};

// ---- watching the games
let games = new Map(); const reading = {};
const text = new TextDecoder();
const get = async (url, ms) => {
  const c = window.AbortController ? new AbortController() : null; let timer;
  const late = new Promise((_, no) => timer = setTimeout(() => { no(new Error('late')); c?.abort() }, ms));
  try { return await Promise.race([late, (async () => { const r = await fetch(url, {cache: 'no-store', signal: c?.signal}); if (!r.ok) throw new Error(r.status); return new Uint8Array(await r.arrayBuffer()) })()]) } finally { clearTimeout(timer) }
};
const summary = async (g, ms) => JSON.parse(text.decode(await get('https://site.api.espn.com/apis/site/v2/sports/' + SPORT[TEAMS[g.t].l] + '/summary?event=' + encodeURIComponent(g.id), ms)));
const num = s => { const n = parseInt(s, 10); return n >= 0 ? n : null };
const caps = s => String(s || '').replace(/[øØ]/g, 'o').replace(/[łŁ]/g, 'l').normalize('NFD').replace(/[^\w .'-]/g, '').replace(/\s+/g, ' ').trim().toUpperCase().slice(0, 19).trim();
const family = s => { const w = String(s || '').trim().split(/\s+/); while (w.length > 1 && /^(jr|sr|ii|iii|iv|v)\.?$/i.test(w[w.length - 1])) w.pop(); return caps(w.slice(w.length > 1 ? 1 : 0).join(' ')) };
// this team's scoring plays that took its score past `from`, oldest first: an older play that a late or slow summary still ends with never passes for the new one
const since = (g, plays, from) => (Array.isArray(plays) ? plays : []).filter(p => p && String(p.team?.id) === g.team && num(g.home ? p.homeScore : p.awayScore) > from);
const scorer = async (g, from) => {
  try {
    const d = await summary(g, 5000), hockey = TEAMS[g.t].k === GOAL;
    const p = since(g, hockey ? d.plays : d.scoringPlays, from).filter(p => hockey ? p.type?.text === 'Goal' : !/field goal|safety/i.test(p.type?.text || '')).pop(); if (!p) return '';
    if (hockey) return family(p.participants?.[0]?.athlete?.shortName);
    const name = /^(\D+?)\s+\d/.exec(p.text || '')?.[1] || ''; return name.split(/\s+/).length > 4 ? '' : family(name);
  } catch { return '' }
};
const current = g => on && games.get(g.key) === g && !g.won;
const scored = async (g, from) => { const line = g.line, who = await scorer(g, from); if (current(g)) push({t: g.t, k: TEAMS[g.t].k, who, line}) };
// Baseball: did a home run bring the runs? The summary can be behind the scoreboard, so it is read again at the next few looks until it accounts for them.
const homer = async g => {
  const o = g.owed; if (!o || g.busy) return; g.busy = true; o.tries++;
  try {
    const plays = since(g, (await summary(g, 8000)).plays, o.from).filter(p => p.scoringPlay !== false);
    const hits = plays.filter(p => !g.seen.has(p.id ?? p.text) && /homered|home run|grand slam/i.test(p.text || '')); hits.forEach(p => g.seen.add(p.id ?? p.text));
    if (current(g) && hits.length) { const s = hits[hits.length - 1].text, m = /^(.*?)\s+(?:homered|hits? |home run|grand slam)/i.exec(s)?.[1]; push({t: g.t, k: HOMER, who: caps((m && m.split(/\s+/).length < 4 ? m : s.trim().split(/\s+/)[0]).replace(/^[A-Z]\.\s*/, '')), line: g.line}) }
    if (plays.some(p => num(g.home ? p.homeScore : p.awayScore) >= o.to) && g.owed === o) g.owed = null;
  } catch {} finally { g.busy = false; if (g.owed === o && o.tries >= 8) g.owed = null }
};
const look = (t, ev, now) => {
  const T = TEAMS[t], comp = ev.competitions?.[0], cs = comp?.competitors; if (!Array.isArray(cs) || cs.length !== 2 || !/^\w+$/.test(ev.id)) return;
  const me = cs.find(c => T.a.includes(c?.team?.abbreviation)); if (!me) return;
  const them = cs.find(c => c !== me), type = (ev.status || comp.status)?.type, st = type?.state; if (!['pre', 'in', 'post'].includes(st)) return;
  const mine = num(me.score) ?? (st === 'pre' ? 0 : null), theirs = num(them?.score) ?? (st === 'pre' ? 0 : null); if (mine === null || theirs === null) return;
  const key = t + ':' + ev.id; let g = games.get(key);
  if (!g) { games.set(key, {key, t, id: String(ev.id), at: now, st, mark: mine, was: st === 'in', won: st === 'post', low: 0, over: 0, owed: null, busy: false, seen: new Set()}); return }
  const home = me.homeAway === 'home', side = c => String(c.team?.abbreviation || '').toUpperCase().slice(0, 4) + ' ' + num(c.score);
  g.at = now; g.st = st; g.home = home; g.team = String(me.team.id); g.line = (home ? side(them) + '  ' + side(me) : side(me) + '  ' + side(them)).slice(0, 19);
  if (st === 'in') g.was = true; if (st === 'pre' || g.won) return;
  const from = g.mark, up = mine - from;
  if (up >= 0) { g.mark = mine; g.low = 0 } else if (!g.low) g.low = now; else if (apart(now, g.low) >= SETTLE) { g.mark = mine; g.low = 0; g.owed = null }
  if (st === 'post') {
    g.over = g.over || now;
    if (g.was && mine > theirs) { if (type.completed !== false && apart(now, g.over) < GAP) { g.won = true; g.owed = null; push({t, k: WIN, who: '', line: g.line}) } return }
  }
  if (up > 0 && T.k === HOMER) g.owed = {from: g.owed ? g.owed.from : from, to: mine, tries: 0};
  if (up > 0 && T.k === GOAL || up >= 6 && T.k === TOUCHDOWN) scored(g, from);
  if (g.owed) homer(g);
};
const board = safe((league, bytes) => {
  if (!M || !on || !api.live()) return;
  const events = JSON.parse(text.decode(bytes))?.events, now = Date.now(); if (!Array.isArray(events)) return;
  games.forEach((g, k) => { if (apart(now, g.at) > GAP) games.delete(k) });
  TEAMS.forEach((T, t) => { if (T.l === league) events.forEach(safe(ev => look(t, ev, now))) });
});
// while a Chicago game is on, its league's scoreboard is read every 20 seconds
const tick = safe(() => {
  if (!on || !api.live()) return; const now = Date.now(), busy = new Set();
  games.forEach(g => { if (g.st === 'in' && apart(now, g.at) < GAP) busy.add(TEAMS[g.t].l) });
  busy.forEach(l => { if (apart(now, reading[l] || 0) < 19500) return; reading[l] = now; const u = api.word(M.url_(FEED[l])); if (u) get(u, 15000).then(b => board(l, b)).catch(() => {}) });
});

// ---- settings
let say = () => {};
const stop = () => { waiting = []; games = new Map(); finish(active) };
const make = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e };
const settings = box => {
  const style = make('style', {textContent: '#cheervideo iframe{display:block;border:0}#cheers fieldset{border:2px solid var(--line);border-radius:12px;margin:10px 0 0;padding:4px 12px 12px}#cheers legend{font-weight:600;padding:0 6px}#cheers label{margin-top:8px;font-size:14px}#cheers input{display:block;width:100%;font:inherit;font-size:16px;font-weight:400;color:inherit;min-height:44px;border:2px solid var(--line);background:var(--card);border-radius:12px;padding:6px 12px}#cheers input[type=number]{width:110px}#cheers input[aria-invalid=true]{border-color:var(--hot)}#cheers .row{align-items:end;margin-top:0}#cheers button:disabled{opacity:.5;cursor:default}'});
  const sw = make('button', {textContent: 'Celebrate scores and wins'}), hint = make('p', {className: 'hint'}), news = make('p', {className: 'hint'}), tries = [], turn = {};
  news.setAttribute('role', 'status'); say = t => { news.textContent = t };
  hint.textContent = 'When the Bears score a touchdown, the Blackhawks a goal, or the Cubs or White Sox hit a home run, and when any of them or the Bulls win, the picture stops for a celebration. With Sound on, the team\'s song plays over it in a YouTube player from 7 AM to midnight. Paste a YouTube link for each; a start time in the link counts. With no link, or when a video will not start, a short tune plays instead. An iPhone or iPad wants the first video after the page loads started by hand: press Try it and tap the play button on the video once, and later songs should start by themselves.';
  const press = () => { sw.setAttribute('aria-pressed', on); tries.forEach(b => b.disabled = !on) };
  sw.onclick = safe(() => { on = !on; store('cheer', on ? '1' : '0'); press(); say(''); if (!on) stop() });
  const keep = (t, f, v) => { saved[t] = {...saved[t], [f]: v}; store('cheers', JSON.stringify(saved)) };
  const sets = TEAMS.map((T, t) => {
    const field = (label, f) => {
      const i = make('input', {type: 'text', inputMode: 'url', autocomplete: 'off', spellcheck: false, placeholder: 'YouTube link', value: link(t, f === 'w' ? WIN : T.k)}); i.dataset.cheer = t + f;
      i.oninput = safe(() => { keep(t, f, i.value.trim()); i.removeAttribute('aria-invalid') });
      i.onchange = safe(() => { const bad = i.value.trim() && !parse(i.value); if (bad) i.setAttribute('aria-invalid', 'true'); say(bad ? 'That link for the ' + T.n + ' does not look like a YouTube video.' : '') });
      return make('label', {}, label, i);
    };
    const len = make('input', {type: 'number', min: 10, max: 60, step: 1, inputMode: 'numeric', value: clip(t)}); len.dataset.cheer = t + 'c';
    len.oninput = safe(() => { if (+len.value >= 10 && +len.value <= 60) keep(t, 'c', Math.round(+len.value)) }); len.onchange = safe(() => { if (len.value) keep(t, 'c', Math.min(60, Math.max(10, Math.round(+len.value) || 30))); len.value = clip(t) });
    const go = make('button', {textContent: 'Try it'}); go.dataset.cheer = t + 't'; go.setAttribute('aria-label', 'Try the ' + T.n + ' celebration'); tries.push(go);
    go.onclick = safe(() => {  // at once, in the tap itself: some browsers only allow a video to start there. Score and win take turns.
      if (!on) return; if (apart(Date.now(), drawn) > 2000) return say('The picture is paused. Press Play first.');
      const win = T.k === undefined || turn[t]; turn[t] = !win; finish(active); say(sound() ? '' : 'Sound is off, so this is the picture only. Tap Sound to hear the song.');
      start({t, k: win ? WIN : T.k, who: win ? '' : T.who, line: T.line, trial: true});
    });
    return make('fieldset', {}, make('legend', {textContent: T.n}), ...(T.k === undefined ? [] : [field(T.song, 's')]), field('Winning song', 'w'), make('div', {className: 'row'}, make('label', {}, 'Seconds to play', len), go));
  });
  box.append(style, make('div', {className: 'row'}, sw), hint, news, ...sets, make('p', {className: 'hint', textContent: 'Try it shows the score and the win in turn, with made-up names.'})); press();
};

window.Cheers = {
  init: safe(a => {
    if (typeof a.M.cheer_ !== 'function' || typeof a.M.cheering_ !== 'function' || typeof a.M.tune_ !== 'function') return;
    api = a; on = store('cheer') !== '0';
    try { const s = JSON.parse(store('cheers') || '{}'); if (s && typeof s === 'object' && !Array.isArray(s)) saved = s } catch {}
    safe(settings)(a.box); M = a.M; setInterval(tick, 5000);
  }),
  board, frame,
  link: safe(parse, null),  // what a typed link means, for the tests
  state: () => ({on, active: !!active, waiting: waiting.length, last, video: !!active?.video, tune: tuneText}),
};
})();
