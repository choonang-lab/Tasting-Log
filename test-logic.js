/* Checks without a browser: node test-logic.js  (must print ALL GREEN). Made-up data only.
   Photos on a real canvas and real IndexedDB are in test-browser.js. */
'use strict';
const fs = require('fs'), vm = require('vm'), path = require('path');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + ': got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b));
const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
const html = read('index.html'), code = html.match(/<script>([\s\S]*)<\/script>/)[1];
const throws = async (f, re, m) => { try { await f(); ok(false, m + ': did not throw'); } catch (e) { ok(re.test(e.message), m + ': ' + e.message); } };

/* a phone: its own storage, a photo store in memory, and a shared fake GitHub */
function phone(net) {
  const keys = {}, pics = new Map(); let full = false;
  const ctx = {
    console, JSON, Math, Date, TextEncoder, TextDecoder, Uint8Array, ArrayBuffer, URL, Blob, clearTimeout,
    setTimeout: (f, ms) => (ms > 50 ? 0 : setTimeout(f, 0)),
    btoa: (s) => Buffer.from(s, 'binary').toString('base64'), atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    navigator: { onLine: true }, fetch: net && net.fetch,
    document: { querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, documentElement: { setAttribute() {}, removeAttribute() {} }, activeElement: { tagName: 'INPUT' } },
    localStorage: { getItem: (k) => (k in keys ? keys[k] : null), setItem: (k, v) => { if (full) throw new Error('full'); keys[k] = String(v); }, removeItem: (k) => { delete keys[k]; } }
  };
  ctx.window = ctx; ctx.__TEST__ = true; vm.createContext(ctx); vm.runInContext(code, ctx);
  const T = ctx.TL; T.setGap(0); T.setNow('2027-03-20T12:00:00');
  T.setStore({
    all: async () => [...pics.values()].map((p) => p.m), get: async (k, id) => (pics.get(id) || {})[k],
    add: async (m, f, t) => { pics.set(m.id, { m, full: f, thumb: t }); }, meta: async (m) => { if (pics.has(m.id)) pics.get(m.id).m = m; }, del: async (id) => { pics.delete(id); }
  });
  T.setKeep(async (id, buf, up) => T.addPhoto(id, { w: 10, h: 10, full: buf, thumb: buf }, up, false));
  T.load();
  return { T, keys, pics, ctx, setFull: (x) => { full = x; }, connect: (repo) => { keys.tl_gh = JSON.stringify({ owner: 'someone', repo: repo || 'tasting-log-data', token: 'FAKE-TOKEN' }); } };
}
function github(o) {
  o = Object.assign({ private: true, files: {}, conflicts: 0, down: null, breakAfter: Infinity, eatAnswer: 0 }, o); o.calls = []; o.puts = []; let n = 0;
  const res = (status, body) => ({ ok: status < 300, status, json: async () => body, text: async () => String(body), arrayBuffer: async () => new Uint8Array(body).buffer });
  o.fetch = async (url, q) => {
    q = q || {}; const u = new URL(url), method = q.method || 'GET', raw = /raw/.test((q.headers || {}).Accept || ''); o.calls.push(method + ' ' + u.pathname);
    ok(u.origin === 'https://api.github.com' && !url.includes('FAKE-TOKEN') && !(q.body || '').includes('FAKE-TOKEN'), 'only GitHub is called; the token is only in the header');
    if (o.down) { if (o.down === 'net') throw new TypeError('Load failed'); return res(o.down, {}); }
    const f = (u.pathname.match(/\/contents\/(.+)$/) || [])[1];
    if (!f) return res(200, { private: o.private });
    const cur = o.files[f];
    if (method === 'GET') { if (!cur) return res(404, {}); return raw ? res(200, cur.buf) : res(200, { sha: cur.sha, size: cur.buf.length, encoding: 'base64', content: cur.buf.toString('base64') }); }
    if (o.puts.length >= o.breakAfter) throw new TypeError('Load failed');
    if (o.conflicts > 0) { o.conflicts--; return res(409, {}); }
    if (o.refuse && f.includes(o.refuse)) return res(422, {});
    const b = JSON.parse(q.body); if (cur ? b.sha !== cur.sha : b.sha) return res(cur && b.sha ? 409 : 422, {});
    o.files[f] = { sha: 's' + (++n), buf: Buffer.from(b.content, 'base64') }; o.puts.push(f);
    if (o.eatAnswer > 0) { o.eatAnswer--; throw new TypeError('Load failed'); }
    return res(201, {});
  };
  o.json = (f) => JSON.parse(o.files[f].buf.toString('utf8')); o.photos = () => Object.keys(o.files).filter((f) => f.startsWith('photos/'));
  return o;
}
const jpg = (seed) => { const b = new Uint8Array(300); b.set([0xff, 0xd8, 0xff]); for (let i = 3; i < 300; i++) b[i] = (i * 7 + seed) & 255; return b.buffer; };
const add = (P, type, f, photos) => { const c = P.T.newCard(type); Object.assign(c.f, f); c.photos = photos || []; const r = P.T.commit(c); return r; };
const pic = async (P, id, seed) => { await P.T.addPhoto(id, { w: 10, h: 10, full: jpg(seed || 1), thumb: jpg(1) }, '', true); return id; };
const rand = (() => { let s = 42; return (n) => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s % n; }; })();

(async () => {
  /* ---------- markers, privacy, shell ---------- */
  const A = phone();
  eq('tl-' + A.T.BUILD, read('sw.js').match(/CACHE = '([^']+)'/)[1], 'BUILD and CACHE move together');
  ok(!/https?:\/\/(?!fonts\.|api\.github|(www\\?\.)?github|www\.w3|www\.google\.com\/maps\/search\/\?api=1&query=)/.test(html.replace(/github\\\.com/g, '')), 'no other outside service');
  ok(!/\p{Extended_Pictographic}/u.test(html), 'no emoji');
  ok(!/streak|out of 100/i.test(html), 'no streaks, no scores');
  Object.entries(A.T.views).forEach(([k, f]) => { A.T.at(k); const h = f(); ok(h.length > 200 && !/undefined|NaN|\[object/.test(h), 'empty ' + k + ' screen renders'); });

  /* ---------- save, edit, delete ---------- */
  let r = add(A, 'food', {}); ok(r.err && r.at === 'f-what', 'a name is needed'); r = add(A, 'food', { what: 'X', date: '2027-02-30' }); ok(r.at === 'f-date', 'a real date is needed');
  r = add(A, 'food', { what: '  Mushroom risotto ', where: 'A small café', who: 'A friend', out: 'Smelled of the woods', aroma: 'earthy', texture: ['creamy', 'grainy', 'creamy'], taste: ['rich'], again: 'yes', why: 'comforting', grape: 'ignored', left: '' });
  ok(r.ok, 'saved'); const id = r.id, e = A.T.D.entries[id];
  eq([e.what, e.texture, e.taste, e.again, 'grape' in e, 'left' in e, 'photos' in e], ['Mushroom risotto', ['creamy', 'grainy'], ['rich'], 'yes', false, false, false], 'tidied: trimmed, no repeats, only this kind of field, no blanks');
  const re = phone(); Object.assign(re.keys, A.keys); re.T.load(); eq(A.T.canon(re.T.D), A.T.canon(A.T.D), 'still there after closing the app');
  let c = A.T.toCard(id); c.f.why = 'too heavy'; c.f.again = ''; c.f.texture = []; A.T.setNow('2027-03-19T00:00:00'); r = A.T.commit(c);
  ok(r.ok && r.id === id && A.T.D.entries[id].upd > e.upd && A.T.D.entries[id].at === e.at, 'an edit is newer, even if the clock went back');
  eq([A.T.D.entries[id].why, 'again' in A.T.D.entries[id], 'texture' in A.T.D.entries[id]], ['too heavy', false, false], 'an edit can clear things'); A.T.setNow('2027-03-20T12:00:00');
  A.setFull(true); const was = A.T.canon(A.T.D); r = add(A, 'food', { what: 'No room' }); ok(r.err && /not saved/.test(r.err), 'full storage says so'); eq(A.T.canon(A.T.D).length, was.length, 'and leaves nothing half-saved'); A.setFull(false);
  r = add(A, 'wine', { what: 'Hill White', grape: 'Riesling', region: 'Mosel', year: '2024', acid: 'high', sweet: 'low', body: 'low', fam: ['Fruit'], smell: ['lime', 'lemon', 'home-made word'], finish: 'long', quality: 'very good', qwhy: 'clear and long' }); const w1 = r.id;
  r = add(A, 'wine', { what: 'Sunny White', grape: 'chardonnay', acid: 'medium', sweet: 'low', body: 'high', fam: ['Fruit', 'Oak'], smell: ['vanilla', 'lemon'], finish: 'bogus' }); const w2 = r.id;
  eq(A.T.D.entries[w1].smell, ['lemon', 'lime', 'home-made word'], 'own words are kept, listed ones in order'); ok(!('finish' in A.T.D.entries[w2]), 'an answer that does not exist is dropped');
  r = add(A, 'spirits', { what: 'Harbour Malt', kind: 'Whisky', peat: 'heavy', water: 'both', nose: 'bonfire', strength: '46%' }); const s1 = r.id;

  /* ---------- search ---------- */
  const names = (q, t) => A.T.search(q, t).map((x) => x.what).sort();
  eq(names('risotto'), ['Mushroom risotto'], 'by dish'); eq(names('riesling'), ['Hill White'], 'by grape'); eq(names('CAFE'), ['Mushroom risotto'], 'by place, no accents needed'); eq(names('friend'), ['Mushroom risotto'], 'by person');
  eq(names('lemon'), ['Hill White', 'Sunny White'], 'by word'); eq(names('lemon riesling'), ['Hill White'], 'all words must match'); eq(names('white', 'food'), [], 'with the filter'); eq(names('', 'wine').length, 2, 'filter alone'); eq(names('zzz'), [], 'no match'); eq(names('(.*'), [], 'odd signs are safe');
  A.T.UI.q = '<img src=x onerror=1>'; A.T.at('log'); ok(!A.T.views.log().includes('<img src=x'), 'typed text is never run as code'); A.T.UI.q = '';

  /* ---------- compare ---------- */
  const cmp = A.T.compare(A.T.D.entries[w1], A.T.D.entries[w2]), row = (k) => cmp.rows.find((x) => x.k === k);
  eq([row('acid').diff, row('sweet').diff, row('grape').diff, row('smell').onlyA, row('smell').onlyB, row('smell').both], [true, false, true, ['lime', 'home-made word'], ['vanilla'], ['lemon']], 'differences found');
  ok(!row('tannin') && !row('region').diff && !row('finish').diff, 'blank in both is hidden; blank in one is not called different'); eq(cmp.same, ['Sweetness'], 'same list');
  const pid = A.T.pairId(w1, w2); eq(pid, A.T.pairId(w2, w1), 'a pair is a pair in either order');
  ok(A.T.put('pairs', pid, { a: w1, b: w2, text: 'The first one wakes the mouth up', date: '2027-03-20' }), 'the one line is kept'); eq(A.T.pairs().length, 1, 'and listed');
  A.T.UI.cmp = { type: 'wine', a: w1, b: w2 }; A.T.at('compare'); ok(/The first one wakes/.test(A.T.views.compare()) && /<mark>lime<\/mark>/.test(A.T.views.compare()), 'compare screen shows both');
  A.T.removeEntry(w2); eq([A.T.pairs().length, !!A.T.D.deleted[w2], !!A.T.D.deleted[pid]], [0, true, true], 'deleting an entry takes its comparisons too'); ok(A.T.views.compare().length > 200, 'compare copes with a missing entry');

  /* ---------- merging ---------- */
  const old = JSON.parse(re.keys.tl_data); A.T.mergeIn(JSON.parse(JSON.stringify(old))); eq(A.T.D.entries[id].why, 'too heavy', 'an older copy does not undo an edit');
  const before = A.T.backupObj(); before.entries[w2] = Object.assign({}, A.T.D.entries[w1], { what: 'Sunny White' }); before.entries[w2].upd = '2027-03-20T03:00:00.000Z';
  A.T.setNow('2027-03-21T12:00:00'); A.T.mergeIn(before); ok(!A.T.D.entries[w2], 'a deleted entry does not come back');
  const keysOf = (d) => A.T.canon({ e: d.entries, p: d.pairs, x: d.deleted });
  let bad = 0, back = 0;
  for (let i = 0; i < 400; i++) {
    const mk = () => { const d = A.T.blank(); for (let j = 0; j < 6; j++) { const x = 'eaaa' + rand(6), t = '2027-01-0' + (1 + rand(5)) + 'T00:00:00.000Z', y = rand(4); if (y) { if (!d.deleted[x] || d.deleted[x] < t) { d.entries[x] = A.T.cleanEntry({ type: ['food', 'wine', 'spirits'][rand(3)], date: '2027-01-01', what: 'w' + rand(4), upd: t, photos: ['pabc' + rand(5)] }); delete d.deleted[x]; } } else { d.deleted[x] = t; delete d.entries[x]; } } return d; };
    const x = mk(), y = mk(), z = mk(), copy = (d) => JSON.parse(JSON.stringify(d)), mm = (a, b) => { const o = copy(a); A.T.mergeInto(o, copy(b)); return o; };
    if (keysOf(mm(x, y)) !== keysOf(mm(y, x)) || keysOf(mm(mm(x, y), y)) !== keysOf(mm(x, y)) || keysOf(mm(mm(x, y), z)) !== keysOf(mm(x, mm(y, z)))) bad++;
    const m = mm(x, y); [x, y].forEach((s) => Object.keys(s.entries).forEach((k) => { if (!m.entries[k] && !m.deleted[k]) bad++; if (m.entries[k] && m.deleted[k] && m.deleted[k] >= m.entries[k].upd) back++; }));
  }
  eq([bad, back], [0, 0], '400 random pairs: same result in any order, nothing lost, nothing deleted comes back');

  /* ---------- damaged data ---------- */
  const Z = phone(); add(Z, 'food', { what: 'Toast' }); const good = Z.T.canon(Z.T.D);
  for (const [t, n] of [['not json {', 'broken text'], ['null', 'null'], ['[]', 'a list'], ['{"app":"other","v":1,"entries":{}}', 'another app'], ['{"app":"tasting-log","v":1}', 'no entries'], ['', 'an empty file']]) await throws(() => Z.T.restoreText(t), /not a (Tasting Log )?backup/, 'refuses ' + n);
  eq(Z.T.canon(Z.T.D), good, 'and changes nothing');
  const mixed = { app: 'tasting-log', v: 1, entries: { ebad1: null, ebad2: { type: 'food', date: 'x', what: 'y' }, ebad3: { type: 'cheese', date: '2027-01-01', what: 'y' }, '__proto__x': {}, egood1: { type: 'food', date: '2027-01-01', what: 'Fig', photos: ['../../x', 'pgood1', 7], out: { a: 1 }, taste: 'rich' } }, pairs: 'no', deleted: { egood9: 'whenever', x: 1 } };
  const msg = await Z.T.restoreText(JSON.stringify(mixed)); ok(/1 entry added/.test(msg) && /4 items could not be read/.test(msg), 'keeps the good part and says what was left out: ' + msg); eq(Z.T.D.entries.egood1.photos, ['pgood1'], 'only safe photo names');
  const Y = phone(); Y.keys.tl_data = '{"v":1,"app":"tasting-log","entr'; Y.T.load(); eq([Object.keys(Y.T.D.entries).length, Y.keys.tl_data_unread], [0, '{"v":1,"app":"tasting-log","entr'], 'unreadable data on the phone is set aside, not written over'); Y.T.at('more'); ok(/set aside/.test(Y.T.views.more()), 'and More says so');
  Y.keys.tl_ui = '{"draft":{"type":"nope"},"edit":5}'; Y.T.load(); ok(Y.T.views.add().length > 200, 'a damaged draft is dropped');

  /* ---------- photo file cleaning ---------- */
  const seg = (m, s) => { const b = Buffer.from(s, 'latin1'), h = Buffer.from([0xff, m, 0, 0]); h.writeUInt16BE(b.length + 2, 2); return Buffer.concat([h, b]); };
  const pic1 = Buffer.concat([Buffer.from([0xff, 0xd8]), seg(0xe0, 'JFIF\0abc'), seg(0xe1, 'Exif\0\0GPS 1.29 103.85'), seg(0xe2, 'ICC_PROFILE\0x'), seg(0xe2, 'MPF\0'), seg(0xed, 'Photoshop'), seg(0xfe, 'comment'), seg(0xdb, 'tables'), Buffer.from([0xff, 0xda, 0, 2, 1, 2, 0xff, 0, 3, 0xff, 0xd9])]);
  const cut = Buffer.from(A.T.stripJpeg(new Uint8Array(pic1).buffer)).toString('latin1'); ok(!/Exif|GPS|103|MPF|Photoshop|comment/.test(cut) && /JFIF/.test(cut) && /ICC_PROFILE/.test(cut) && /tables/.test(cut) && cut.endsWith('\xff\xd9'), 'location, camera and comments are cut; picture and colours stay');
  await throws(() => A.T.stripJpeg(new Uint8Array([1, 2, 3, 4]).buffer), /JPEG/, 'not a JPEG'); await throws(() => A.T.stripJpeg(new Uint8Array(pic1.subarray(0, 60)).buffer), /damaged/, 'a cut-off JPEG');
  eq([A.T.fit(4032, 3024, 1280), A.T.fit(3024, 4032, 1280), A.T.fit(800, 600, 1280), A.T.fit(9000, 3, 1280)], [{ w: 1280, h: 960 }, { w: 960, h: 1280 }, { w: 800, h: 600 }, { w: 1280, h: 1 }], 'sizes: long edge 1,280, never bigger than the original');

  /* ---------- backup to GitHub, photos and all ---------- */
  const net = github(), P = phone(net); P.connect();
  const pids = []; for (let i = 0; i < 5; i++) pids.push(await pic(P, 'ppic' + i, i));
  const e1 = add(P, 'food', { what: 'Dumplings' }, pids.slice(0, 3)).id, e2 = add(P, 'food', { what: 'Noodles' }, pids.slice(3)).id; await pic(P, 'pdraft', 9);
  eq(P.T.waiting().up.length, 5, 'five waiting; the unsaved one is not'); ok(/5 photos waiting to back up/.test(P.T.phLine()), 'and it says so');
  net.breakAfter = 3; await P.T.ghPush(true); eq([net.puts[0], net.photos().length, P.T.waiting().up.length], ['tastings.json', 2, 3], 'words go first; the line drops after two photos'); ok(/Stopped: no connection/.test(P.T.phLine()), 'says why: ' + P.T.phLine());
  net.breakAfter = Infinity; await P.T.ghPush(false); eq([net.photos().length, P.T.waiting().up.length], [5, 0], 'picks up where it stopped'); eq(new Set(net.puts).size, net.puts.length, 'every photo sent once');
  const calls = net.calls.length; await P.T.ghPush(false); eq(net.calls.length, calls, 'nothing changed: nothing sent'); ok(/All 5 photos backed up/.test(P.T.phLine()), 'all backed up');
  ok(!JSON.stringify(net.json('tastings.json')).includes('FAKE-TOKEN') && !(await P.T.fileParts(true)).join('').includes('FAKE-TOKEN'), 'the token is in no backup'); ok(!('photos' in net.json('tastings.json')), 'photos are files of their own');
  eq(Buffer.compare(net.files['photos/ppic2.jpg'].buf, Buffer.from(jpg(2))), 0, 'the photo arrives whole');
  /* the answer is lost after GitHub took the photo */
  await pic(P, 'plost1', 20); add(P, 'food', { what: 'Soup' }, ['plost1']); await P.T.ghPush(true); eq(P.T.waiting().up.length, 0, 'sent');
  await pic(P, 'plost2', 21); add(P, 'food', { what: 'Bread' }, ['plost2']); const g2 = P.T.ghPush; net.eatAnswer = 0; const f0 = net.fetch; P.ctx.fetch = async (u, q) => { if (q && q.method === 'PUT' && u.includes('plost2')) net.eatAnswer = 1; return f0(u, q); };
  await g2(true); eq(P.T.waiting().up.length, 1, 'answer lost: still waiting'); P.ctx.fetch = f0; await P.T.photoSync(); eq([P.T.waiting().up.length, net.puts.filter((x) => x.includes('plost2')).length], [0, 1], 'then recognised as already there, not sent twice');
  net.refuse = 'pstuck'; await pic(P, 'pstuck', 30); await pic(P, 'pafter', 31); add(P, 'food', { what: 'Cake' }, ['pstuck', 'pafter']); await P.T.ghPush(true); eq(P.T.waiting().up, ['pstuck'], 'one refused photo does not hold up the rest'); net.refuse = null; await P.T.photoSync(); eq(P.T.waiting().up, [], 'and goes later');
  net.conflicts = 2; P.T.setNow('2027-03-22T12:00:00'); add(P, 'food', { what: 'Tea' }); await P.T.ghPush(true); ok(/Backed up/.test(P.T.ghMsg()), 'survives two conflicts');
  P.ctx.navigator.onLine = false; add(P, 'food', { what: 'Offline apple' }); const c0 = net.calls.length; await P.T.ghPush(true); ok(net.calls.length === c0 && /No internet/.test(P.T.ghMsg()), 'offline: waits'); P.ctx.navigator.onLine = true; await P.T.ghPush(false); ok(JSON.stringify(net.json('tastings.json')).includes('Offline apple'), 'then sends');

  /* a new phone */
  const Q = phone(net); Q.connect(); await Q.T.ghPush(true); eq([Object.keys(Q.T.D.entries).length, Q.pics.size, Q.T.waiting().down.length], [Object.keys(P.T.D.entries).length, 9, 0], 'an empty phone gets every entry and photo, and wipes nothing');
  eq(Buffer.compare(Buffer.from(Q.pics.get('ppic3').full), Buffer.from(jpg(3))), 0, 'photos come back whole'); eq(Q.T.waiting().up, [], 'and are not sent again');
  P.T.setNow('2027-03-23T12:00:00'); const gone = P.T.removeEntry(e1); eq(gone.length, 3, 'a deleted entry hands back its photos'); await P.T.dropPhotos(gone); await P.T.ghPush(true); await Q.T.ghPush(true); add(Q, 'food', { what: 'Rice' }); await Q.T.ghPush(true); await P.T.ghPush(true);
  ok(!P.T.D.entries[e1] && !Q.T.D.entries[e1] && !net.json('tastings.json').entries[e1], 'deleted on one phone: gone from both and from the backup'); eq(P.T.waiting().down, [], 'its photos are not fetched back');
  c = P.T.toCard(e2); c.photos = ['ppic4']; r = P.T.commit(c); eq(r.gone, ['ppic3'], 'taking one photo off an entry'); await P.T.dropPhotos(r.gone); await P.T.ghPush(true); await Q.T.ghPush(true); eq(Q.T.D.entries[e2].photos, ['ppic4'], 'sticks after a merge');
  delete net.files['photos/ppic4.jpg']; const R = phone(net); R.connect(); await R.T.ghPush(true); ok(/1 photo not in the backup/.test(R.T.phLine()) && Object.keys(R.T.D.entries).length > 3, 'a photo missing from the backup is reported, the rest is restored: ' + R.T.phLine());
  net.files['photos/ppic4.jpg'] = { sha: 'x', buf: Buffer.from('<html>no</html>') }; const R2 = phone(net); R2.connect(); await R2.T.ghPush(true); ok(!R2.pics.has('ppic4'), 'a damaged photo is not kept');

  /* ---------- refusals ---------- */
  ['tasting-log', 'Tasting-Log', 'someone/TASTING-LOG', 'https://github.com/someone/Tasting-Log.git', 'https://github.com/someone/tasting-log/'].forEach((x) => ok(A.T.isAppRepo(x), 'app repo spotted: ' + x)); ok(!A.T.isAppRepo('tasting-log-data'), 'the data repo is fine');
  for (const [o, repo, re2, m] of [[{ private: false }, null, /public/, 'a public repo'], [{}, 'Tasting-Log', /public app repo/, 'the app repo'], [{ down: 401 }, null, /token was rejected/, 'a bad token'], [{ files: { 'tastings.json': { sha: 'a', buf: Buffer.from('{"app":"else"}') } } }, null, /left alone/, 'a file from elsewhere'], [{ files: { 'tastings.json': { sha: 'a', buf: Buffer.from('{oops') } } }, null, /left alone/, 'a damaged backup']]) {
    const n2 = github(o), X = phone(n2); X.connect(repo); await pic(X, 'pone1', 1); add(X, 'food', { what: 'Pear' }, ['pone1']); await X.T.ghPush(true); await X.T.photoSync(); ok(re2.test(X.T.ghMsg()) && (m === 'a file from elsewhere' || m === 'a damaged backup' ? !n2.puts.includes('tastings.json') : !n2.puts.length), 'refuses ' + m + ': ' + X.T.ghMsg());
  }

  /* ---------- backup file ---------- */
  const words = (await Q.T.fileParts(false)).join(''), all = (await Q.T.fileParts(true)).join(''); ok(!('photos' in JSON.parse(words)) && Object.keys(JSON.parse(all).photos).length === Q.T.usedPhotos().size, 'words-only file has no photos; the other has them all');
  const F = phone(); let m2 = await F.T.restoreText(all); ok(/entries and \d photos added/.test(m2), m2); eq([F.pics.size, F.T.canon(F.T.D.entries)], [Q.T.usedPhotos().size, Q.T.canon(Q.T.D.entries)], 'a file with photos restores all of it'); eq(await F.T.restoreText(all), 'Nothing to add. This phone already has it all.', 'twice adds nothing');
  const F2 = phone(); F2.setFull(true); await throws(() => F2.T.restoreText(words), /no room/, 'a full phone refuses the restore'); eq(Object.keys(F2.T.D.entries).length, 0, 'and keeps what it had');
  const dmg = JSON.parse(all); dmg.photos[Object.keys(dmg.photos)[0]] = '%%%'; m2 = await phone().T.restoreText(JSON.stringify(dmg)); ok(/1 photo could not be read or kept/.test(m2), m2);

  /* ---------- tidying unsaved photos ---------- */
  const S = phone(); await pic(S, 'pkeep1'); await pic(S, 'popen1'); await pic(S, 'pjunk1'); add(S, 'food', { what: 'Pie' }, ['pkeep1']); S.T.UI.draft = { type: 'food', f: {}, photos: ['popen1'] }; await S.T.loadPhotos(); eq([...S.pics.keys()], ['pkeep1', 'popen1'], 'only photos from abandoned cards are cleared');
  const S2 = phone(); await pic(S2, 'pkeep2'); S2.keys.tl_data = '{broken'; S2.T.load(); await S2.T.loadPhotos(); eq(S2.pics.size, 1, 'nothing is cleared while the entries are unreadable');

  /* ---------- the mark for remarkable ones ---------- */
  const net5 = github(), K = phone(net5); K.connect(); const k1 = add(K, 'food', { what: 'Plum cake', star: true }).id, k2 = add(K, 'wine', { what: 'Hill Red', star: 'yes' }).id, k3 = add(K, 'food', { what: 'Toast' }).id;
  eq([K.T.D.entries[k1].star, 'star' in K.T.D.entries[k2], 'star' in K.T.D.entries[k3]], [true, false, false], 'marked on the card; anything but true is dropped');
  const u0 = K.T.D.entries[k2].upd, b4 = K.T.canon(Object.assign({}, K.T.D.entries[k2], { upd: 0 })); ok(K.T.setStar(k2, true) && K.T.D.entries[k2].upd > u0, 'marking a saved entry makes it the newer copy'); const k2e = Object.assign({}, K.T.D.entries[k2], { upd: 0 }); delete k2e.star; eq(K.T.canon(k2e), b4, 'and changes nothing else');
  eq([K.T.search('', '', true).length, K.T.search('', 'wine', true).map((x) => x.what), K.T.search('toast', '', true).length, K.T.search('', '', false).length, K.T.search('remarkable').length], [2, ['Hill Red'], 0, 3, 2], 'the filter works alone, with a kind and with a word');
  c = K.T.toCard(k1); c.f.why = 'soft'; K.T.commit(c); ok(K.T.D.entries[k1].star, 'an edit keeps the mark');
  await K.T.ghPush(true); const K2 = phone(net5); K2.connect(); await K2.T.ghPush(true); ok(K2.T.D.entries[k1].star && K2.T.D.entries[k2].star, 'the mark is in the backup and comes back'); K.T.setNow('2027-03-21T12:00:00'); K.T.setStar(k2, false); await K.T.ghPush(true); await K2.T.ghPush(true); ok(!('star' in K2.T.D.entries[k2]) && K2.T.D.entries[k1].star, 'taking it off travels too');
  K.setFull(true); ok(!K.T.setStar(k3, true) && !('star' in K.T.D.entries[k3]), 'a full phone: nothing half-changed'); K.setFull(false);

  /* ---------- the map link ---------- */
  eq(A.T.mapUrl(' Café Nord & Sons  #2 '), 'https://www.google.com/maps/search/?api=1&query=Caf%C3%A9%20Nord%20%26%20Sons%20%232', 'the place, safely packed into a link'); eq(['Home', 'at home', 'My office', 'Work', '', ' ', undefined].map(A.T.mapUrl), Array(7).fill(''), 'no link for home, work or a blank'); ok(A.T.mapUrl('Homely Kitchen') && A.T.mapUrl('Home Bakery') && A.T.mapUrl('小店'), 'but real places that sound like it get one');
  const mp = add(A, 'food', { what: 'Bun', where: '"><img src=x onerror=1>' }).id; A.T.at('log', mp); const mh = A.T.views.log(); ok(!/<img src=x/.test(mh) && /rel="noopener noreferrer"/.test(mh), 'odd characters stay words; Google is not told which page it came from'); const hm = add(A, 'food', { what: 'Egg', where: 'Home' }).id; A.T.at('log', hm); ok(!/google/.test(A.T.views.log()) && />Home</.test(A.T.views.log()), 'home is shown as plain words');

  /* ---------- the date on a card left open ---------- */
  const N = phone(); N.T.at('add'); N.T.views.add(); N.T.setNow('2027-03-21T09:00:00'); N.T.views.add(); eq(N.T.UI.draft.f.date, '2027-03-21', 'an untouched card moves on to today'); N.T.UI.draft.f.what = 'Stew'; N.T.setNow('2027-03-22T09:00:00'); N.T.views.add(); eq(N.T.UI.draft.f.date, '2027-03-21', 'a started one keeps its day');

  /* ---------- plan, focus, memory test ---------- */
  const T = A.T; eq(T.focusList(T.DEFAULT_PLAN).map((f) => f.k + ':' + f.st), ['texture:done', 'fat:done', 'balance:done', 'aroma:now', 'finish:next'], 'built-in order');
  let p = T.cleanPlan({ v: 1, focus: 'Finish', date: '2027-01-03', note: ['One.', 'Two.'], pair: 'tannin' }); eq([p.t, p.how.length, p.note, p.pair, p.done], ['Finish', 3, 'One.\nTwo.', 'tannin', ['texture', 'fat', 'balance', 'aroma']], 'a short plan is enough');
  p = T.cleanPlan({ v: 1, focus: 'salt', title: 'Salt', how: 'Taste before and after.\nWhat woke up?', done: ['texture'] }); eq([p.t, p.how.length, T.focusList(p).pop()], ['Salt', 2, { k: 'salt', t: 'Salt', st: 'now' }], 'a new focus with its own lines');
  [null, [], {}, { v: 1 }, { v: 2, focus: 'aroma' }, { v: 1, focus: 'salt' }].forEach((x) => ok(T.cleanPlan(x) === null, 'ignores ' + JSON.stringify(x)));
  const pn = github({ files: { 'plan.json': { sha: 'p', buf: Buffer.from(JSON.stringify({ v: 1, focus: 'finish', note: 'Try <b>this</b>' })) } } }), L = phone(pn); L.connect(); await L.T.planFetch(true); eq(L.T.plan().focus, 'finish', 'the weekly plan arrives'); L.T.at('learn'); ok(L.T.views.learn().includes('Try &lt;b&gt;this'), 'and is shown as text');
  pn.files['plan.json'].buf = Buffer.from('{bad'); await L.T.planFetch(true); eq(L.T.plan().focus, 'finish', 'a broken plan keeps the last good one'); L.T.at('more'); ok(/could not be read/.test(L.T.views.more()), 'and More says so');
  const M = phone(); await pic(M, 'pmem1'); await pic(M, 'pmem2'); await pic(M, 'pmem3'); add(M, 'food', { what: 'New', date: '2027-03-18' }, ['pmem1']); eq(M.T.memPick(), null, 'too fresh to test');
  const o1 = add(M, 'food', { what: 'Older', date: '2027-01-01' }, ['pmem2']).id, o2 = add(M, 'wine', { what: 'Old', date: '2027-02-01' }, ['pmem3']).id; add(M, 'food', { what: 'No photo', date: '2026-12-01' }); eq(M.T.memPick(), o1, 'oldest first'); M.T.UI.seen = { [o1]: '2027-03-20' }; eq(M.T.memPick(), o2, 'then the one not seen'); M.T.at('learn'); ok(!M.T.views.learn().includes('Old<'), 'the answer stays hidden until asked'); M.T.UI.memOpen = true; ok(M.T.views.learn().includes('Old<'), 'then shows');

  /* ---------- every screen with data ---------- */
  for (const v of Object.keys(A.T.views)) { A.T.at(v); ok(!/undefined|NaN|\[object/.test(A.T.views[v]()), v + ' screen with data'); }
  for (const x of [id, w1, s1]) { A.T.at('log', x); ok(!/undefined|NaN/.test(A.T.views.log()), 'entry screen'); A.T.UI.edit = A.T.toCard(x); ok(!/undefined|NaN/.test(A.T.views.log()), 'edit screen'); A.T.UI.edit = null; }
  console.log(fail ? fail + ' FAILED, ' + pass + ' passed' : 'ALL GREEN (' + pass + ' checks)'); process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASHED', e); process.exit(1); });
