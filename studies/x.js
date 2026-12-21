/* X studies: two pairs of edge-to-edge cuts that cross, splitting the first screen into four triangles.
   Each pair is two nearly parallel lines, so every edge of the X carries a prismatic sliver.
   One triangle is not painted: it is a window onto the project's photo.
   A line is given by where it meets the left edge (yl) and the right edge (yr), as fractions of the screen height.
   Config (window.X):
     fill:  [a, b]   1 = the pair fills below its line, -1 = above
     img:   [a, b]   1 = the photo sits on the pair's filled side, -1 = on its open side
     poses: { home: {desk, phone}, project: {desk, phone} }, each { a:[yl,yr], b:[yl,yr], off }
     vary:  per-project nudge to the project pose, so the X moves between projects */
(function () {
const C = window.X;
const hero = document.getElementById('hero'), page = document.getElementById('page'), imgs = document.getElementById('imgs');
const field = new Cuts.Field(hero, { cuts: [0, 1, 2, 3].map(() => ({ x: 0, n: 90 })) });
const phone = () => field.w < 640;
const pose = (v, i = 0) => {
  const p = C.poses[v][phone() ? 'phone' : 'desk'];
  const k = v === 'project' ? (C.vary[i % C.vary.length] || 0) : 0;
  return { a: [p.a[0], p.a[1] - k], b: [p.b[0] - k, p.b[1] + k], off: p.off };  // a's left end stays put so the header keeps its ground
};
// Four lines: a, a + off, b, b + off.
const lines = p => [p.a, [p.a[0] + p.off, p.a[1] + p.off], p.b, [p.b[0] + p.off, p.b[1] + p.off]];
let view = 'home', shown = 0, cur = null, anim = null;
const normal = (l, k) => { const dx = field.w, dy = (l[1] - l[0]) * field.h; return Math.atan2(dx, -dy) * 180 / Math.PI + (C.fill[k < 2 ? 0 : 1] < 0 ? 180 : 0); };
function apply() {
  if (!field.w) return;
  field.cuts.forEach((c, i) => { const l = cur[i]; c.px = 0; c.py = l[0] * field.h; c.n = normal(l, i); });
  field.invalidate();
}
function moveTo(p, dur = 1300, stagger = 70) {
  const to = lines(p), from = cur.map(l => [...l]), t0 = performance.now(), id = anim = Symbol();
  if (Cuts.REDUCED) { cur = to; apply(); return; }
  const step = now => {
    if (anim !== id) return;
    cur = from.map((f, i) => { const e = Cuts.ease.inOut(Math.max(0, Math.min(1, (now - t0 - i * stagger) / dur)));
      return [f[0] + (to[i][0] - f[0]) * e, f[1] + (to[i][1] - f[1]) * e]; });
    apply();
    if (now - t0 < dur + stagger * 3) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
// Clip the photo to its triangle: inside or outside each half-plane, as the config says.
function clip(poly, px, py, nx, ny) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const da = (a[0] - px) * nx + (a[1] - py) * ny, db = (b[0] - px) * nx + (b[1] - py) * ny;
    if (da >= 0) out.push(a);
    if ((da >= 0) !== (db >= 0)) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}
field.on(k => {
  if (k === 'layout') { if (!anim) cur = lines(pose(view, shown)); apply(); }
  if (k === 'draw') {
    let poly = [[0, 0], [field.w, 0], [field.w, field.h], [0, field.h]];
    field.cuts.forEach((c, i) => { const s = C.img[i < 2 ? 0 : 1], r = c.n * Math.PI / 180;
      poly = clip(poly, c.X, c.Y, s * Math.cos(r), s * Math.sin(r)); });
    imgs.style.clipPath = poly.length > 2 ? `path('M${poly.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L')}Z')` : 'inset(50%)';
  }
});
cur = lines(pose('home')); field.layout();
field.tone(document.querySelectorAll(C.tone || '.top nav'), 3);

const show = i => { shown = i; imgs.querySelectorAll('img').forEach((el, k) => el.classList.toggle('on', k === i)); };
document.querySelectorAll('[data-open]').forEach(a => a.addEventListener('pointerenter', e => {
  if (e.pointerType === 'mouse' && view === 'home') show(+a.dataset.open); }));
function fill(i) {
  const p = C.projects[i];
  document.getElementById('ptitle').innerHTML = p.t.map(s => `<span class="ln">${s}</span>`).join('');
  document.querySelectorAll('[data-f]').forEach(el => el.textContent = el.dataset.f.replace(/\{(\w+)\}/g, (m, k) => k === 'n' ? '0' + (i + 1) : p[k]));
  document.getElementById('nextname').textContent = C.projects[(i + 1) % C.projects.length].t.join(' ');
}
// go(0) index, go(n) project n.
const go = window.go = (v, i) => {
  if (typeof v === 'number') { i = Math.max(0, v - 1); v = v ? 'project' : 'home'; }
  if (v === 'project' && i == null) i = shown;
  if (v === view && (v === 'home' || i === shown)) return;
  view = v; page.classList.add('fading'); page.classList.toggle('project', v === 'project');
  if (v === 'project') show(i);
  moveTo(pose(v, i));
  setTimeout(() => {
    scrollTo(0, 0);
    if (v === 'project') fill(i);
    document.querySelectorAll('.v').forEach(el => el.classList.toggle('on', el.classList.contains('v-' + v)));
    field.measure(); field.applyTones();
    requestAnimationFrame(() => page.classList.remove('fading'));
  }, 300);
};
document.addEventListener('click', e => {
  const o = e.target.closest('[data-open]'), g = e.target.closest('[data-go]');
  if (o) { e.preventDefault(); go('project', +o.dataset.open); }
  else if (g) { e.preventDefault(); go(g.dataset.go); }
  else if (e.target.closest('#next')) { e.preventDefault(); go('project', (shown + 1) % C.projects.length); }
});
})();
