/* Screens, storage and the private paper file. Nothing is sent anywhere: the page's security policy blocks other sites. */
'use strict';
(() => {
  const $ = (q, r = document) => r.querySelector(q), $$ = (q, r = document) => [...r.querySelectorAll(q)], app = $('#app');
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const math = el => { try { renderMathInElement(el, { delimiters: [{ left: '\\(', right: '\\)', display: false }, { left: '\\[', right: '\\]', display: true }], throwOnError: false }); } catch (e) {} };
  const fmtT = s => { s = Math.max(0, s); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
  let tt = 0; function toast(t, btn, fn) { const x = $('#toast'); x.innerHTML = `<span>${esc(t)}</span>`; if (btn) { const b = document.createElement('button'); b.textContent = btn; b.onclick = () => { x.hidden = true; fn(); }; x.append(b); } x.hidden = false; clearTimeout(tt); tt = setTimeout(() => { x.hidden = true; }, btn ? 9000 : 4000); }
  const I = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${{ back: '<path d="M15 5l-7 7 7 7"/>', fwd: '<path d="M9 5l7 7-7 7"/>', undo: '<path d="M8 5L4 9l4 4"/><path d="M4 9h10a5 5 0 010 10H9"/>', redo: '<path d="M16 5l4 4-4 4"/><path d="M20 9H10a5 5 0 000 10h5"/>', list: '<path d="M4 6h16M4 12h16M4 18h16"/>', book: '<path d="M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3z"/><path d="M5 17a3 3 0 013-3h11"/>', more: '<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', check: '<path d="M4 13l5 5L20 7"/>' }[n]}</svg>`;

  // ---------- storage on this device ----------
  let db; const openDB = () => new Promise((ok, no) => { const r = indexedDB.open('pencil-papers', 1); r.onupgradeneeded = () => ['packs', 'img', 'ink', 'state'].forEach(n => r.result.createObjectStore(n)); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const tx = (s, m, fn) => new Promise((ok, no) => { const t = db.transaction(s, m), q = fn(t.objectStore(s)); t.oncomplete = () => ok(q && q.result); t.onerror = t.onabort = () => no(t.error); });
  const get = (s, k) => tx(s, 'readonly', o => o.get(k)), put = (s, k, v) => tx(s, 'readwrite', o => o.put(v, k));
  const everything = async s => { const [k, v] = await Promise.all([tx(s, 'readonly', o => o.getAllKeys()), tx(s, 'readonly', o => o.getAll())]); return Object.fromEntries(k.map((x, i) => [x, v[i]])); };
  const bad = e => toast('This could not be saved on the iPad. Check that it has free storage.');
  let ST = {}; const set = (k, v) => { ST[k] = v; put('state', k, v).catch(bad); };
  // ink is written a moment after each stroke, and at once when the app goes to the background
  const wait = new Map(); let wt = 0;
  const saveInk = (k, s) => { wait.set(k, s); clearTimeout(wt); wt = setTimeout(flush, 250); };
  function flush() { clearTimeout(wt); if (!wait.size) return Promise.resolve(); const l = [...wait]; wait.clear(); return tx('ink', 'readwrite', o => { l.forEach(([k, s]) => s.length ? o.put(s.map(Ink.out), k) : o.delete(k)); }).catch(e => { l.forEach(([k, s]) => wait.has(k) || wait.set(k, s)); bad(e); }); }
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); }); addEventListener('pagehide', flush);
  const urls = new Map(); async function src(k) { const key = P.id + '|' + k; if (!urls.has(key)) { const b = await get('img', key); if (!b) return ''; urls.set(key, URL.createObjectURL(new Blob([b.d], { type: b.t }))); } return urls.get(key); }
  const fillImg = el => Promise.all($$('img[data-k]', el).map(async i => { i.src = await src(i.dataset.k); try { await i.decode(); } catch (e) {} }));
  const img = (k, c = '') => `<img data-k="${esc(k)}" class="${c}" alt="Figure from the question" draggable="false">`;

  // ---------- the open subject ----------
  let P = null, packs = {};
  const K = (...a) => P.id + '|' + a.join('|');
  const mark = (sc, m) => ST[K('m', sc, m)] || {}, setMark = (sc, m, v) => set(K('m', sc, m), v);
  // an item is { t: 'q', id, all } (a typed question) or { t: 'scan', p, i } (a question of a scanned paper)
  function info(it) {
    if (it.t === 'scan') { const p = P.scans.find(x => x.id === it.p), q = p.qs[it.i]; return { it, scan: q, key: `${it.p}.${it.i}`, title: `${p.name}, Question ${q.n}`, tag: 'Official specimen paper', marks: q.marks }; }
    const q = P.q[it.id], parts = q.parts.map((_, i) => i).filter(i => it.all || !q.parts[i].out); return { it, q, parts, key: it.id, title: q.title, tag: q.topic, marks: q.mc ? 1 : parts.reduce((a, i) => a + q.parts[i].marks, 0) };
  }
  function got(x, sc) { const m = mark(sc, x.key); if (x.scan) return m.n || 0; if (x.q.mc) return m.pick === x.q.mc.a && (m.sh || sc !== 's') ? 1 : 0; return x.parts.reduce((a, i) => a + (x.q.parts[i].bands ? (m.b || {})[i] || 0 : Math.min(x.q.parts[i].marks, ((m.t || {})[i] || []).length)), 0); }
  const listOf = ref => { const [k, id] = [ref.slice(0, 1), ref.slice(2)];
    if (k === 's') { const s = P.sections.find(x => x.id === id); return s && { ref, name: s.title, scope: 's', items: s.items }; }
    if (k === 'o') { const p = P.scans.find(x => x.id === id); return p && { ref, name: p.name, scope: 's', items: p.qs.map((_, i) => ({ t: 'scan', p: id, i })) }; }
    const M = (ST[K('timed')] || []).find(x => x.id === id); return M && Object.assign({ ref, M }, M); };
  const num = (x, i) => x.q && (x.q.plain || x.q.read) ? '' : `${i + 1}. `;   // papers with their own lettering show no extra number
  const total = l => l.items.reduce((a, it) => { const x = info(it); a[0] += got(x, l.scope); a[1] += x.marks; return a; }, [0, 0]);

  // ---------- reading a file ----------
  async function openFile(f) {
    if (!f) return; toast('Reading the file…'); let j; try { j = JSON.parse(await f.text()); } catch (e) { return toast('That file is not a paper file or a backup.'); }
    try {
      if (j.format === 'pencil-papers-pack' && j.v === 1) {
        const im = j.img; delete j.img; const old = Object.keys(await everything('packs').catch(() => ({}))).includes(j.id);
        await tx('img', 'readwrite', o => { for (const [k, u] of Object.entries(im)) { const m = /^data:(image\/(?:png|jpeg|webp|svg\+xml));base64,/.exec(u); if (!m) continue; const s = atob(u.slice(m[0].length)), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); o.put({ t: m[1], d: a.buffer }, j.id + '|' + k); } });
        await put('packs', j.id, j); packs[j.id] = j; urls.forEach(u => URL.revokeObjectURL(u)); urls.clear(); if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => 0);
        P = j; set('subject', j.id); home(); toast(old ? `${j.title} is updated. Your writing is still here.` : `${j.title} is ready.`);
      } else if (j.format === 'pencil-papers-backup' && j.v === 1) {
        const have = await everything('ink'); let n = 0; await tx('ink', 'readwrite', o => { for (const [k, s] of Object.entries(j.ink)) if (!have[k]) { s.forEach(a => Ink.inn(a)); o.put(s, k); n++; } });
        await tx('state', 'readwrite', o => { for (const [k, v] of Object.entries(j.state)) if (ST[k] === undefined) { ST[k] = v; o.put(v, k); } }); if (P) home(); toast(`Backup opened. ${n} pieces of writing were added.`);
      } else toast('That file is not a paper file or a backup.');
    } catch (e) { toast(e && e.name === 'QuotaExceededError' ? 'The iPad does not have enough free storage for this file.' : 'The file could not be saved on this iPad.'); }
  }
  $('#file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; openFile(f); }; const pick = () => $('#file').click();
  async function backup() {
    await flush(); const d = new Date(), name = `papers-backup-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`;
    const f = new File([JSON.stringify({ format: 'pencil-papers-backup', v: 1, at: Date.now(), ink: await everything('ink'), state: ST })], name, { type: 'application/json' });
    try { if (navigator.canShare && navigator.canShare({ files: [f] })) await navigator.share({ files: [f] }); else { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); } set('backup', Date.now()); toast('Backup made. Keep it in Files.'); if (!Q) home(); } catch (e) { if (e.name !== 'AbortError') toast('The backup could not be made. Tap Back up again.'); }
  }

  // ---------- first screen and front page ----------
  const standalone = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches, apple = /iPad|iPhone/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function welcome(anyway) {
    leave(); const step = apple && !standalone && !anyway;
    app.innerHTML = `<main class="hello"><img src="icon-192.png" alt="" width="96" height="96"><h1>Pencil Papers</h1>${step ? `<ol><li>Tap the <b>Share</b> button in Safari.</li><li>Tap <b>Add to Home Screen</b>, then <b>Add</b>.</li><li>Open <b>Papers</b> from your Home Screen.</li></ol><p>Do this first. The Home Screen app keeps its own papers and writing.</p><button class="quiet" id="any">Use it in Safari instead</button>`
      : `<p>Choose your paper file once. It stays on this iPad and works without internet.</p><button class="main" id="pick">Choose paper file</button>`}</main>`;
    if ($('#pick')) $('#pick').onclick = pick; if ($('#any')) $('#any').onclick = () => welcome(true);
  }
  const bar = (a, b) => `<span class="pb"><i style="width:${b ? Math.round(100 * a / b) : 0}%"></i></span>`;
  function home() {
    leave(); const last = ST[K('last')], L = last && listOf(last.ref), T = (ST[K('timed')] || []), now = T.find(t => !t.handed), bk = ST.backup, x = L && L.items[last.i] && info(L.items[last.i]);
    const row = s => { const l = listOf('s:' + s.id), t = total(l); return `<button class="row" data-l="s:${esc(s.id)}"><b>${esc(s.title)}</b><span>${l.items.filter(i => !(P.q[i.id] || {}).read).length} questions</span>${bar(...t)}<em>${t[0]} / ${t[1]}</em></button>`; };
    app.innerHTML = `<main class="home"><header><h1>${esc(P.title)}</h1><p>${esc(P.sub || '')}</p>${Object.keys(packs).length > 1 ? `<div class="subj" role="group" aria-label="Subject">${Object.values(packs).map(p => `<button data-s="${esc(p.id)}" aria-pressed="${p.id === P.id}">${esc(p.short || p.title)}</button>`).join('')}</div>` : ''}</header>
      ${now ? `<button class="cont" data-l="t:${now.id}"><span>Timed paper is running</span><b>${esc(now.name)}</b></button>` : x ? `<button class="cont" data-l="${esc(last.ref)}" data-i="${last.i}"><span>Carry on where you stopped</span><b>${esc(x.title)}</b><span>${esc(L.name)}, question ${last.i + 1} of ${L.items.length}</span></button>` : ''}
      <section><h2>${esc(P.head || 'Questions by topic')}</h2>${P.sections.filter(s => !s.extra).map(row).join('')}</section>
      ${P.timed.length ? `<section><h2>Timed papers</h2><div class="cards">${P.timed.filter(t => !t.extra).map(t => `<button data-t="${esc(t.id)}"><b>${esc(t.name)}</b><span>${esc(t.sub)}</span></button>`).join('')}</div></section>` : ''}
      ${P.scans.length ? `<section><h2>Official IB specimen papers</h2><div class="cards">${P.scans.map(p => { const t = total(listOf('o:' + p.id)); return `<button data-l="o:${esc(p.id)}"><b>${esc(p.name)}</b><span>${esc(p.info)}</span><span>${t[0]} / ${t[1]} marks</span></button>`; }).join('')}</div></section>` : ''}
      ${T.filter(t => t.handed).length ? `<section><h2>Papers you finished</h2>${T.filter(t => t.handed).slice(-6).reverse().map(t => { const s = total(listOf('t:' + t.id)); return `<button class="row" data-r="t:${t.id}"><b>${esc(t.name)}</b><span>${new Date(t.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}</span>${bar(...s)}<em>${s[0]} / ${s[1]}</em></button>`; }).join('')}</section>` : ''}
      ${P.sections.some(s => s.extra) || P.timed.some(s => s.extra) ? `<details><summary>Not on your final</summary>${P.sections.filter(s => s.extra).map(row).join('')}<div class="cards">${P.timed.filter(t => t.extra).map(t => `<button data-t="${esc(t.id)}"><b>${esc(t.name)}</b><span>${esc(t.sub)}</span></button>`).join('')}</div></details>` : ''}
      <section class="foot"><button id="bk">Back up my writing</button><button id="add">Open a paper file or backup</button><p>${bk ? `Last backup: ${new Date(bk).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}.` : 'No backup yet.'} Your writing is only on this iPad. Removing the app from the Home Screen deletes it, so make a backup now and then.</p><p>${esc(P.note || '')}</p></section></main>`;
    $$('[data-l]').forEach(b => { b.onclick = () => openList(b.dataset.l, b.dataset.i ? +b.dataset.i : null); }); $$('[data-r]').forEach(b => { b.onclick = () => result(b.dataset.r); }); $$('[data-t]').forEach(b => { b.onclick = () => ready(b.dataset.t); }); $$('[data-s]').forEach(b => { b.onclick = () => { P = packs[b.dataset.s]; set('subject', P.id); home(); }; });
    $('#bk').onclick = backup; $('#add').onclick = pick; scrollTo(0, 0);
  }

  // ---------- timed papers ----------
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  function mix(t) {   // whole questions that add up to the marks of a real paper, short ones first
    const mc = shuffle(t.mc || []).slice(0, t.mcN || 0).map(id => ({ t: 'q', id })); if (t.fixed) return mc.concat(t.fixed);
    const all = t.pool.map(id => info({ t: 'q', id })).filter(x => x.marks); let best = [], bs = 1e9;
    for (let k = 0; k < 600 && bs > 0; k++) { const s = []; let m = 0; for (const x of shuffle(all)) if (m + x.marks <= t.marks + 2) { s.push(x); m += x.marks; } const hl = s.filter(x => !x.q.sl).reduce((a, x) => a + x.marks, 0), sc = Math.max(0, Math.abs(m - t.marks) - 2) * 5 + (t.hl && hl * 2 < m ? 20 : 0) + Math.max(0, 4 - new Set(s.map(x => x.q.th)).size) * 6; if (sc < bs) { bs = sc; best = s; } }
    return mc.concat(best.sort((a, b) => a.marks - b.marks).map(x => x.it));
  }
  function ready(id) {
    const t = P.timed.find(x => x.id === id), run = (ST[K('timed')] || []).some(x => !x.handed); const d = sheet(`<h2>${esc(t.name)}</h2><p>${esc(t.sub)}</p><p>The clock starts when you press Start. Answers and marks open after you hand in.</p>${run ? '<p><b>Another timed paper is still running. Starting this one hands it in.</b></p>' : ''}<div class="btns"><button class="main" data-go>Start</button><button data-x>Cancel</button></div>`);
    $('[data-go]', d).onclick = () => { d.remove(); const T = (ST[K('timed')] || []).map(x => x.handed ? x : Object.assign({}, x, { handed: Date.now() })), M = { id: Date.now().toString(36), name: t.name, at: Date.now(), end: Date.now() + t.mins * 60000, items: t.pool || t.fixed ? mix(t) : t.items }; M.scope = 't' + M.id; set(K('timed'), T.concat(M)); openList('t:' + M.id, 0); };
  }
  function sheet(html) { const d = document.createElement('div'); d.className = 'dim'; d.innerHTML = `<div class="dlg" role="dialog" aria-modal="true">${html}</div>`; d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-x]')) d.remove(); }); document.body.append(d); const b = $('button', d); if (b) b.focus(); return d; }
  function handIn(auto) { const id = L.M.id; set(K('timed'), ST[K('timed')].map(x => x.id === id ? Object.assign({}, x, { handed: Date.now() }) : x)); result('t:' + id); if (auto) toast('Time is up. Your paper was handed in.'); }
  function result(ref) {
    const l = listOf(ref); leave(); const t = total(l);
    app.innerHTML = `<main class="home"><header><button class="quiet" id="hm">${I('back')} All papers</button><h1>${esc(l.name)}</h1><p class="big">${t[0]} / ${t[1]} marks</p><p>Open each question, check it against the answer and tick the lines you had.</p></header><section>${l.items.map((it, i) => { const x = info(it), g = got(x, l.scope); return x.q && x.q.read ? '' : `<button class="row" data-i="${i}"><b>${num(x, i)}${esc(x.title)}</b><span>${esc(x.tag)}</span>${bar(g, x.marks)}<em>${g} / ${x.marks}</em></button>`; }).join('')}</section></main>`;
    $('#hm').onclick = home; $$('[data-i]').forEach(b => { b.onclick = () => openList(ref, +b.dataset.i); }); scrollTo(0, 0);
  }

  // ---------- one question on the screen ----------
  let L = null, Q = null, clock = 0, side = '', turn = 0;
  function leave() { flush(); clearInterval(clock); Ink.close(); L = Q = null; side = ''; turn++; $$('.dim').forEach(d => d.remove()); document.body.className = ''; }
  function openList(ref, i) {
    const l = listOf(ref); if (!l) return home(); if (l.M && !l.M.handed && l.M.end <= Date.now()) { L = l; return handIn(true); }
    if (i == null) { const n = l.items.findIndex(it => !got(info(it), l.scope)); i = ST[K('last')] && ST[K('last')].ref === ref ? ST[K('last')].i : Math.max(0, n); }
    leave(); L = l; document.body.className = 'desk'; const locked = l.M && !l.M.handed;
    app.innerHTML = `<div class="top"><button id="hm" aria-label="All papers">${I('back')}</button><button id="ls" class="ttl"><b></b><span></span></button><span id="clk" role="timer"></span><button id="bo" aria-label="${esc(P.book ? P.book.title : '')}" ${P.book ? '' : 'hidden'}>${I('book')}</button><button id="mo" aria-label="More">${I('more')}</button>${locked ? '<button id="hi" class="main">Hand in</button>' : '<button id="an" class="main">Answer</button>'}</div>
      <div class="mid"><div class="stage" id="stage"><div class="sizer"><div class="paper"></div></div><div class="ends"><button id="pv2">${I('back')} Previous</button><button id="nx2">Next question ${I('fwd')}</button></div></div><aside id="side" hidden></aside></div>
      <button class="flip l" id="pv" aria-label="Previous question">${I('back')}</button><button class="flip r" id="nx" aria-label="Next question">${I('fwd')}</button>${palette()}`;
    $('#hm').onclick = () => l.M && l.M.handed ? result(ref) : home(); $('#ls').onclick = () => panel('list'); $('#bo').onclick = () => panel('book'); $('#mo').onclick = more; if ($('#an')) $('#an').onclick = () => panel('answer');
    if ($('#hi')) $('#hi').onclick = () => { const d = sheet('<h2>Hand in this paper?</h2><p>You cannot go back to writing under the clock. The answers open so you can mark it.</p><div class="btns"><button class="main" data-go>Hand in</button><button data-x>Keep writing</button></div>'); $('[data-go]', d).onclick = () => { d.remove(); handIn(); }; };
    ['#pv', '#pv2'].forEach(b => { $(b).onclick = () => go(Q.i - 1); }); ['#nx', '#nx2'].forEach(b => { $(b).onclick = () => go(Q.i + 1); }); bindPalette();
    if (locked) { const tick = () => { const s = Math.round((l.M.end - Date.now()) / 1000); $('#clk').textContent = fmtT(s); $('#clk').classList.toggle('low', s < 300); if (s <= 0) handIn(true); }; clock = setInterval(tick, 1000); tick(); }
    go(i);
  }
  const rows = (m, extra) => Math.max(5, m * 3 + 1) + (extra || 0);
  const space = (b, m) => `<div class="space" data-rows="${m}" style="height:${rows(m, (mark(L.scope, Q.x.key).sp || {})[b]) * 34}px"></div><button class="moresp" data-more="${b}">+ More space</button>`;
  function paper() {
    const { x } = Q, n = Q.i + 1;
    if (x.scan) return x.scan.pages.map((k, i) => `<div class="blk scan" data-b="g${i}">${img(k)}</div>`).join('') + `<div class="blk" data-b="w"><p class="wk">Space for your working</p>${space('w', 5)}</div>`;
    const q = x.q, hid = q.parts.filter((p, i) => !x.parts.includes(i) && p.lab).map(p => `(${p.lab})`), secret = L.M && !L.M.handed;
    return `<div class="blk" data-b="s">${q.read ? '' : `<div class="qh">${q.plain ? '' : `<b>${n}.</b> `}[Maximum mark: ${x.marks}]${secret ? '' : `<span>${esc(q.topic)}</span>`}</div>`}${hid.length && q.ctxin ? q.ctxin : q.ctx || ''}${(q.figs || []).map(k => img(k)).join('')}${hid.length ? `<p class="hid">Part${hid.length > 1 ? 's' : ''} ${hid.join(', ')} ${hid.length > 1 ? 'are' : 'is'} not on your final, so ${hid.length > 1 ? 'they are' : 'it is'} left out.</p>` : ''}${q.mc ? options(x) : ''}</div>`
      + (q.mc ? `<div class="blk" data-b="w"><p class="wk">Space for your working</p>${space('w', 2)}</div>` : '') + x.parts.map(i => { const p = q.parts[i]; return `<div class="blk" data-b="p${i}">${p.pre ? `<div class="pre">${p.pre}</div>` : ''}<div class="pq">${p.lab ? `<span class="lab">(${esc(p.lab)})</span>` : ''}<div class="txt">${p.q}</div><span class="mk">[${p.marks}]</span></div>${(p.fig || []).map(k => img(k)).join('')}${space('p' + i, p.room || p.marks)}</div>`; }).join('');
  }
  const LET = 'ABCDEFGH';
  function options(x) { const c = x.q.mc, pk = mark(L.scope, x.key).pick, row = o => c.cols ? o.map(z => `<span class="cell">${z}</span>`).join('') : `<span>${o}</span>`; return `<div class="opt${c.cols ? ' tab' : ''}">${c.cols ? `<div class="oh"><b></b>${row(c.cols)}</div>` : ''}${c.ch.map((o, i) => `<button data-pick="${i}" aria-pressed="${pk === i}"><b>${LET[i]}</b>${row(o)}</button>`).join('')}</div>`; }
  function choose(i) { const v = Object.assign({}, mark(L.scope, Q.x.key), { pick: i }); setMark(L.scope, Q.x.key, v); $$('[data-pick]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.pick === i)); if (side === 'answer') answers($('#side .sb')); }
  async function go(i) {
    if (i < 0 || i >= L.items.length) return toast(i < 0 ? 'This is the first question.' : 'This is the last question.'); const me = ++turn; flush(); Ink.close(); const x = info(L.items[i]); Q = { i, x };
    if (!(L.M && L.M.handed)) set(K('last'), { ref: L.ref, i });
    const secret = L.M && !L.M.handed; $('#ls b').textContent = secret ? L.name : x.title; $('#ls span').textContent = `Question ${i + 1} of ${L.items.length}`; $('#pv').disabled = $('#pv2').disabled = !i; $('#nx').disabled = $('#nx2').disabled = i === L.items.length - 1;
    const st = $('#stage'), pp = $('.paper', st); st.scrollTop = 0; pp.className = 'paper ' + (ST.rule || 'lines'); pp.innerHTML = paper(); math(pp); if (side) panel(side, true);
    const blocks = $$('.blk', pp).map(el => ({ el, key: K('k', L.scope, x.key, el.dataset.b), b: el.dataset.b })); const [ink] = await Promise.all([Promise.all(blocks.map(b => wait.has(b.key) ? null : get('ink', b.key))), fillImg(pp)]); if (me !== turn) return;
    blocks.forEach((b, j) => { try { b.s = ink[j] ? ink[j].map(Ink.inn) : []; } catch (e) { b.s = []; } });
    Ink.open({ sc: st, sizer: $('.sizer', st), el: pp, blocks, save: saveInk, room: b => room(b.b, 6) }); $$('[data-more]', pp).forEach(b => { b.onclick = () => room(b.dataset.more, 8); }); $$('[data-pick]', pp).forEach(b => { b.onclick = () => choose(+b.dataset.pick); });
  }
  function room(b, n) { const s = $(`.blk[data-b="${b}"] .space`); if (!s) return; const m = Object.assign({}, mark(L.scope, Q.x.key)); m.sp = Object.assign({}, m.sp); m.sp[b] = (m.sp[b] || 0) + n; setMark(L.scope, Q.x.key, m); s.style.height = rows(+s.dataset.rows, m.sp[b]) * 34 + 'px'; }

  // ---------- side panel: answer, question list, formula booklet ----------
  function panel(what, keep) {
    const s = $('#side'); document.body.classList.toggle('docked', side !== what || !!keep); if (side === what && !keep) { side = ''; s.hidden = true; return; } const y = keep && what !== 'answer' ? s.querySelector('.sb').scrollTop : 0; if (keep && what === 'book') return; side = what; s.hidden = false;
    s.innerHTML = `<div class="sh"><b>${{ answer: 'Answer', list: L.name, book: P.book && P.book.title }[what]}</b><button aria-label="Close">${I('x')}</button></div><div class="sb"></div>`; $('.sh button', s).onclick = () => panel(side); const b = $('.sb', s);
    if (what === 'list') { b.innerHTML = L.items.map((it, i) => { const x = info(it), g = got(x, L.scope); return `<button class="row" data-i="${i}" aria-current="${i === Q.i}"><b>${num(x, i)}${L.M && !L.M.handed && !(x.q && (x.q.read || x.q.plain)) ? `${x.marks} marks` : esc(x.title)}</b>${(L.M && !L.M.handed) || (x.q && x.q.read) ? '' : `${bar(g, x.marks)}<em>${g} / ${x.marks}</em>`}</button>`; }).join(''); $$('[data-i]', b).forEach(r => { r.onclick = () => { if (innerWidth < 1000) panel('list'); go(+r.dataset.i); }; }); }
    else if (what === 'book') { b.innerHTML = `<select aria-label="Go to section">${P.book.secs.map((x, i) => `<option value="${i}">${esc(x.t)}</option>`).join('')}</select>${P.book.secs.map((x, i) => `<section id="bs${i}" class="bk-body"><h3>${esc(x.t)}</h3>${x.html}</section>`).join('')}`; if (P.book.css) { const c = document.createElement('style'); c.textContent = P.book.css; b.prepend(c); } math(b); $('select', b).onchange = e => $('#bs' + e.target.value).scrollIntoView(); }
    else answers(b);
    b.scrollTop = y;
  }
  const lesson = k => { const l = P.les[k]; return l ? `<details><summary>Lesson: ${esc(l.title)}</summary><div>${l.html}</div></details>` : ''; };
  // long answers are marked by band: choose the band, then the exact mark inside it
  const range = b => b[0].split('–').map(Number);
  const bands = (p, i, n) => `<div class="bands"><b>Which band fits best?</b>${p.bands.map(b => { const [lo, hi] = range(b), on = n >= lo && n <= hi; return `<button data-n="${i}.${lo}" aria-pressed="${on}"><b>${b[0]}</b><span>${b[1]}</span></button>${on ? `<div class="seg" role="group" aria-label="Exact mark">${Array.from({ length: hi - lo + 1 }, (_, k) => `<button data-n="${i}.${lo + k}" aria-pressed="${n === lo + k}">${lo + k}</button>`).join('')}</div>` : ''}`; }).join('')}</div>`;
  function answers(b) {
    const { x } = Q, sc = L.scope, m = () => Object.assign({ t: {}, sh: {} }, mark(sc, x.key)), up = v => { setMark(sc, x.key, v); };
    if (x.scan) {
      const d = m(); b.innerHTML = `<div class="give"><span>Your mark</span><button data-d="-1" aria-label="One less">−</button><b>${d.n || 0} / ${x.marks}</b><button data-d="1" aria-label="One more">+</button></div>${d.sh.a || (L.M && L.M.handed) ? x.scan.ms.map(k => img(k, 'ms')).join('') : '<button class="main wide" data-sh>Show the markscheme</button>'}`;
      fillImg(b); $$('[data-d]', b).forEach(z => { z.onclick = () => { const v = m(); v.n = Math.max(0, Math.min(x.marks, (v.n || 0) + +z.dataset.d)); up(v); $('.give b', b).textContent = `${v.n} / ${x.marks}`; }; }); if ($('[data-sh]', b)) $('[data-sh]', b).onclick = () => { const v = m(); v.sh = { a: 1 }; up(v); answers(b); }; return;
    }
    if (x.q.mc) { const d = m(), c = x.q.mc, on = d.sh.a || (L.M && L.M.handed);
      b.innerHTML = on ? `<p class="fin">The answer is ${LET[c.a]}. ${d.pick === c.a ? 'You chose it.' : d.pick == null ? 'You did not choose one.' : `You chose ${LET[d.pick]}.`}</p>${x.q.why ? `<p class="how">${x.q.why}</p>` : ''}<ol>${c.steps.map(z => `<li>${z}</li>`).join('')}</ol>${c.trap ? `<p><b>Why not the others:</b> ${c.trap}</p>` : ''}${(x.q.les || []).map(lesson).join('')}` : '<p class="how">Choose an answer on the page first.</p><button class="main wide" data-sh>Check my answer</button>';
      math(b); if (!on) $('[data-sh]', b).onclick = () => { const v = m(); v.sh = { a: 1 }; up(v); answers(b); }; return; }
    if (x.q.read) { b.innerHTML = '<p class="how">Nothing to answer here. Read, and mark the text with the pen or highlighter if you like.</p>'; return; }
    const d = m(), all = L.M && L.M.handed; b.innerHTML = `${x.q.idea ? `<details><summary>Stuck? The idea behind this question</summary><div>${x.q.idea}</div></details>` : ''}${x.parts.map(i => { const p = x.q.parts[i], on = d.sh[i] || all, t = d.t[i] || [];
      return `<section class="ap"><h3>${p.lab ? `(${esc(p.lab)})` : 'Answer'} <span>${p.marks} mark${p.marks > 1 ? 's' : ''}</span></h3>${on ? `<p class="how">${p.bands ? 'Tick what you wrote. Your mark comes from the bands below, not from the ticks.' : 'Tick each line you had. One tick is one mark.'}</p>${p.ms.map((s, j) => s.startsWith('<i>') ? `<p class="nt">${s}</p>` : `<label class="tk"><input type="checkbox" data-t="${i}.${j}" ${t.includes(j) ? 'checked' : ''}><span>${s}</span></label>`).join('')}${p.bands ? bands(p, i, (d.b || {})[i]) : ''}${p.ans ? `<p class="fin">Final answer: ${p.ans}</p>` : ''}${(p.afig || []).map(k => img(k)).join('')}${p.steps && p.steps.length ? `<details open><summary>${p.model ? 'Model answer' : 'Walkthrough'}</summary>${p.model ? `<div>${p.steps.map(s => `<div class="mp">${s}</div>`).join('')}</div>` : `<ol>${p.steps.map(s => `<li>${s}</li>`).join('')}</ol>`}</details>` : ''}${p.tip ? `<p><b>Good to know:</b> ${p.tip}</p>` : ''}` : `<button class="wide" data-sh="${i}">Show the answer${p.lab ? ` to (${esc(p.lab)})` : ''}</button>`}${(p.les || []).map(lesson).join('')}</section>`; }).join('')}<div class="give"><span>Your marks</span><b>${got(x, sc)} / ${x.marks}</b></div>`;
    math(b); fillImg(b); $$('[data-sh]', b).forEach(z => { z.onclick = () => { const v = m(), y = b.scrollTop; v.sh = Object.assign({}, v.sh, { [z.dataset.sh]: 1 }); up(v); answers(b); b.scrollTop = y; }; });
    $$('[data-n]', b).forEach(z => { z.onclick = () => { const [i, n] = z.dataset.n.split('.').map(Number), v = m(), y = b.scrollTop; v.b = Object.assign({}, v.b, { [i]: n }); up(v); const open = $$('details', b).map(e => e.open); answers(b); $$('details', b).forEach((e, j) => { e.open = open[j]; }); b.scrollTop = y; }; });
    $$('[data-t]', b).forEach(c => { c.onchange = () => { const [i, j] = c.dataset.t.split('.').map(Number), v = m(); v.t = Object.assign({}, v.t); let l = (v.t[i] || []).filter(q => q !== j); if (c.checked) { if (!x.q.parts[i].bands && l.length >= x.q.parts[i].marks) { c.checked = false; return toast(`This part has ${x.q.parts[i].marks} mark${x.q.parts[i].marks > 1 ? 's' : ''}.`); } l = l.concat(j); } v.t[i] = l; up(v); $('.give b', b).textContent = `${got(x, sc)} / ${x.marks}`; }; });
  }

  // ---------- pen tools ----------
  const pen = (id, name, body) => `<button class="pen" data-tool="${id}" aria-label="${name}"><svg viewBox="0 0 40 78" aria-hidden="true">${body}</svg></button>`;
  const palette = () => `<div class="pal" role="toolbar" aria-label="Drawing tools"><button data-a="undo" aria-label="Undo">${I('undo')}</button><button data-a="redo" aria-label="Redo">${I('redo')}</button><i></i>
    ${pen('pen', 'Pen', '<path class="ink" d="M20 3l4 12h-8z"/><path d="M16 15h8l5 17H11z" fill="#e9e9ec"/><path d="M11 32h18v46H11z" fill="#fff"/><path class="ink" d="M11 46h18v6H11z"/><path d="M20 3l9 29v46H11V32z" fill="none" stroke="#b9bbc2"/>')}
    ${pen('mark', 'Highlighter', '<path class="ink" d="M14 6l12-3v13H14z"/><path d="M12 16h16l3 14H9z" fill="#e9e9ec"/><path d="M9 30h22v48H9z" fill="#fff"/><path class="ink" d="M9 44h22v9H9z"/><path d="M14 16V6l12-3v13h2l3 14v48H9V30l3-14z" fill="none" stroke="#b9bbc2"/>')}
    ${pen('erase', 'Eraser', '<path d="M10 14a10 10 0 0120 0v16H10z" fill="#f4a6b4"/><path d="M9 30h22v10H9z" fill="#c9cbd1"/><path d="M9 40h22v38H9z" fill="#fff"/><path d="M10 30V14a10 10 0 0120 0v16h1v48H9V30z" fill="none" stroke="#b9bbc2"/>')}<i></i><span class="opts"></span></div>`;
  const saveTool = () => set('tool', Object.assign({}, Ink.tool));
  function bindPalette() {
    const p = $('.pal'), T = Ink.tool, draw = () => {
      $$('.pen', p).forEach(b => { b.setAttribute('aria-pressed', b.dataset.tool === T.t); b.style.setProperty('--ink', b.dataset.tool === 'mark' ? Ink.MARKS[T.m] : Ink.PENS[T.c]); }); const mk = T.t === 'mark', o = $('.opts', p), c = mk ? Ink.MARKS : Ink.PENS, n = mk ? ['Yellow', 'Blue', 'Pink', 'Green', 'Orange'] : ['Black', 'Blue', 'Red', 'Green', 'Purple'];
      o.innerHTML = T.t === 'erase' ? `<button class="er" data-e="line" aria-pressed="${T.er === 'line'}">Whole lines</button><button class="er" data-e="part" aria-pressed="${T.er === 'part'}">Only what I touch</button>` : c.map((x, i) => `<button class="dot" data-c="${i}" aria-label="${n[i]}" aria-pressed="${(mk ? T.m : T.c) === i}"><s style="background:${x}"></s></button>`).join('') + '<i></i>' + [0, 1, 2].map(i => `<button class="th" data-z="${i}" aria-label="${['Thin', 'Medium', 'Thick'][i]}" aria-pressed="${(mk ? T.msize : T.size) === i}"><u style="height:${(mk ? [8, 12, 18] : [2, 4, 7])[i]}px"></u></button>`).join('');
    };
    p.onclick = e => { const b = e.target.closest('button'); if (!b) return; const d = b.dataset, mk = T.t === 'mark'; if (d.a === 'undo') return Ink.undo(); if (d.a === 'redo') return Ink.redo(); if (d.tool) T.t = d.tool; else if (d.c) T[mk ? 'm' : 'c'] = +d.c; else if (d.z) T[mk ? 'msize' : 'size'] = +d.z; else if (d.e) T.er = d.e; draw(); saveTool(); };
    const ud = () => { const [u, r] = Ink.can(); $('[data-a=undo]', p).disabled = !u; $('[data-a=redo]', p).disabled = !r; }; Ink.onchange = ud; ud(); draw();
  }
  function more() {
    const r = ST.rule || 'lines', d = sheet(`<h2>This page</h2><h3>Writing space</h3><div class="seg">${[['lines', 'Lines'], ['grid', 'Squares'], ['blank', 'Blank']].map(([k, n]) => `<button data-r="${k}" aria-pressed="${k === r}">${n}</button>`).join('')}</div><h3>Drawing</h3><div class="seg"><button data-f="0" aria-pressed="${!Ink.finger}">Apple Pencil only</button><button data-f="1" aria-pressed="${Ink.finger}">Finger draws too</button></div><p>Hold the Pencil still at the end of a line to make it straight. Pinch to zoom.</p><div class="btns"><button data-clr>Clear the writing on this question</button><button data-x>Done</button></div>`);
    $$('[data-r]', d).forEach(b => { b.onclick = () => { set('rule', b.dataset.r); $('.paper').className = 'paper ' + b.dataset.r; $$('[data-r]', d).forEach(x => x.setAttribute('aria-pressed', x === b)); }; }); $$('[data-f]', d).forEach(b => { b.onclick = () => { Ink.finger = b.dataset.f === '1'; set('finger', Ink.finger); $$('[data-f]', d).forEach(x => x.setAttribute('aria-pressed', x === b)); }; });
    $('[data-clr]', d).onclick = () => { d.remove(); if (Ink.clear()) toast('Writing cleared.', 'Undo', Ink.undo); else toast('There is no writing on this question.'); };
  }

  // ---------- start ----------
  (async () => {
    try { db = await openDB(); } catch (e) { app.innerHTML = '<main class="hello"><h1>Pencil Papers</h1><p>This browser does not let the app save on the device. Turn off Private Browsing and open it again.</p></main>'; return; }
    ST = await everything('state'); packs = await everything('packs'); if (ST.tool) Object.assign(Ink.tool, ST.tool); Ink.finger = !!ST.finger; P = packs[ST.subject] || Object.values(packs)[0] || null; if (P) home(); else welcome();
  })();
  if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => 0);
})();
