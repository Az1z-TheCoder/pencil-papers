/* Ink engine. The page is laid out at a fixed width of 1000 units and scaled to the screen, so writing never drifts
   away from the text under it. Ink belongs to a block (one part of a question), so it moves with that part.
   Stroke: { t: 0 pen | 1 marker, c: colour, w: width, p: [x, y, pressure 0-15, ...] } with x, y, w in 1/5 units.
   Strokes are never changed in place, so undo only has to remember the lists before and after. */
'use strict';
const Ink = (() => {
  const W = 1000, TH = 600, U = 5;
  const PENS = ['#111111', '#1747c4', '#c81e1e', '#19793a', '#7a2fb5'], MARKS = ['#ffd60a', '#5ac8fa', '#ff7ab0', '#7ee081', '#ffb066'];
  const dpr = () => Math.min(2, window.devicePixelRatio || 1);

  // ---- compact storage ----
  const A = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ!#$%()*+,-./:;=?@[]^_{|}~', B = A.length, MID = B >> 1, IX = {};
  [...A].forEach((c, i) => { IX[c] = i; });
  const enc = d => { const v = d + MID; if (v >= 0 && v < B) return A[v]; let n = d + 300000, s = ''; for (let k = 0; k < 4; k++) { s = A[n % B] + s; n = Math.floor(n / B); } return '&' + s; };
  function pack(p) { let s = '', x = 0, y = 0; for (let i = 0; i < p.length; i += 3) { s += enc(p[i] - x) + enc(p[i + 1] - y) + A[p[i + 2]]; x = p[i]; y = p[i + 1]; } return s; }
  function unpack(s) {
    const p = []; let k = 0, x = 0, y = 0;
    const n = () => { if (s[k] !== '&') return IX[s[k++]] - MID; let v = 0; for (let j = 1; j < 5; j++) v = v * B + IX[s[k + j]]; k += 5; return v - 300000; };
    while (k < s.length) { x += n(); y += n(); p.push(x, y, IX[s[k++]]); } return p;
  }
  const out = s => [s.t, s.c, s.w, s.z || (s.z = pack(s.p))], inn = a => ({ t: a[0] ? 1 : 0, c: a[1] | 0, w: +a[2] || 10, z: a[3], p: unpack(a[3]) });

  // ---- drawing ----
  const width = (k, i) => k.t ? k.w : k.w * (.5 + k.p[i + 2] / 15);
  const style = (g, k) => { g.lineCap = g.lineJoin = 'round'; g.strokeStyle = g.fillStyle = (k.t ? MARKS : PENS)[k.c] || PENS[0]; g.globalAlpha = k.t ? .42 : 1; };
  const mid = (p, i) => [(p[i] + p[i + 3]) / 2, (p[i + 1] + p[i + 4]) / 2];
  function segs(g, k, from, to) {   // pen pieces: point i is the control point between the two midpoints around it
    const p = k.p; for (let i = from; i < to; i += 3) { const a = i === 3 ? [p[0], p[1]] : mid(p, i - 3), last = i === p.length - 3, b = last ? [p[i], p[i + 1]] : mid(p, i); g.lineWidth = width(k, i); g.beginPath(); g.moveTo(a[0], a[1]); g.quadraticCurveTo(p[i], p[i + 1], b[0], b[1]); g.stroke(); }
  }
  function stroke(g, k) {
    const p = k.p, n = p.length; style(g, k);
    if (n === 3) { g.beginPath(); g.arc(p[0], p[1], width(k, 0) * .6, 0, 7); g.fill(); }
    else if (k.t) { g.lineWidth = k.w; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 3; i < n - 3; i += 3) { const b = mid(p, i); g.quadraticCurveTo(p[i], p[i + 1], b[0], b[1]); } g.lineTo(p[n - 3], p[n - 2]); g.stroke(); }
    else segs(g, k, 3, n);
    g.globalAlpha = 1;
  }
  const box = k => { if (k.b) return k.b; let a = 1e9, b = 1e9, c = -1e9, d = -1e9; const p = k.p; for (let i = 0; i < p.length; i += 3) { if (p[i] < a) a = p[i]; if (p[i] > c) c = p[i]; if (p[i + 1] < b) b = p[i + 1]; if (p[i + 1] > d) d = p[i + 1]; } const m = k.w; return k.b = [a - m, b - m, c + m, d + m]; };

  // ---- the page on the screen ----
  let pg = null;   // { sc: scroller, sizer, el, blocks: [{ key, el, top, h, s: strokes }], tiles, s, z, save, room }
  const tool = { t: 'pen', c: 0, m: 0, size: 1, msize: 1, er: 'line' }, SIZES = [6, 10, 16], MS = [60, 90, 140];
  let undo = [], redo = [], onchange = () => {}, finger = false;

  function open(o) { close(); pg = Object.assign({ tiles: [], s: 1, z: 1 }, o); pg.ro = new ResizeObserver(() => layout()); pg.ro.observe(pg.el); pg.ro.observe(pg.sc); pg.sc.addEventListener('scroll', scrolled, { passive: true }); undo = []; redo = []; layout(); onchange(); }
  function close() { if (!pg) return; if (cur) finish(null); pg.ro.disconnect(); pg.sc.removeEventListener('scroll', scrolled); pg.tiles.forEach(free); pg = null; }
  const free = t => { t.cv.width = t.cv.height = 0; t.q = 0; };
  const fit = () => Math.min(pg.sc.clientWidth - 16, 1120) / W;
  function layout() {
    if (!pg || !pg.sc.clientWidth) return; const f = pg.sc, s = fit() * pg.z, old = pg.s, H = pg.el.offsetHeight;
    if (old !== s && pg.H) { const y = (f.scrollTop + f.clientHeight / 3) / old; pg.s = s; size(H); f.scrollTop = y * s - f.clientHeight / 3; } else { pg.s = s; size(H); }
    pg.H = H; pg.blocks.forEach(b => { b.top = b.el.offsetTop; b.h = b.el.offsetHeight; });
    const n = Math.ceil(H / TH); while (pg.tiles.length < n) { const cv = document.createElement('canvas'); cv.className = 'tile'; cv.width = cv.height = 0; pg.el.append(cv); pg.tiles.push({ cv, q: 0 }); } while (pg.tiles.length > n) { const t = pg.tiles.pop(); free(t); t.cv.remove(); }
    pg.tiles.forEach((t, i) => { t.top = i * TH; t.h = Math.min(TH, H - i * TH); t.cv.style.top = t.top + 'px'; t.cv.style.height = t.h + 'px'; t.dirty = true; }); paint();
  }
  function size(H) { pg.el.style.transform = `scale(${pg.s})`; pg.sizer.style.width = W * pg.s + 'px'; pg.sizer.style.height = H * pg.s + 'px'; }
  let scrollAt = 0; function scrolled() { scrollAt = performance.now(); paint(); }
  let pf = 0; const paint = () => { pf = pf || requestAnimationFrame(() => { pf = 0; tiles(); }); };
  function tiles() {
    if (!pg) return; const y0 = pg.sc.scrollTop / pg.s, y1 = y0 + pg.sc.clientHeight / pg.s, pad = TH * .7;
    pg.tiles.forEach(t => {
      if (t.top > y1 + pad || t.top + t.h < y0 - pad) { if (t.q) free(t); t.dirty = true; return; }
      const q = Math.min(pg.s * dpr(), Math.sqrt(7e6 / (W * t.h)));
      if (!t.dirty && Math.abs(t.q - q) < 1e-6) return; t.dirty = false; t.q = q;
      const w = Math.round(W * q), h = Math.round(t.h * q); const g = t.cv.getContext('2d'); if (t.cv.width !== w || t.cv.height !== h) { t.cv.width = w; t.cv.height = h; } else { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); }
      pg.blocks.forEach(b => b.s.forEach(k => onTile(t, b, k, g)));
    });
  }
  function onTile(t, b, k, g) { const x = box(k), y = b.top - t.top; if (x[3] / U + y < 0 || x[1] / U + y > t.h) return; g.setTransform(t.q / U, 0, 0, t.q / U, 0, y * t.q); stroke(g, k); }
  const dirty = () => { pg.tiles.forEach(t => { t.dirty = true; }); paint(); };
  function zoom(z, cx, cy) {
    if (!pg) return; z = Math.max(1, Math.min(4, z)); const f = pg.sc, r = f.getBoundingClientRect(); cx = cx == null ? r.left + f.clientWidth / 2 : cx; cy = cy == null ? r.top + f.clientHeight / 3 : cy;
    const a = pg.sizer.getBoundingClientRect(), fx = (cx - a.left) / pg.s, fy = (cy - a.top) / pg.s; pg.z = z; pg.s = fit() * z; size(pg.H); const b = pg.sizer.getBoundingClientRect(); f.scrollLeft += b.left + fx * pg.s - cx; f.scrollTop += b.top + fy * pg.s - cy; pg.tiles.forEach(t => { t.dirty = true; }); paint();
  }

  // ---- input ----
  const LA = document.getElementById('liveA'), LB = document.getElementById('liveB'); let cur = null, lastPen = 0, seen = false;
  const gA = LA.getContext('2d', { desynchronized: true }), gB = LB.getContext('2d', { desynchronized: true });
  const liveSize = () => { const q = dpr(), w = Math.round(innerWidth * q), h = Math.round(innerHeight * q); [LA, LB].forEach(c => { if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } }); };
  const wipe = g => { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, LA.width, LA.height); };
  const live = g => { const q = dpr() * cur.f / U; g.setTransform(q, 0, 0, q, dpr() * cur.ox, dpr() * cur.oy); };
  const mine = e => pg && pg.sc.contains(e.target) && !(e.target.closest && e.target.closest('button,a,summary,input'));
  addEventListener('pointerdown', e => {
    const pen = e.pointerType === 'pen'; if (pen) { lastPen = Date.now(); seen = true; }
    if (!mine(e)) return; if (cur) { if (cur.type !== 'pen') cancel(); return; }
    if (!(pen || finger || (e.pointerType === 'mouse' && e.button === 0))) return; e.preventDefault();
    if (performance.now() - scrollAt < 160) { pg.sc.style.overflow = 'hidden'; void pg.sc.offsetTop; }   // stop a page that is still gliding
    const r = pg.el.getBoundingClientRect(), y = (e.clientY - r.top) / pg.s; let b = pg.blocks[0]; pg.blocks.forEach(x => { if (y >= x.top) b = x; });
    const er = tool.t === 'erase' || (e.buttons & 32) > 0, hi = tool.t === 'mark'; liveSize();
    cur = { id: e.pointerId, type: e.pointerType, b, er, f: pg.s, ox: r.left, oy: r.top + b.top * pg.s, r, q: e.pressure || .5, done: 3, x0: e.clientX, y0: e.clientY, far: 0 };
    if (er) cur.was = new Map(); else cur.k = { t: hi ? 1 : 0, c: hi ? tool.m : tool.c, w: hi ? MS[tool.msize] : SIZES[tool.size], p: [] };
    add(e); show(e);
  }, { capture: true, passive: false });
  function add(e) {
    const c = cur; c.far = Math.max(c.far, Math.hypot(e.clientX - c.x0, e.clientY - c.y0)); if (c.er) { c.ex = e.clientX; c.ey = e.clientY; return rub(e.clientX, e.clientY); }
    const x = Math.round((e.clientX - c.ox) / c.f * U), y = Math.round((e.clientY - c.oy) / c.f * U), p = c.k.p;
    if (c.line) { c.k.p = [p[0], p[1], 8, x, y, 8]; return; }
    if (!c.h || Math.hypot(e.clientX - c.h.x, e.clientY - c.h.y) > 4) { c.h = { x: e.clientX, y: e.clientY }; clearTimeout(c.ht); c.ht = setTimeout(() => { if (cur === c && straight(c)) { const q = c.k.p, n = q.length; c.line = true; c.k.p = [q[0], q[1], 8, q[n - 3], q[n - 2], 8]; wipe(gA); show(); } }, 500); }
    c.q += ((e.pressure || .5) - c.q) * .4; const n = p.length; if (n && Math.hypot(x - p[n - 3], y - p[n - 2]) * c.f / U < .7) return; p.push(x, y, Math.max(0, Math.min(15, Math.round(c.q * 15))));
  }
  function straight(c) { const p = c.k.p, n = p.length; if (n < 9) return false; const dx = p[n - 3] - p[0], dy = p[n - 2] - p[1], L = Math.hypot(dx, dy); if (L * c.f / U < 40) return false; for (let i = 3; i < n - 3; i += 3) if (Math.abs(dx * (p[i + 1] - p[1]) - dy * (p[i] - p[0])) / L > Math.max(L * .07, 25)) return false; return true; }
  // Finished pieces go to layer A once. The unfinished tip, with the browser's guess of where the pen is going, is redrawn on layer B
  function show(e) {
    const c = cur; if (!c) return;
    if (c.er) { wipe(gB); const q = dpr(); gB.globalAlpha = 1; gB.setTransform(q, 0, 0, q, 0, 0); gB.beginPath(); gB.arc(c.ex, c.ey, 11, 0, 7); gB.fillStyle = '#ffffffb0'; gB.fill(); gB.lineWidth = 1.5; gB.strokeStyle = '#555'; gB.stroke(); return; }
    const k = c.k, n = k.p.length; wipe(gB);
    if (k.t || c.line) { live(gB); stroke(gB, k); return; }
    if (n > 6) { live(gA); style(gA, k); segs(gA, k, c.done, n - 3); c.done = Math.max(c.done, n - 3); }
    live(gB); style(gB, k); if (n === 3) { stroke(gB, k); return; }
    const p = k.p, a = n > 6 ? mid(p, n - 6) : [p[0], p[1]]; let x = p[n - 3], y = p[n - 2]; gB.lineWidth = width(k, n - 3); gB.beginPath(); gB.moveTo(a[0], a[1]); gB.lineTo(x, y);
    if (e && e.getPredictedEvents) e.getPredictedEvents().slice(0, 2).forEach(v => { const X = (v.clientX - c.ox) / c.f * U, Y = (v.clientY - c.oy) / c.f * U; if (Math.hypot(X - x, Y - y) * c.f / U < 40) { gB.lineTo(X, Y); x = X; y = Y; } }); gB.stroke();
  }
  addEventListener('pointermove', e => { if (!cur || e.pointerId !== cur.id) return; e.preventDefault(); if (cur.type === 'pen') lastPen = Date.now(); const l = e.getCoalescedEvents ? e.getCoalescedEvents() : []; (l.length ? l : [e]).forEach(add); show(e); }, { capture: true, passive: false });
  function near(k, x, y, R) { const p = k.p, b = box(k); if (x < b[0] - R || x > b[2] + R || y < b[1] - R || y > b[3] + R) return false; const m = R + k.w / 2; for (let i = 0; i < p.length; i += 3) { const j = Math.min(i + 3, p.length - 3), dx = p[j] - p[i], dy = p[j + 1] - p[i + 1], L = dx * dx + dy * dy, u = L ? Math.max(0, Math.min(1, ((x - p[i]) * dx + (y - p[i + 1]) * dy) / L)) : 0; if (Math.hypot(p[i] + u * dx - x, p[i + 1] + u * dy - y) < m) return true; } return false; }
  function cut(k, x, y, R) {   // the parts of a stroke outside the eraser
    const p = k.p, m = R + k.w / 2, f = []; for (let i = 0; i < p.length; i += 3) { f.push(p[i], p[i + 1], p[i + 2]); if (i + 3 < p.length) { const L = Math.hypot(p[i + 3] - p[i], p[i + 4] - p[i + 1]), n = Math.floor(L / 15); for (let j = 1; j < n; j++) f.push(Math.round(p[i] + (p[i + 3] - p[i]) * j / n), Math.round(p[i + 1] + (p[i + 4] - p[i + 1]) * j / n), p[i + 2]); } }
    const r = []; let a = []; for (let i = 0; i <= f.length; i += 3) { if (i < f.length && Math.hypot(f[i] - x, f[i + 1] - y) >= m) a.push(f[i], f[i + 1], f[i + 2]); else { if (a.length > 3) r.push({ t: k.t, c: k.c, w: k.w, p: a }); a = []; } } return r;
  }
  function rub(cx, cy) {
    let hit = false; const x = (cx - cur.r.left) / cur.f * U, Y = (cy - cur.r.top) / cur.f, R = 11 / cur.f * U;
    pg.blocks.forEach(b => { const y = (Y - b.top) * U; let ch = false; const s = []; b.s.forEach(k => { if (!near(k, x, y, R)) return s.push(k); ch = true; if (tool.er === 'part') s.push(...cut(k, x, y, R)); }); if (ch) { if (!cur.was.has(b)) cur.was.set(b, b.s); b.s = s; hit = true; } }); if (hit) dirty();
  }
  function commit(l) { l.forEach(([b]) => pg.save(b.key, b.s)); undo.push(l.map(([b, was]) => ({ key: b.key, was, now: b.s }))); if (undo.length > 200) undo.shift(); redo = []; onchange(); }
  function cancel() { const c = cur; cur = null; clearTimeout(c.ht); wipe(gA); wipe(gB); pg.sc.style.overflow = ''; if (c.er && c.was.size) { c.was.forEach((s, b) => { b.s = s; }); dirty(); } }
  let rt = 0;
  function finish(e) {
    const c = cur; if (!c) return; if (e && e.type === 'pointercancel' && c.type !== 'pen') return cancel(); cur = null; clearTimeout(c.ht); if (c.type === 'pen') lastPen = Date.now(); pg.sc.style.overflow = '';
    if (c.er) { wipe(gB); if (c.was.size) commit([...c.was]); return; }
    const b = c.b, was = b.s; b.s = was.concat(c.k); pg.tiles.forEach(t => { if (t.q && !t.dirty) onTile(t, b, c.k, t.cv.getContext('2d')); }); wipe(gA); wipe(gB); commit([[b, was]]);
    clearTimeout(rt); rt = setTimeout(() => { if (pg && !cur && pg.blocks.includes(b)) { const y = box(c.k)[3] / U; if (y > b.h - 70 && pg.room) pg.room(b); } }, 600);
  }
  const up = e => { if (cur && e.pointerId === cur.id) finish(e); }; addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true);
  function flip(from, to) { const o = from.pop(); if (!o || !pg) return; o.forEach(x => { const b = pg.blocks.find(q => q.key === x.key); if (b) { b.s = x.was; pg.save(b.key, b.s); } }); to.push(o.map(x => ({ key: x.key, was: x.now, now: x.was }))); dirty(); onchange(); }
  function clear() { const l = pg.blocks.filter(b => b.s.length).map(b => { const w = b.s; b.s = []; return [b, w]; }); if (l.length) { commit(l); dirty(); } return l.length; }

  // The Pencil must not scroll the page, select text or start Scribble. A palm that rests while writing must not scroll either
  const guard = e => { if (!mine(e) || !e.cancelable) return; const t = e.changedTouches[0]; if ((t && t.touchType === 'stylus') || (cur && cur.type === 'pen') || (Date.now() - lastPen < 400 && e.touches.length === 1) || (finger && e.touches.length === 1)) e.preventDefault(); };
  document.addEventListener('touchstart', guard, { capture: true, passive: false }); document.addEventListener('touchmove', guard, { capture: true, passive: false });
  let pz = null; const two = e => { const [a, b] = e.touches; return [Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2]; };
  document.addEventListener('touchstart', e => { if (!pg || !pg.sc.contains(e.target) || e.touches.length !== 2 || (cur && cur.type === 'pen')) return; if (cur) cancel(); const [d, x, y] = two(e), r = pg.sizer.getBoundingClientRect(); pz = { d, x, y, f: 1, nx: x, ny: y }; pg.sizer.style.transformOrigin = `${x - r.left}px ${y - r.top}px`; }, { passive: true });
  document.addEventListener('touchmove', e => { if (!pz || e.touches.length !== 2) return; if (e.cancelable) e.preventDefault(); const [d, x, y] = two(e); pz.f = Math.max(.8 / pg.z, Math.min(4 / pg.z, d / pz.d)); pz.nx = x; pz.ny = y; pg.sizer.style.transform = `translate(${x - pz.x}px,${y - pz.y}px) scale(${pz.f})`; }, { passive: false });
  const pinchEnd = () => { if (!pz) return; const z = pz; pz = null; if (!pg) return; pg.sizer.style.transform = ''; zoom(pg.z * (Math.abs(z.f - 1) < .04 ? 1 : z.f), z.x, z.y); pg.sc.scrollLeft -= z.nx - z.x; pg.sc.scrollTop -= z.ny - z.y; };
  document.addEventListener('touchend', pinchEnd); document.addEventListener('touchcancel', pinchEnd);
  ['gesturestart', 'gesturechange'].forEach(n => document.addEventListener(n, e => e.preventDefault(), { passive: false }));
  document.addEventListener('contextmenu', e => { if (cur || mine(e)) e.preventDefault(); }); document.addEventListener('selectstart', e => { if (mine(e)) e.preventDefault(); }); document.addEventListener('dblclick', e => { if (mine(e)) e.preventDefault(); });

  return { open, close, layout, zoom, clear, tool, PENS, MARKS, SIZES, out, inn, pack, unpack, undo: () => flip(undo, redo), redo: () => flip(redo, undo), can: () => [undo.length > 0, redo.length > 0], set onchange(f) { onchange = f; }, get finger() { return finger; }, set finger(v) { finger = v; }, get penSeen() { return seen; }, get page() { return pg; } };
})();
