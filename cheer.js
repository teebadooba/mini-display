// Score celebrations for the mini display (the contract is in CHEER.md): watches the Chicago games, and when one of the teams scores or wins, starts its
// celebration in the picture with the team's song over it in YouTube's own player, or an 8-bit tune from the program when no video can play.
// Nothing here may ever stop the page: every way in from outside goes through safe().
(() => {
// The songs the display ships with, as team number: {s: scoring song, w: winning song}; whatever is typed in the settings wins over it.
// A song is {id: Apple's number for it, n: title, by: artist, u: the address of its 30-second preview when this was written, at: its page}, or {q: words to look it up by}.
// Teams: 0 Bears, 1 Blackhawks, 2 Bulls (they only win), 3 Cubs and 4 White Sox (a home run plays the 8-bit tune).
const SONG = {
  bears: {id: 1452664724, n: "Bear Down Chicago Bears", by: "Chicago Symphony Chorus, Chicago Symphony Orchestra & Sir Georg Solti", u: "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/86/2b/6a/862b6a75-19c6-87e1-9fce-7c2508d48ba0/mzaf_2119637975274768364.plus.aac.p.m4a", at: "https://music.apple.com/us/album/bear-down-chicago-bears/1452664430?i=1452664724"},
  hawks: {id: 1440665911, n: "Chelsea Dagger", by: "The Fratellis", u: "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/a4/67/8d/a4678d04-4125-1063-8f19-56e2b89be514/mzaf_18100635507020859706.plus.aac.p.m4a", at: "https://music.apple.com/us/album/chelsea-dagger/1440665897?i=1440665911"},
  bulls: {id: 1205670757, n: "Sirius", by: "The Alan Parsons Project", u: "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/00/b0/6e/00b06e73-eb20-cf42-9b67-3fc681ef2d6c/mzaf_7342564557588261005.plus.aac.p.m4a", at: "https://music.apple.com/us/album/sirius/1205670750?i=1205670757"},
  cubs: {id: 1220221656, n: "Go Cubs Go", by: "Steve Goodman", u: "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/17/79/f0/1779f0c6-7ecd-5de8-49e7-8f9735f8829a/mzaf_11599642650299611440.plus.aac.p.m4a", at: "https://music.apple.com/us/album/go-cubs-go/1220221641?i=1220221656"},
  soxwin: {id: 1434901987, n: "Na Na Hey Hey Kiss Him Goodbye", by: "Steam", u: "https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview221/v4/f7/2d/b2/f72db2cb-ce45-418d-7ff2-ca95d28c6e37/mzaf_10829331557726212152.plus.aac.p.m4a", at: "https://music.apple.com/us/album/na-na-hey-hey-kiss-him-goodbye/1434901719?i=1434901987"}};
const DEFAULTS = {0: {s: SONG.bears, w: SONG.bears}, 1: {s: SONG.hawks, w: SONG.hawks}, 2: {w: SONG.bulls}, 3: {w: SONG.cubs}, 4: {w: SONG.soxwin}};  // a White Sox home run plays the 8-bit tune: their own fight song is not in Apple's catalogue

const GOAL = 0, TOUCHDOWN = 1, HOMER = 2, WIN = 3, CHEER = 22;
const TEAMS = [  // l: league, a: ESPN's short names for the team, k: the score worth celebrating, then the made-up words "Try it" uses
  {n: 'Bears', l: 'nfl', a: ['CHI'], k: TOUCHDOWN, song: 'Touchdown song', who: 'NOWAK', line: 'GB 10  CHI 17'},
  {n: 'Blackhawks', l: 'nhl', a: ['CHI'], k: GOAL, song: 'Goal song', who: 'KOWALSKI', line: 'STL 1  CHI 3'},
  {n: 'Bulls', l: 'nba', a: ['CHI'], line: 'DET 98  CHI 104'},
  {n: 'Cubs', l: 'mlb', a: ['CHC'], k: HOMER, song: 'Home run song', who: 'MURPHY', line: 'STL 2  CHC 5'},
  {n: 'White Sox', l: 'mlb', a: ['CHW', 'CWS'], k: HOMER, song: 'Home run song', who: 'RAMIREZ', line: 'DET 3  CHW 4'}];
const FEED = {nfl: 5, nba: 6, nhl: 7, mlb: 8}, SPORT = {nfl: 'football/nfl', nhl: 'hockey/nhl', mlb: 'baseball/mlb'};
const PICTURE = 14, PATIENCE = 6, FIRST = 12, WAITING = 3, PREVIEW = 30, DAY = 864e5;  // seconds of picture without a video, seconds a video gets to start (in a player that is there, and in a new one), celebrations that may wait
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
// What a team's box holds: the words the person typed, or the song the display ships with, or nothing. A YouTube link means a video, other words a song to look up.
const wish = (t, k) => { const f = k === WIN ? 'w' : 's', v = saved[t]?.[f]; return typeof v === 'string' ? v.trim() : DEFAULTS[t]?.[f] || '' };
const choice = (t, k) => { const w = wish(t, k); if (!w) return null; if (typeof w === 'object') return {song: w}; const v = parse(w); return v ? {video: v} : {song: {q: w}} };
const clip = t => { const c = Math.round(+saved[t]?.c); return c ? Math.min(60, Math.max(10, c)) : 30 };

// ---- the songs: 30-second previews from Apple's public catalogue, found by number or by words and remembered for a day.
// They play in one audio element of the page's own, started once in the Sound tap: that is what lets a phone or tablet play them later by itself.
const APPLE = 'https://itunes.apple.com/';
let book = {}, deck = null, asking = false, again = false, shown = () => {};
const key = s => s.id ? 'i' + s.id : 'q' + s.q.toLowerCase().replace(/\s+/g, ' ');
const apple = u => { try { const a = new URL(u); return a.protocol === 'https:' && /(^|\.)apple\.com$/.test(a.hostname) ? a.href : '' } catch { return '' } };
const known = s => { const b = book[key(s)]; return b?.u ? b : s.u ? s : null };  // the freshest address first, then the one the display shipped with
const fresh = s => { const b = book[key(s)]; return !!b && apart(Date.now(), b.t) < (b.u ? DAY : 36e5) };
const take = (s, r) => {
  const u = r && r.kind === 'song' ? apple(r.previewUrl) : '';
  book[key(s)] = u ? {u, n: String(r.trackName || '').slice(0, 80), by: String(r.artistName || '').slice(0, 80), at: apple(r.trackViewUrl), t: Date.now()} : {none: true, t: Date.now()};
  const old = Object.keys(book); if (old.length > 40) for (const k of old.sort((a, b) => book[a].t - book[b].t).slice(0, old.length - 40)) delete book[k];
  store('cheersongs', JSON.stringify(book));
};
const bits = t => String(t || '').toLowerCase().normalize('NFD').replace(/[^a-z0-9 ]/g, ' ').split(' ').filter(Boolean);
const best = (q, found) => { const had = new Set(bits(q)); return found.find(r => bits(r.trackName).every(w => had.has(w))) || found[0] || null };  // the first whose whole title was typed: a search for "Sirius" by its band puts the band's biggest hit first
const wanted = () => TEAMS.flatMap((T, t) => [T.k === undefined ? null : choice(t, T.k), choice(t, WIN)]).map(c => c?.song).filter(Boolean);
const lookUp = async () => {  // asks Apple about the songs not asked about lately: the numbered ones in one question, typed words one by one
  if (asking) { again = true; return } asking = true;
  try {
    const ask = async q => JSON.parse(text.decode(await get(APPLE + q + '&country=US', 12000))).results || [];
    const stale = wanted().filter(s => !fresh(s)), ids = [...new Set(stale.filter(s => s.id).map(s => s.id))];
    if (ids.length) { const found = await ask('lookup?id=' + ids.join(',') + '&entity=song'); for (const s of stale) if (s.id) { const r = found.find(r => r.trackId === s.id); if (r) take(s, r) } }
    for (const s of stale) if (!s.id) { const found = await ask('search?term=' + encodeURIComponent(s.q.replace(/[^\p{L}\p{N}]+/gu, ' ').trim().slice(0, 120)) + '&media=music&entity=song&limit=5'); take(s, best(s.q, found.filter(r => r.kind === 'song' && apple(r.previewUrl)))); shown(); await new Promise(r => setTimeout(r, 2500)) }
  } catch {} finally { asking = false; shown(); if (again) { again = false; lookUp() } }
};
const SILENCE = (() => {  // a tenth of a second of nothing, for the tap that starts the audio element
  const n = 800, b = new Uint8Array(44 + n).fill(128), d = new DataView(b.buffer), put = (at, t) => [...t].forEach((c, i) => b[at + i] = c.charCodeAt(0));
  put(0, 'RIFF'); d.setUint32(4, 36 + n, true); put(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, 8000, true); d.setUint32(28, 8000, true); d.setUint16(32, 1, true); d.setUint16(34, 8, true); put(36, 'data'); d.setUint32(40, n, true);
  return 'data:audio/wav;base64,' + btoa(String.fromCharCode(...b));
})();
const prime = safe(() => { if (deck) return; deck = new Audio(); deck.preload = 'auto'; deck.src = SILENCE; deck.play()?.catch?.(() => {}) });
let tag = null;
const place = () => { const c = api.screen.getBoundingClientRect(), k = [c.left, c.bottom, c.width].join(); if (tag.key !== k) { tag.key = k; tag.style.left = c.left + 'px'; tag.style.width = c.width + 'px'; tag.style.top = c.bottom - tag.offsetHeight + 'px' } };
const credit = r => {  // whose song it is and where it comes from, along the foot of the picture for a few seconds, and a way to its page
  if (tag) { clearTimeout(tag.timer); tag.remove(); tag = null } if (!r) return;
  tag = document.createElement(r.at ? 'a' : 'div'); if (r.at) { tag.href = r.at; tag.target = '_blank'; tag.rel = 'noopener' }
  tag.id = 'cheercredit'; tag.textContent = '\u266a ' + r.n + ' \u00b7 ' + r.by + ' \u00b7 preview from Apple Music';
  tag.style.cssText = 'position:fixed;z-index:9;box-sizing:border-box;padding:.3em .6em;background:rgba(0,0,0,.8);color:#fff;font:600 clamp(10px,2.6vw,15px)/1.25 system-ui,sans-serif;text-align:center;text-decoration:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
  document.body.append(tag); place(); tag.timer = setTimeout(() => credit(null), 7000);
};
const unsong = safe(a => { const s = a.song; a.song = null; if (!s) return; clearTimeout(s.timer); try { deck.pause() } catch {} credit(null) });
const mum = (a, why) => {  // no song after all: the tune
  if (a !== active || !a.song) return;
  unsong(a); say('The song did not play (' + why + '), so this was the tune instead.'); if (a.tune) play(a.tune);
};
const sing = (a, r, of) => {
  const s = a.song = {on: false, timer: setTimeout(() => mum(a, 'it had not started after ' + PATIENCE + ' seconds'), PATIENCE * 1e3)}, mine = f => safe(e => { if (a === active && a.song === s) f(e) });
  deck.onplaying = mine(() => { if (s.on) return; s.on = true; clearTimeout(s.timer); say(''); credit(r); s.timer = setTimeout(() => finish(a), Math.min(clip(a.t), PREVIEW + 1) * 1e3) });
  deck.onended = mine(() => finish(a));
  deck.onerror = mine(() => { const b = book[key(of)]; if (b) b.t = 0; mum(a, 'its preview could not be loaded'); lookUp() });  // the address may have moved: ask again
  deck.src = r.u; deck.play()?.catch?.(mine(() => mum(a, 'this browser would not start it')));
};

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
const NOTE = {'-1': 'If the song does not start, tap the video', 5: 'If the song does not start, tap the video', 3: 'Loading the song', 2: 'Paused. Tap the video', silent: 'Playing without sound. Tap the video'};
const STATE = {'-1': 'waiting for a tap on the video', 5: 'waiting for a tap on the video', 3: 'still loading the song', 2: 'paused', 0: 'at the end of the video'};
const caption = () => {  // "Try it" says on the video itself what it is waiting for; a playing video has nothing over it
  if (!tube) return; const a = active, t = a?.video && a.trial && tube.state !== 1 ? (tube.ready ? NOTE[tube.state] || NOTE[-1] : 'Loading YouTube') : '';
  if (tube.note.textContent !== t) { tube.note.textContent = t; tube.note.style.display = t ? 'block' : 'none' }
};
const REFUSED = 'this browser starts a video with sound only after a tap on it';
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
  const silent = e.data === 1 && safe(() => !!tube.player.isMuted?.(), false)();
  if (silent && !a.trial) { tube.refused = true; return giveUp(a, REFUSED) }  // a phone or tablet started it without sound: the tune is better than a silent video
  if (silent) { tube.state = 'silent'; caption() }
  if (e.data === 1 && !v.on) {
    v.on = true; tube.refused = silent; clearTimeout(v.timer); say('');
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
  active = null; clearTimeout(a.timer); unvideo(a); unsong(a); hush(); M.cheer_(0);
});
const awakeHours = () => new Date().getHours() >= 7;  // seven in the morning to midnight
const start = safe(a => {
  const loud = sound() && (a.trial || awakeHours()), c = loud ? choice(a.t, a.k) : null, held = c?.video && tube?.refused && !a.trial;
  const want = held ? null : c?.video, song = c?.song && deck ? known(c.song) : null;  // held: this browser has refused to start a video by itself, so the tune at once
  const secs = want ? clip(a.t) + 2 : song ? Math.min(clip(a.t), PREVIEW) + 2 : PICTURE;
  if (held) say('The video did not play (' + REFUSED + '), so this was the tune instead.');
  else if (c?.song && !song) say(deck ? 'That song has not been found on Apple Music, so this was the tune instead.' : 'Tap Sound once more for the songs. This was the tune instead.');
  a.v = want ? 1 : 0; a.mute = !loud; M.tune_(); if (!feed(a)) return;
  active = a; tuneText = null; M.cheer_(secs);
  a.timer = setTimeout(() => finish(a), (secs + 3) * 1e3);  // the picture ends by itself; this is for a page too slow, or paused, to get there
  if (want) try { video(a, want) } catch { giveUp(a, 'the player failed') }
  else if (song) try { sing(a, song, c.song) } catch { mum(a, 'the player failed') }
});
const frame = safe(() => {
  if (!M) return; drawn = Date.now();
  if (!active) { while (on && waiting.length && !active) { const a = waiting.shift(); if (apart(drawn, a.at) < STALE) start(a) } return }
  const a = active; if (!M.cheering_()) return finish(a);
  if (!a.mute && !sound()) { a.mute = true; hush(); unsong(a); if (a.video) { unvideo(a); a.v = 0; feed(a) } }  // Sound was switched off half way
  if (!a.tune && (a.tune = asked()) && !a.video && !a.song && !a.mute) play(a.tune);
  if (a.video && tube) layout();
  if (tag) place();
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
  const style = make('style', {textContent: '#cheervideo iframe{display:block;border:0}#cheers fieldset{border:2px solid var(--line);border-radius:12px;margin:10px 0 0;padding:4px 12px 12px}#cheers legend{font-weight:600;padding:0 6px}#cheers label{margin-top:8px;font-size:14px}#cheers label small{display:block;margin:4px 2px 0}#cheercredit:hover{text-decoration:underline}#cheers input{display:block;width:100%;font:inherit;font-size:16px;font-weight:400;color:inherit;min-height:44px;border:2px solid var(--line);background:var(--card);border-radius:12px;padding:6px 12px}#cheers input[type=number]{width:110px}#cheers input[aria-invalid=true]{border-color:var(--hot)}#cheers .row{align-items:end;margin-top:0}#cheers button:disabled{opacity:.5;cursor:default}'});
  const sw = make('button', {textContent: 'Celebrate scores and wins'}), hint = make('p', {className: 'hint'}), news = make('p', {className: 'hint'}), tries = [], tells = [], turn = {};
  news.setAttribute('role', 'status'); say = t => { news.textContent = t }; shown = safe(() => tells.forEach(f => f()));
  hint.textContent = 'When the Bears score a touchdown, the Blackhawks a goal, or the Cubs or White Sox hit a home run, and when any of them or the Bulls win, the picture stops for a celebration. With Sound on, the team\'s song plays with it from 7 AM to midnight: a 30-second preview from Apple Music, with the artist\'s name. To change a song, type its title and artist. A YouTube link shows a video instead, which a phone or tablet will only play without sound. With an empty box, or when a song cannot play, a short tune plays.';
  const press = () => { sw.setAttribute('aria-pressed', on); tries.forEach(b => b.disabled = !on) };
  sw.onclick = safe(() => { on = !on; store('cheer', on ? '1' : '0'); press(); say(''); if (!on) stop() });
  const keep = (t, f, v) => { saved[t] = {...saved[t], [f]: v}; store('cheers', JSON.stringify(saved)) };
  const sets = TEAMS.map((T, t) => {
    const field = (label, f) => {
      const k = f === 'w' ? WIN : T.k, w = wish(t, k), i = make('input', {type: 'text', autocomplete: 'off', spellcheck: false, placeholder: 'Song and artist, or a YouTube link', value: typeof w === 'object' ? (w.n ? w.n + ', ' + w.by : w.q) : w}), what = make('small', {className: 'hint'}); i.dataset.cheer = t + f; what.dataset.cheer = t + f + 'n';
      const tell = () => {  // under the box: what will play
        const c = choice(t, k), r = c?.song && known(c.song), none = c?.song && !r && book[key(c.song)]?.none; let kid = '';
        if (!c) kid = 'A short 8-bit tune plays.';
        else if (c.video) kid = 'A YouTube video. A phone or tablet starts it without sound, so there the tune plays instead.';
        else if (r) { kid = make(r.at ? 'a' : 'span', {textContent: r.n + ', ' + r.by}); if (r.at) { kid.href = r.at; kid.target = '_blank'; kid.rel = 'noopener' } kid = ['Plays a 30-second preview from Apple Music: ', kid] }
        else kid = none ? 'Not found on Apple Music, so the tune plays. Try other words.' : 'Looking it up on Apple Music.';
        what.replaceChildren(...[].concat(kid)); if (none) i.setAttribute('aria-invalid', 'true'); else i.removeAttribute('aria-invalid');
      };
      tells.push(tell); tell();
      i.oninput = safe(() => { keep(t, f, i.value.trim()); tell() });
      i.onchange = safe(() => { say(''); tell(); lookUp() });
      return make('label', {}, label, i, what);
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

// ---- a drill: a made-up score sent in the site's own drill.json, to see a celebration on a screen that nobody is touching.
// It is shown once, only within a quarter of an hour of its time, and it waits for Sound, so that the song can be judged too.
let drill = null, drilled = '';
const drillRead = safe(d => {
  if (!d || typeof d !== 'object') return; const id = String(d.id || '').slice(0, 40), t = +d.t, k = +d.k;
  if (!id || id === drilled || id === store('cheerdrill') || !TEAMS[t] || ![GOAL, TOUCHDOWN, HOMER, WIN].includes(k)) return;
  drilled = id; store('cheerdrill', id); if (!(apart(Date.now(), +d.at * 1000) <= 9e5)) return;
  const tidy = (x, n) => String(x || '').replace(/[^\w .'-]/g, '').toUpperCase().slice(0, n).trim();
  drill = {t, k, who: k === WIN ? '' : tidy(d.who, 19), line: tidy(d.line, 23), until: Date.now() + 9e5};
});
const drillGo = () => {
  if (!drill) return; if (Date.now() > drill.until) { drill = null; return }
  if (on && sound()) { const d = drill; drill = null; push({t: d.t, k: d.k, who: d.who, line: d.line}) }
};

window.Cheers = {
  init: safe(a => {
    if (typeof a.M.cheer_ !== 'function' || typeof a.M.cheering_ !== 'function' || typeof a.M.tune_ !== 'function') return;
    api = a; on = store('cheer') !== '0';
    try { const s = JSON.parse(store('cheers') || '{}'); if (s && typeof s === 'object' && !Array.isArray(s)) saved = s } catch {}
    try { const b = JSON.parse(store('cheersongs') || '{}'); if (b && typeof b === 'object' && !Array.isArray(b)) for (const k in b) if (b[k] && typeof b[k].t === 'number' && (b[k].none || apple(b[k].u))) book[k] = b[k] } catch {}
    a.tap?.addEventListener('click', prime); setTimeout(safe(lookUp), 4000); setInterval(safe(lookUp), 36e5);
    safe(settings)(a.box); M = a.M; setInterval(tick, 5000); setInterval(safe(drillGo), 3000);
    if (/^https?:$/.test(location.protocol)) { const ask = () => get('drill.json?' + Date.now(), 8000).then(b => drillRead(JSON.parse(text.decode(b)))).catch(() => {}); setTimeout(ask, 3000); setInterval(ask, 30000) }
  }),
  board, frame, drill: drillRead,
  link: safe(parse, null),  // what a typed link means, for the tests
  state: () => ({on, active: !!active, waiting: waiting.length, last, video: !!active?.video, song: active?.song ? (active.song.on ? 'on' : 'starting') : null, tune: tuneText}),
};
})();
