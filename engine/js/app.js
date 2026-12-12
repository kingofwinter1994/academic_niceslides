/* Modes: present (default) · gallery · edit · flat / expand / handout (static, for lint and PDF). */
const DATA = JSON.parse(document.getElementById('lectern-data').textContent);
LX.D = DATA.deck; LX.F = DATA.facts; LX.STY = DATA.styles; LX.IMG = DATA.images;
Object.values(LX.IMG).forEach((im, k) => { im.v = '--img' + k; document.documentElement.style.setProperty(im.v, `url(${im.uri})`); });
const ORDER = DATA.order, $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const stage = $('#stage'), ui = $('#ui');
const hp = location.hash.slice(1).split('&'), hq = Object.fromEntries(hp.filter(x => x.includes('=')).map(x => x.split('=')));
const ST = {style: LX.STY[hq.style] ? hq.style : (LX.STY[LX.D.meta.style] ? LX.D.meta.style : ORDER[0]), i: 0, at: 0, mode: '', from: ''};
const pageRule = css => { let s = $('style[data-rt]'); if (!s) { s = document.createElement('style'); s.dataset.rt = 1; document.head.appendChild(s); } s.textContent = css; };
const toast = t => { const d = document.createElement('div'); d.className = 'lx-toast'; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 2600); };
function staticMode(mode) {
  document.body.className = 'static ' + mode; ui.innerHTML = ''; stage.innerHTML = deckHTML(ST.style);
  const S = $$('.slide', stage);
  if (mode === 'handout') { pageRule('@page{size:A4;margin:0}');
    S.forEach(s => { applyStep(s, +s.dataset.steps); const pg = document.createElement('div'); pg.className = 'hpage'; s.before(pg);
      const box = document.createElement('div'); box.className = 'hslide'; box.appendChild(s); pg.appendChild(box);
      const p = document.createElement('p'); p.className = 'hsay'; p.textContent = s.dataset.say || ''; pg.appendChild(p); }); return; }
  pageRule('@page{size:1920px 1080px;margin:0}');
  S.forEach(s => { const n = +s.dataset.steps;
    if (mode === 'expand') for (let k = 0; k < n; k++) { const c = s.cloneNode(true); s.before(c); applyStep(c, k); }
    applyStep(s, n); });
}
function present(i = ST.i, at = 0) {
  ST.mode = 'present'; ST.i = i; ST.at = at; document.body.className = 'present'; ui.innerHTML = '<div id="lx-notes"></div><div id="lx-src"></div>';
  stage.innerHTML = deckHTML(ST.style); showSlide();
}
function showSlide() {
  const S = $$('.slide', stage); ST.i = Math.max(0, Math.min(ST.i, S.length - 1));
  S.forEach((s, k) => s.classList.toggle('cur', k === ST.i)); applyStep(S[ST.i], ST.at);
  document.body.style.setProperty('--fit', Math.min(innerWidth / 1920, innerHeight / 1080));
  const nb = $('#lx-notes'); if (nb) nb.textContent = S[ST.i].dataset.say || '';
  // "where does that number come from?": every number visible right now, with how it was computed
  const sb = $('#lx-src'); if (sb) { const ids = [...new Set($$('[data-fact]', S[ST.i]).filter(e => !e.closest('.off')).map(e => e.dataset.fact))];
    sb.innerHTML = ids.length ? ids.map(k => `<div><b>${esc(LX.F[k].text)}</b><span>${esc(LX.F[k].how)}</span></div>`).join('') : '<div><span>No numbers on this slide.</span></div>'; }
}
function next() { const S = $$('.slide', stage); if (ST.at < +S[ST.i].dataset.steps) ST.at++; else if (ST.i < S.length - 1) { ST.i++; ST.at = 0; } showSlide(); }
function prev() { const S = $$('.slide', stage); if (ST.at > 0) ST.at--; else if (ST.i > 0) { ST.i--; ST.at = +S[ST.i].dataset.steps; } showSlide(); }
function gallery() {
  ST.mode = 'gallery'; document.body.className = 'gallery'; stage.innerHTML = '';
  const slides = LX.D.slides, n = slides.length, num = i => String(i + 1).padStart(2, '0');
  const label = i => esc(plain(slides[i].title) || slides[i].id);
  let view = LX.STY[ST.gview] ? ST.gview : 'compare';
  let page = Math.min(ST.gpage ?? 2, n - 1);
  const tok = Object.entries(LX.D.meta.tokens || {}).map(([k, v]) => `${k}:${v}`).join(';');
  // Render only the selected page across themes, or one complete talk.
  function frame(s, i) {
    const st = themeFor(s);
    const caption = view === 'compare'
      ? `<b>${esc(st.cn)}</b><span>${esc(st.en)}</span>`
      : `<b>${num(i)}</b><span>${label(i)}</span>`;
    return `<figure><button class="frame s-${s}" style="${esc(tok)}" data-s="${s}" data-i="${i}" aria-label="放映${esc(st.cn)}第 ${i+1} 页">${slide(slides[i], i, n, st)}</button><figcaption>${caption}</figcaption></figure>`;
  }
  ui.innerHTML = `<div class="g-wrap" lang="zh">
    <header class="g-head g-nav">
      <h1>${esc(plain(LX.D.meta.short) || 'academic_niceslides')}</h1>
      <details><summary>放映快捷键</summary><p>点预览开始放映。点击或按 → 前进，按 ← 后退。<br>S 换风格　N 讲稿　D 数据来源<br>E 编辑　G 返回画廊　F 全屏</p></details>
      <a href="#" data-v="edit" class="g-edit">编辑幻灯片</a>
    </header>
    <div class="g-layout">
      <nav class="g-nav g-index" aria-label="风格目录">
        <a href="#" data-v="compare">同页对比 <span>${ORDER.length}</span></a>
        ${ORDER.map((s, i) => `<a href="#" data-v="${s}"><span>${num(i)}</span>${esc(LX.STY[s].cn)}</a>`).join('')}
        <select aria-label="选择风格"><option value="compare">同页对比 · ${ORDER.length} 种风格</option>
          ${ORDER.map((s, i) => `<option value="${s}">${num(i)}　${esc(LX.STY[s].cn)}</option>`).join('')}
        </select>
      </nav>
      <main class="g-main">
        <div class="g-pick">
          <button data-dir="-1" aria-label="上一页">←</button>
          <select aria-label="选择对比页">${slides.map((_, i) => `<option value="${i}">${num(i)} / ${n}　${label(i)}</option>`).join('')}</select>
          <button data-dir="1" aria-label="下一页">→</button>
        </div>
        <div class="g-lede"></div>
        <div class="g-sheet"></div>
      </main>
    </div>
  </div>` + ORDER.map(s => `<div class="s-${s}">${patternSheet(s)}</div>`).join('');
  const themes = $('.g-index select'), picker = $('.g-pick select'), sheet = $('.g-sheet');
  const resize = new ResizeObserver(entries => {
    for (const {target, contentRect} of entries) target.style.setProperty('--s', contentRect.width / 1920);
  });
  function draw() {
    resize.disconnect();
    ST.gview = view; ST.gpage = page;
    const compare = view === 'compare', st = LX.STY[view];
    themes.value = view; picker.value = page;
    $$('.g-index a').forEach(a => {
      if (a.dataset.v === view) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    });
    $('.g-pick').hidden = !compare;
    $('.g-lede').hidden = compare;
    $('[data-dir="-1"]').disabled = page === 0;
    $('[data-dir="1"]').disabled = page === n - 1;
    $('.g-lede').innerHTML = compare ? '' : `<b>${esc(st.cn)} · ${esc(st.en)}</b> ${esc(st.line)}`;
    sheet.innerHTML = compare ? ORDER.map(s => frame(s, page)).join('') : slides.map((_, i) => frame(view, i)).join('');
    $$('.frame', sheet).forEach(f => {
      applyStep($('.slide', f), 99);
      resize.observe(f);
    });
  }
  function choose(s) {
    view = s; draw(); window.scrollTo(0, 0);
  }
  $$('.g-index a').forEach(a => a.onclick = e => { e.preventDefault(); choose(a.dataset.v); });
  themes.onchange = () => choose(themes.value);
  picker.onchange = () => { page = +picker.value; draw(); };
  $$('.g-pick button').forEach(b => b.onclick = () => { page += +b.dataset.dir; draw(); });
  $('.g-edit').onclick = e => {
    e.preventDefault(); if (LX.STY[view]) ST.style = view;
    resize.disconnect(); ST.from = 'gallery'; edit();
  };
  sheet.onclick = e => {
    const f = e.target.closest('.frame'); if (!f) return;
    e.stopPropagation(); resize.disconnect(); ST.style = f.dataset.s; ST.from = 'gallery'; present(+f.dataset.i, 0);
  };
  draw();
}
addEventListener('resize', () => { if (ST.mode === 'present') showSlide(); });
addEventListener('click', e => { if (ST.mode === 'present' && !e.target.closest('#ui')) next(); });
addEventListener('keydown', e => {
  if (ST.mode !== 'present' || e.metaKey || e.ctrlKey) return;
  if (['ArrowRight', ' ', 'PageDown', 'Enter'].includes(e.key)) { e.preventDefault(); next(); }
  else if (['ArrowLeft', 'PageUp', 'Backspace'].includes(e.key)) prev();
  else if (e.key === 'f') document.documentElement.requestFullscreen?.().catch(() => {});
  else if (e.key === 'n') document.body.classList.toggle('notes');
  else if (e.key === 'd') { document.body.classList.toggle('sources'); showSlide(); }
  else if (e.key === 's') { ST.style = ORDER[(ORDER.indexOf(ST.style) + 1) % ORDER.length]; present(ST.i, ST.at); toast(LX.STY[ST.style].cn + ' · ' + LX.STY[ST.style].en); }
  else if (e.key === 'e' || (e.key === 'Escape' && ST.from === 'edit')) edit();
  else if (e.key === 'g' || (e.key === 'Escape' && ST.from === 'gallery')) gallery();
});
