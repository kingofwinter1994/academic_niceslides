/* academic_niceslides renderer: deck JSON + facts -> slide HTML. The only renderer; the editor, lint, PDF and PPTX all read its output. */
const LX = {D: null, F: null, IMG: null, STY: null, missing: new Set()};
const M = '−';
const SLOTS = {fig: [1109, 600], coef: [1680, 250], paperfig: [1109, 620], glyph_title: [520, 430], glyph_flow: [480, 400], glyph_close: [330, 280]};
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const txt = x => x == null ? '' : typeof x === 'string' ? x : (x.t || '');
const plain = t => txt(t).replace(/\{(\w+)\}/g, (_, k) => LX.F[k] ? LX.F[k].text : k).replace(/\[[abcems]\|([^\]]+)\]/g, '$1');
const sz = x => x && typeof x === 'object' && typeof x.size === 'number' ? Math.max(-4, Math.min(3, Math.round(x.size))) : 0;
const sizeScale = k => k > 0 ? Math.pow(1.08, k) : k < 0 ? Math.pow(0.92, -k) : 1;
const step = at => at ? ` data-step="${at}"` : '';
const sp = p => ` data-sp="${p}"`;
const ed = (p, x) => { const k = sz(x); return ` data-path="${p}"${k ? ` data-sz="${k}"` : ''}`; };
const it = x => x == null ? ['', 0] : typeof x === 'string' ? [x, 0] : [x.t || '', x.at || 0];
const V = k => { const f = LX.F[k]; if (!f) { LX.missing.add(k); return 0; } return f.value; };
function fact(k, tag) {
  const f = LX.F[k];
  if (!f) { LX.missing.add(k); return `<${tag} class="nofact">{${esc(k)}}</${tag}>`; }
  return `<${tag} data-fact="${k}"${tag === 'span' ? ` title="${esc(f.how)}"` : ''}>${esc(f.text).replace(/-/g, M)}</${tag}>`;
}
function rich(s) {
  return esc(txt(s)).replace(/\{(\w+)\}/g, (_, k) => fact(k, 'span'))
    .replace(/\[s\|([^\]]+)\]/g, '<strong class="k s">$1</strong>').replace(/\[([abem])\|([^\]]+)\]/g, '<span class="k $1">$2</span>').replace(/\[c\|([^\]]+)\]/g, '<span class="cite">$1</span>')
    .replace(/\n/g, '<br>');
}
const tx = s => esc(s).replace(/\{(\w+)\}/g, (_, k) => fact(k, 'tspan'));
const T = (x, y, s, cls = '', anchor = 'start', raw = false, lp = '') => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" class="${cls}" text-anchor="${anchor}"${lp ? ` data-lpath="${lp}"` : ''}>${raw ? s : esc(s)}</text>`;
const L = (x1, y1, x2, y2, cls) => `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" class="${cls}"/>`;
const svg = (w, h, body, label) => `<svg class="chart" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${label}">${body}</svg>`;
const whisker = (x, ylo, yhi, cls, cap = 14) => L(x, ylo, x, yhi, 'ci ' + cls) + L(x - cap, ylo, x + cap, ylo, 'ci ' + cls) + L(x - cap, yhi, x + cap, yhi, 'ci ' + cls);
/* spread end labels apart vertically so that they never collide; keeps them inside [lo, hi] */
function relaxY(arr, gap, lo, hi) {
  const s = arr.map((d, i) => ({...d, i, ry: Math.max(lo, Math.min(hi, d.y))})).sort((a, b) => a.ry - b.ry);
  for (let it = 0; it < 6; it++) {
    for (let i = 1; i < s.length; i++) if (s[i].ry - s[i - 1].ry < gap) s[i].ry = s[i - 1].ry + gap;
    if (s.length && s[s.length - 1].ry > hi) s[s.length - 1].ry = hi;
    for (let i = s.length - 2; i >= 0; i--) if (s[i + 1].ry - s[i].ry < gap) s[i].ry = Math.max(lo, s[i + 1].ry - gap);
  }
  const out = []; s.forEach(d => { out[d.i] = d.ry; }); return out;
}
function patternSheet(slug) {
  return `<svg class="defs" width="0" height="0" style="position:absolute" aria-hidden="true"><defs>` +
    `<pattern id="ht-${slug}" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><circle cx="6" cy="6" r="3.6" class="ht-dot"/></pattern>` +
    `<pattern id="hx-${slug}" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="14" class="hx-line"/></pattern>` +
    `<linearGradient id="wash-${slug}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="wash-0"/><stop offset="1" class="wash-1"/></linearGradient>` +
    `<filter id="rough-${slug}" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="4" result="n"/>` +
    `<feDisplacementMap in="SourceGraphic" in2="n" scale="5"/></filter></defs></svg>`;
}
function axisY(o, c, ml, mt, pw, ph) {
  const ymin = c.ymin || 0, span = c.ymax - ymin;   // ymin only for lines; bars always start at zero
  for (const t of c.ticks) { const y = mt + ph * (1 - (t - ymin) / span); o.push(L(ml, y, ml + pw, y, t === ymin ? 'axis' : 'grid'), T(ml - 18, y + 10, t + (c.unit || ''), 'tick', 'end')); }
}
const CH = {
  bars(c, w, h, P) {
    const sig = c.sig, gap = c.gap, ml = 110, mr = gap ? 330 : 40, mt = sig ? 112 : 64, mb = 118;
    const pw = w - ml - mr, ph = h - mt - mb, n = c.bars.length, slot = pw / n, bw = slot * 0.54, Y = v => mt + ph * (1 - v / c.ymax), o = [], xs = [];
    axisY(o, c, ml, mt, pw, ph);
    c.bars.forEach((b, i) => { const x = ml + slot * (i + .5), s = b.s, g = []; xs.push(x); let top = Y(V(b.v));
      g.push(`<rect x="${(x - bw / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${bw.toFixed(1)}" height="${(Y(0) - top).toFixed(1)}" class="bar ${s}"/>`);
      if (b.lo) { g.push(whisker(x, Y(V(b.lo)), Y(V(b.hi)), s)); top = Y(V(b.hi)); }
      g.push(T(x, top - 18, tx(`{${b.v}}`), 'val ' + s, 'middle', true));
      (b.label || []).forEach((t, j) => g.push(T(x, Y(0) + 46 + j * 40, t, 'cat', 'middle', false, `${P}.bars.${i}.label`)));
      o.push(`<g${step(b.at)}${sp(`${P}.bars.${i}`)}>${g.join('')}</g>`); });
    const [i, j] = (gap || sig || {}).between || [0, n - 1];
    if (gap) { const ya = Y(V(c.bars[i].v)), yb = Y(V(c.bars[j].v)), xd = ml + pw + 56;
      const g = [L(xs[i] + bw / 2, ya, xd + 14, ya, 'guide'), L(xs[j] + bw / 2, yb, xd + 14, yb, 'guide'), L(xd, ya, xd, yb, 'dim'), L(xd - 10, ya, xd + 10, ya, 'dim'), L(xd - 10, yb, xd + 10, yb, 'dim')];
      gap.text.forEach((t, k) => g.push(T(xd + 26, (ya + yb) / 2 - 8 + k * 40, tx(t), 'dimlab', 'start', true, `${P}.gap.text`)));
      o.push(`<g${step(gap.at)}${sp(`${P}.gap`)}>${g.join('')}</g>`); }
    if (sig) { const tops = c.bars.map(b => Y(V(b.hi || b.v))), yb = Math.min(tops[i], tops[j]) - 64;
      o.push(`<g${step(sig.at)}${sp(`${P}.sig`)} class="sig">` + L(xs[i], yb, xs[j], yb, 'dim') + L(xs[i], yb, xs[i], yb + 14, 'dim') + L(xs[j], yb, xs[j], yb + 14, 'dim') +
        T((xs[i] + xs[j]) / 2, yb - 16, tx(sig.text), 'siglab', 'middle', true, `${P}.sig.text`) + '</g>'); }
    return svg(w, h, o.join(''), 'Bar chart');
  },
  /* horizontal bars from zero: one row a group, the value at the bar's end, an optional reference line */
  hbars(c, w, h, P) {
    const ml = c.ml || 310, mr = c.mr || 140, mt = c.ref ? 56 : 24, mb = c.axis ? 86 : 56;
    const pw = w - ml - mr, ph = h - mt - mb, n = c.bars.length, rh = ph / n, bh = Math.min(rh * 0.58, 46), X = v => ml + pw * (v / c.xmax), o = [];
    for (const t of c.ticks) { const x = X(t); o.push(L(x, mt, x, mt + ph, t === 0 ? 'axis' : 'grid'), T(x, mt + ph + 38, t + (c.unit || ''), 'tick', 'middle')); }
    if (c.axis) o.push(T(ml + pw / 2, mt + ph + 76, c.axis, 'axlab', 'middle', false, `${P}.axis`));
    if (c.ref) { const rx = X(V(c.ref.v)); o.push(L(rx, mt - 8, rx, mt + ph, 'guide'), T(rx, mt - 18, tx(c.ref.text), 'tick', 'middle', true)); }
    c.bars.forEach((b, i) => { const cy = mt + rh * (i + .5), bw = Math.max(4, X(V(b.v)) - ml), s = b.s || 'a', g = [];
      g.push(T(ml - 18, cy + 10, b.label, 'rowlab ' + (b.focal ? s : ''), 'end', false, `${P}.bars.${i}.label`));
      g.push(`<rect x="${ml.toFixed(1)}" y="${(cy - bh / 2).toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" class="bar hbar ${s}"/>`);
      g.push(T(ml + bw + 16, cy + 10, tx(b.text || `{${b.v}}`), 'val ' + s, 'start', true));
      o.push(`<g${step(b.at)}${sp(`${P}.bars.${i}`)}>${g.join('')}</g>`); });
    return svg(w, h, o.join(''), 'Horizontal bar chart');
  },
  lines(c, w, h, P) {
    if (c.end_labels) {   // many series: label each line at its right end ("value name"), labels spread so they never collide
      const ymin = c.ymin || 0, span = c.ymax - ymin, ml = 96, mr = c.mr || 300, mt = 34, mb = 88, pw = w - ml - mr, ph = h - mt - mb, n = c.x.length;
      const Y = v => mt + ph * (1 - (v - ymin) / span), inset = Math.max(pw * 0.13, 86), X = i => ml + inset + (pw - 2 * inset) * i / (n - 1), o = [];
      axisY(o, c, ml, mt, pw, ph);
      c.x.forEach((s, i) => o.push(T(X(i), Y(ymin) + 48, s, 'cat', 'middle', false, `${P}.x.${i}`)));
      const y0s = relaxY(c.series.map(sr => ({y: Y(V(sr.pts[0].v))})), 46, mt + 10, mt + ph - 10);
      const yns = relaxY(c.series.map(sr => ({y: Y(V(sr.pts[n - 1].v))})), 46, mt + 10, mt + ph - 10);
      c.series.forEach((sr, si) => { const s = sr.s, Pt = sr.pts, g = [];
        const ptsAttr = Pt.map((p, i) => `${X(i).toFixed(1)},${Y(V(p.v)).toFixed(1)}`).join(' ');
        g.push(`<polyline points="${ptsAttr}" class="under ${s}" fill="none"/>`, `<polyline points="${ptsAttr}" class="line ${s}" fill="none"/>`);
        Pt.forEach((p, i) => { const x = X(i), y = Y(V(p.v));
          if (p.lo) g.push(whisker(x, Y(V(p.lo)), Y(V(p.hi)), s, 9));
          g.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="7.5" class="pt ${s}"/>`); });
        g.push(T(X(0) - 18, y0s[si] + 10, tx(`{${Pt[0].v}}`), 'val ' + s, 'end', true));
        const ynRaw = Y(V(Pt[n - 1].v)), yn = yns[si];
        if (Math.abs(yn - ynRaw) > 6) g.push(L(X(n - 1) + 10, ynRaw, X(n - 1) + 22, yn, 'guide'));
        g.push(T(X(n - 1) + 26, yn + 10, tx(`{${Pt[n - 1].v}} `) + esc(sr.label), 'serlab ' + s, 'start', true, `${P}.series.${si}.label`));
        o.push(`<g${step(sr.at)}${sp(`${P}.series.${si}`)}>${g.join('')}</g>`); });
      return svg(w, h, o.join(''), 'Line chart');
    }
    const ml = 110, mr = 150, mt = 40, mb = 96, pw = w - ml - mr, ph = h - mt - mb, n = c.x.length;
    const Y = v => mt + ph * (1 - v / c.ymax), inset = Math.max(pw * 0.13, 150), X = i => ml + inset + (pw - 2 * inset) * i / (n - 1), o = [];
    axisY(o, c, ml, mt, pw, ph);
    c.x.forEach((s, i) => o.push(T(X(i), Y(0) + 52, s, 'cat', 'middle', false, `${P}.x.${i}`)));
    c.series.forEach((sr, si) => { const s = sr.s, off = (si - (c.series.length - 1) / 2) * 18, Pt = sr.pts, g = [];
      for (let i = 0; i < n - 1; i++) { const a = [X(i) + off, Y(V(Pt[i].v)), X(i + 1) + off, Y(V(Pt[i + 1].v))]; g.push(L(...a, 'under ' + s), L(...a, 'line ' + s)); }
      Pt.forEach((p, i) => { const x = X(i) + off;
        if (p.lo) g.push(whisker(x, Y(V(p.lo)), Y(V(p.hi)), s, 10));
        g.push(`<circle cx="${x.toFixed(1)}" cy="${Y(V(p.v)).toFixed(1)}" r="11" class="pt ${s}"/>`);
        if (i === 0 || i === n - 1) { const side = i === 0 ? -1 : 1; g.push(T(x + side * 34, Y(V(p.v)) + 11, tx(`{${p.v}}`), 'val ' + s, side < 0 ? 'end' : 'start', true)); } });
      const ym = (Y(V(Pt[0].v)) + Y(V(Pt[n - 1].v))) / 2;
      const above = (sr.pos || 'above') === 'above', tight = sr.label.length * 17 + 60 > X(n - 1) - X(0);  // label wider than the gap between whiskers: move it clear of the intervals
      const ly = tight ? (above ? Math.min(...Pt.map(p => Y(V(p.hi || p.v)))) - 22 : Math.max(...Pt.map(p => Y(V(p.lo || p.v)))) + 46) : ym + (above ? -26 : 62);
      g.push(T((X(0) + X(n - 1)) / 2, ly, sr.label, 'serlab ' + s, 'middle', false, `${P}.series.${si}.label`));
      o.push(`<g${step(sr.at)}${sp(`${P}.series.${si}`)}>${g.join('')}</g>`); });
    return svg(w, h, o.join(''), 'Line chart');
  },
  coef(c, w, h, P) {
    const ml = c.ml || Math.max(Math.round(w / 3), 500), mr = c.mr || 250, mt = 14, mb = 96, pw = w - ml - mr, ph = h - mt - mb;
    const xmin = c.xmin != null ? c.xmin : -c.lim, xmax = c.xmax != null ? c.xmax : c.lim, X = v => ml + pw * (v - xmin) / (xmax - xmin), rh = ph / c.rows.length, o = [];   // xmin/xmax: an asymmetric axis
    for (const t of c.ticks) o.push(L(X(t), mt, X(t), mt + ph, t === 0 ? 'zero' : 'grid'), T(X(t), mt + ph + 38, (t > 0 ? '+' : '') + String(t).replace('-', M), 'tick', 'middle'));
    o.push(T(ml + pw / 2, mt + ph + 82, c.axis, 'axlab', 'middle', false, `${P}.axis`));
    c.rows.forEach((r, i) => { const y = mt + rh * (i + .5), s = r.s || (r.focal ? 'b' : 'n'), vtxt = r.se ? tx(`{${r.b}} ({${r.se}})`) : tx(`{${r.b}}`);
      o.push(`<g${step(r.at)}${sp(`${P}.rows.${i}`)}>` + T(0, y + 10, r.label, 'rowlab ' + s, 'start', false, `${P}.rows.${i}.label`) + L(X(V(r.lo)), y, X(V(r.hi)), y, 'under ' + s) + L(X(V(r.lo)), y, X(V(r.hi)), y, 'ci thick ' + s) +
        `<circle cx="${X(V(r.b)).toFixed(1)}" cy="${y.toFixed(1)}" r="12" class="pt ${s}"/>` + T(w, y + 10, vtxt, 'val ' + s, 'end', true) + '</g>'); });
    return svg(w, h, o.join(''), 'Coefficient plot');
  }
};
function glyphPair(w, h) {
  const sw = w * 0.56, sh = h * 0.86, o = [];
  for (const [c, x, y] of [['a', 0, 0], ['b', w - sw, h - sh]]) { const px = sw * 0.12, top = y + sh * 0.11;
    o.push(`<g class="sheet ${c}"><rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${sw.toFixed(1)}" height="${sh.toFixed(1)}" class="paper"/>`,
      `<rect x="${(x + px).toFixed(1)}" y="${top.toFixed(1)}" width="${(sw * 0.52).toFixed(1)}" height="${(sh * 0.075).toFixed(1)}" class="name"/>`);
    for (let i = 0; i < 6; i++) o.push(`<rect x="${(x + px).toFixed(1)}" y="${(top + sh * 0.2 + i * sh * 0.105).toFixed(1)}" width="${(sw * (i % 3 !== 2 ? 0.76 : 0.5)).toFixed(1)}" height="${(sh * 0.028).toFixed(1)}" class="row"/>`);
    o.push('</g>'); }
  return `<svg class="glyph" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${o.join('')}</svg>`;
}
function table(t, P, w) {
  const cell = c => c == null ? '–' : fact(c[0], 'span') + (c.length > 1 ? ` (${fact(c[1], 'span')})` : '');
  return `<table style="--lab:${t.lab_w || Math.max(Math.round(w / 3), 500)}px">` + '<thead><tr><th></th>' + t.cols.map((c, k) => `<th class="idx" data-lpath="${P}.cols.${k}">${esc(c)}</th>`).join('') + '</tr></thead><tbody>' +
    t.rows.map((r, i) => `<tr class="${['focal', 'rule'].filter(k => r[k]).join(' ')}"${step(r.at)}${sp(`${P}.rows.${i}`)}><td data-lpath="${P}.rows.${i}.label">${rich(r.label)}</td>` +
      (r.text ? r.text.map(rich) : r.cells.map(cell)).map(c => `<td>${c}</td>`).join('') + '</tr>').join('') + '</tbody></table>';
}
function paperfig(fg, st, k = 8, wide = false) {
  const [W8, H8] = st.slots.paperfig, pw = st.slots.paperfig_wide;   // wide: all 12 columns of this style's measure, 520px high unless the style says otherwise
  const W = fg.w || (wide ? (pw ? pw[0] : cols(W8, 12)) : cols(W8, k)), H = fg.h || (wide ? (pw ? pw[1] : 520) : H8), im = LX.IMG[fg.src]; if (!im) return `<div class="pf" style="width:${W}px;height:${H}px"></div>`;
  const [cx, cy, cw, ch] = fg.crop || [0, 0, 1, 1], CW = cw * im.w, CH_ = ch * im.h, s0 = Math.min(W / CW, H / CH_), w0 = CW * s0, h0 = CH_ * s0, ox = (W - w0) / 2, oy = (H - h0) / 2;
  let style = `left:${ox.toFixed(1)}px;top:${oy.toFixed(1)}px;width:${w0.toFixed(1)}px;height:${h0.toFixed(1)}px;background-image:var(${im.v});background-size:${(im.w * s0).toFixed(1)}px ${(im.h * s0).toFixed(1)}px;background-position:${(-cx * im.w * s0).toFixed(1)}px ${(-cy * im.h * s0).toFixed(1)}px;`;
  const box = b => `left:${(b[0] * 100).toFixed(2)}%;top:${(b[1] * 100).toFixed(2)}%;width:${(b[2] * 100).toFixed(2)}%;height:${(b[3] * 100).toFixed(2)}%`;
  let kids = (fg.cover || []).map(b => `<div class="cover" style="${box(b)}"></div>`).join(''), zoom = '', scale = s0;
  if (fg.focus) { const [fx, fy, fw, fh] = fg.focus.box, z = Math.min(W / (fw * w0), H / (fh * h0)); scale = s0 * z;
    style += `--zs:${z.toFixed(4)};--zx:${((W - fw * w0 * z) / 2 - ox - fx * w0 * z).toFixed(1)}px;--zy:${((H - fh * h0 * z) / 2 - oy - fy * h0 * z).toFixed(1)}px;--clip:inset(${(fy * 100).toFixed(2)}% ${((1 - fx - fw) * 100).toFixed(2)}% ${((1 - fy - fh) * 100).toFixed(2)}% ${(fx * 100).toFixed(2)}%)`;
    zoom = ` data-zoom="${fg.focus.at || 1}"${sp('figure.focus')}`; kids += `<div class="mark" style="${box(fg.focus.box)}"></div>`; }
  // layers: same-size images stacked on the figure, each revealed on its click (e.g. reference group first, then the other groups, then highlights); they follow the focus zoom
  const layers = (fg.layers || []).map((ly, k) => { const li = LX.IMG[ly.src]; return li ? `<div class="pf-img pf-layer"${step(ly.at || 1)}${fg.focus ? ` data-zoom="${fg.focus.at || 1}"` : ''}${sp(`figure.layers.${k}`)} style="${style.split(`var(${im.v})`).join(`var(${li.v})`)}"></div>` : ''; }).join('');
  return `<div class="pf" data-asset="figure" style="width:${W}px;height:${H}px" data-source="${esc(fg.source || '')}" data-textpx="${fg.text_px || 0}" data-scale="${scale.toFixed(4)}"><div class="pf-img"${zoom} style="${style}">${kids}</div>${layers}</div>`;
}
/* A band of bars computed from the deck's own registered numbers: the same talk always gets the same band,
   a different talk a different one. It is an identity mark, not a chart; styles may show it and use it as progress. */
function fingerprint(p) {
  const vals = Object.keys(LX.F).sort().map(k => Math.abs(LX.F[k].value)); if (!vals.length) return '';
  let x = 0, i = 0, o = '';
  while (x < 1920) { const v = vals[i % vals.length], f = (v * 7.31 + i * 0.618) % 1, w = 4 + Math.round(f * 22);
    o += `<rect x="${x}" y="0" width="${w}" height="100" class="fpb${Math.floor(v * 10 + i) % 5 === 0 ? ' on' : ''}${x < p * 1920 ? ' done' : ''}"/>`; x += w + 5 + Math.round(((v * 3.7) % 1) * 9); i++; }
  return `<svg class="fp" viewBox="0 0 1920 100" preserveAspectRatio="none" aria-hidden="true">${o}</svg>`;
}
/* width of a block spanning k of the 12 columns, given the style's 8-column slot width */
const cols = (w8, k) => Math.round((w8 + 32) * k / 8 - 32);
/* per-slide arrangement chosen in the editor: which side the evidence sits, how many columns it takes, where the text sits */
function lay(s, st) {
  const L = s.lay; if (!L || st.fixed_layout) return {k: 8, attr: ''};
  const k = Math.max(5, Math.min(9, L.split || 8)), side = L.side || st.fig_side || 'l', v = [];
  if (s.layout === 'fig' || s.layout === 'paperfig') v.push(side === 'l' ? `--fc:1 / span ${k};--nc:${k + 1} / 13` : `--fc:${13 - k} / 13;--nc:1 / ${13 - k}`);
  if (s.layout === 'flow' || s.layout === 'close') { const a = s.layout === 'flow' ? 4 : 3, r = s.layout === 'flow' ? 8 : 8;
    v.push(side === 'r' ? `--rc:1 / span ${r};--ac:${13 - a} / 13;--aj:end` : `--ac:1 / span ${a};--rc:${13 - r} / 13;--aj:start`); }
  if (L.valign) v.push(`--nv:${L.valign}`);
  return {k: s.layout === 'fig' || s.layout === 'paperfig' ? k : 8, attr: ` style="${v.join(';')}"`, cls: ' lay'};
}
function anchor(st, slot) {
  const a = LX.D.meta.anchor, [w, h] = st.slots[slot]; if (!a) return '';
  if (a.kind === 'pair') return `<div class="asset" data-asset="anchor">${glyphPair(w, h)}</div>`;
  const im = LX.IMG[a.src]; return im ? `<div class="asset" data-asset="anchor"><img class="anchor-img" src="${im.uri}" alt="" style="max-width:${w}px;max-height:${h}px"></div>` : '';
}
function logos(st, n) {
  return (LX.D.meta.logos || []).slice(0, n).map((l, k) => { const im = LX.IMG[st.ground === 'dark' && l.dark ? l.dark : l.file]; return im ? `<img class="logo" data-asset="logo.${k}" src="${im.uri}" alt="${esc(l.alt || '')}">` : ''; }).join('');
}
const el = (tag, x, path, cls) => { const [t, at] = it(x); return `<${tag}${step(at)}${sp(path)}${ed(path, x)}${cls ? ` class="${cls}"` : ''}>${rich(t)}</${tag}>`; };
const li = (x, path) => { const [t, at] = it(x); return `<li${step(at)}${sp(path)}><span${ed(path, x)}>${rich(t)}</span></li>`; };
function slide(s, i, n, st) {
  const Lr = s.layout, meta = LX.D.meta, say = s.say ? ` data-say="${esc(s.say)}"` : '';
  if (Lr === 'title') { const lg = logos(st), art = anchor(st, 'glyph_title');
    return `<section lang="${/[\u3400-\u9fff]/.test(JSON.stringify(s)) ? 'zh' : 'en'}" class="slide L-title${art ? '' : ' type-only'}" data-i="${i}" data-id="${esc(s.id)}" data-steps="0"${say}>` +
      (art ? `<div class="art">${art}</div>` : '') + `<div class="words"><h1${ed('title', s.title)}>${rich(s.title)}</h1>` +
      `<p class="sub"${ed('sub', s.sub)}>${rich(s.sub || '')}</p><p class="by"${ed('by', s.by)}>${rich(s.by || '')}</p>${lg ? `<div class="logos">${lg}</div>` : ''}</div>${fingerprint(1)}</section>`; }
  const secs = meta.sections || [], nav = `<nav class="secnav">${secs.map((x, k) => `<span class="${k === s.section ? 'cur' : k < s.section ? 'done' : ''}">${esc(x)}</span>`).join('')}</nav>`;
  const head = `<header>${nav}<h2${s.label_title ? ' data-label-title' : ''}${ed('title', s.title)}>${rich(s.title)}</h2></header>`; let main = '';
  const notes = () => `<div class="notes">${(s.notes || []).map((p, k) => el('p', p, `notes.${k}`)).join('')}`;
  const LY = lay(s, st);
  if (Lr === 'fig') { const c = s.chart, [w0, h] = st.slots[c.kind === 'coef' ? 'coef' : 'fig'], w = cols(w0, LY.k);
    main = `<figure>${CH[c.kind](c, w, h, 'chart')}<figcaption${ed('caption', s.caption)}>${rich(s.caption || '')}</figcaption></figure>${notes()}</div>`; }
  else if (Lr === 'flow') { const hasAnc = !s.full && !!meta.anchor;   // no anchor (or "full": true): the steps take all 12 columns
    main = (hasAnc ? `<div class="anchor">${anchor(st, 'glyph_flow')}</div>` : '') + `<div class="right${hasAnc ? '' : ' full'}"><ol>${s.steps.map((p, k) => li(p, `steps.${k}`)).join('')}</ol>${s.note ? el('p', s.note, 'note', 'note') : ''}</div>`; }
  else if (Lr === 'models') { const [w, h0] = st.slots.coef, h = s.chart.h || h0; main = `<figure>${CH.coef(s.chart, w, h, 'chart')}</figure>${table(s.table, 'table', w)}<p class="caption"${ed('caption', s.caption)}>${rich(s.caption || '')}</p>`; }
  else if (Lr === 'paperfig') { const wide = !!s.wide && !st.fixed_layout, nn = (s.notes || []).length;   // wide: figure across the page, notes under it (two columns if more than one)
    main = `<figure>${paperfig(s.figure, st, LY.k, wide)}</figure>${notes().replace('class="notes"', `class="notes${nn > 1 && wide ? ' two' : ''}"`)}<p class="caption"><span${ed('caption', s.caption)}>${rich(s.caption || '')}</span> <span class="credit">Source: ${esc(s.figure.source || '')}.</span></p></div>`; }
  else if (Lr === 'close') { const qr = meta.link && LX.IMG.__qr, hasAnc = !s.full && !!meta.anchor;
    main = `<ol${hasAnc ? '' : ' class="full"'}>${s.points.map((p, k) => li(p, `points.${k}`)).join('')}</ol>` + (hasAnc ? `<div class="anchor">${anchor(st, 'glyph_close')}</div>` : '') + `<div class="foot"><p class="refs"${ed('refs', s.refs)}>${rich(s.refs || '')}</p>` +
      (qr ? `<div class="qrbox"><p class="qrnote">${esc(meta.link_note || 'Scan the code to open the paper.')}</p><img class="qr" src="${qr.uri}" alt="QR code: ${esc(meta.link)}"></div>` : '') + '</div>'; }
  else main = `<p>Unknown layout ${esc(Lr)}</p>`;
  const stations = Array.from({length: n}, (_, k) => `<b class="${k < i ? 'done' : k === i ? 'cur' : ''}"></b>`).join('');
  const foot = `<footer><span class="who">${logos(st, 1)}<span class="short"${ed('@meta.short', meta.short)}>${esc(txt(meta.short))}</span></span><span class="citeline">${esc(txt(meta.cite || meta.short))}</span>${txt(meta.author) || txt(meta.email) ? `<span class="byline">${txt(meta.author) ? `<span${ed('@meta.author', meta.author)}>${esc(txt(meta.author))}</span>` : ''}${txt(meta.author) && txt(meta.email) ? '<span class="sep">\u00a0·\u00a0</span>' : ''}${txt(meta.email) ? `<span${ed('@meta.email', meta.email)}>${esc(txt(meta.email))}</span>` : ''}</span>` : ''}<span class="sec">${esc(secs[s.section] || '')}</span><span class="pg">${i + 1} / ${n}</span></footer><i class="prog" style="--p:${((i + 1) / n).toFixed(4)};--n:${n}">${stations}</i>`;
  const body = `${head}<div class="main">${main}</div>${foot}${fingerprint((i + 1) / n)}`;
  const steps = Math.max(0, ...[...body.matchAll(/data-(?:step|zoom)="(\d+)"/g)].map(m => +m[1]));
  return `<section lang="${/[\u3400-\u9fff]/.test(JSON.stringify(s)) ? 'zh' : 'en'}" class="slide L-${Lr}${s.wide && !st.fixed_layout ? ' wide' : ''}${LY.cls || ''}" data-i="${i}" data-sec="${s.section ?? ''}" data-id="${esc(s.id)}" data-steps="${steps}"${say}${LY.attr}>${body}</section>`;
}
function themeFor(slug) {
  const st = LX.STY[slug];
  return {...st, slots: {...SLOTS, ...st.slots}};
}
function deckHTML(slug) {
  const st = themeFor(slug), n = LX.D.slides.length; LX.missing.clear();
  const tok = Object.entries(LX.D.meta.tokens || {}).map(([k, v]) => `${k}:${v}`).join(';');
  return `<div class="deck s-${slug}" data-style="${slug}" style="${esc(tok)}">${patternSheet(slug)}${LX.D.slides.map((s, i) => slide(s, i, n, st)).join('')}</div>`;
}
/* per-text size scaling: multiplies the style's own computed font-size without touching unscaled elements */
function applyElSize(el, k) {
  el.style.fontSize = '';
  if (!k) return;
  const base = parseFloat(getComputedStyle(el).fontSize);
  if (base > 0) el.style.fontSize = (base * sizeScale(k)).toFixed(2) + 'px';
}
function applySizes(root) {
  if (!root) return;
  root.querySelectorAll('[data-sz]').forEach(el => applyElSize(el, +el.dataset.sz));
}
function applyStep(sl, at) {
  sl.dataset.at = at;
  sl.querySelectorAll('[data-step]').forEach(e => e.classList.toggle('off', +e.dataset.step > at));
  sl.querySelectorAll('[data-zoom]').forEach(e => e.classList.toggle('zoomed', at >= +e.dataset.zoom));
  applySizes(sl);
}
