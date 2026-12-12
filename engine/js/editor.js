/* Editor. Every edit is a patch to the deck JSON followed by a re-render; the page is never the source. */
const ED = {undo: [], redo: [], prev: 99, last: null, timer: 0, saveTimer: 0, saveMode: '', handle: null, saving: false, dirty: false};
const getP = (o, p) => p.split('.').reduce((a, k) => a == null ? a : a[k], o);
const setP = (o, p, v) => { const ks = p.split('.'), k = ks.pop(); ks.reduce((a, x) => a[x], o)[k] = v; };
const target = p => p.startsWith('@meta.') ? [LX.D.meta, p.slice(6)] : [LX.D.slides[ST.i], p];
const SIZE_MIN = -4, SIZE_MAX = 3;
const clampSize = k => Math.max(SIZE_MIN, Math.min(SIZE_MAX, Math.round(k || 0)));
const fmtSize = k => k > 0 ? `+${k}` : k < 0 ? `${M}${-k}` : '';
const getText = p => { const [o, q] = target(p), v = getP(o, q); return txt(v); };
const setText = (p, t) => { const [o, q] = target(p), v = getP(o, q); if (v && typeof v === 'object') v.t = t; else setP(o, q, t); };
const getSize = p => { const [o, q] = target(p), v = getP(o, q); return sz(v); };
function setSize(p, k) {
  k = clampSize(k); const [o, q] = target(p), v = getP(o, q);
  if (v == null) { if (k) setP(o, q, {t: '', size: k}); return; }
  if (typeof v === 'string') { if (k) setP(o, q, {t: v, size: k}); return; }
  if (typeof v === 'object') { if (k) v.size = k; else { delete v.size; const ks = Object.keys(v); if (ks.length === 1 && ks[0] === 't') setP(o, q, v.t); } }
}
const getAt = p => { const v = getP(LX.D.slides[ST.i], p); return v && typeof v === 'object' ? (v.at || 0) : 0; };
const setAt = (p, n) => { const s = LX.D.slides[ST.i], v = getP(s, p); if (typeof v === 'string') setP(s, p, {t: v, at: n}); else v.at = n; };
function commit(fn) { ED.redo = []; ED.undo.push(JSON.stringify(LX.D)); if (ED.undo.length > 80) ED.undo.shift(); fn(); deckChanged(); redraw(); }
function draftKey() {
  const built = JSON.stringify(DATA.deck); let hash = 2166136261;
  for (let i = 0; i < built.length; i++) hash = Math.imul(hash ^ built.charCodeAt(i), 16777619);
  return 'academic_niceslides:draft:' + (DATA.deck.meta.short || '') + ':' + (hash >>> 0).toString(16);
}
function draftStore(value) { try { if (value) localStorage.setItem(draftKey(), value); else localStorage.removeItem(draftKey()); } catch (_) {} }
function saveStatus(message, bad = false) { const chip = $('.e-save-status'); if (chip) { chip.textContent = message; chip.classList.toggle('bad', bad); } }
function deckChanged() {
  const value = deckJSON(); ED.dirty = value !== ED.saved;
  draftStore(ED.dirty ? value : null);
  if (ED.dirty) {
    saveStatus('未保存'); clearTimeout(ED.saveTimer);
    if (ED.saveMode === 'server' || ED.handle) ED.saveTimer = setTimeout(saveProject, 800);
  } else saveStatus('已保存到 deck.json');
}
async function saveProject() {
  if (ED.saving) { ED.saveAgain = true; return; }
  if (ED.saveMode === 'server') {
    const value = deckJSON(); ED.saving = true; saveStatus('保存中…');
    try {
      const response = await fetch('/api/save', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: value});
      const result = await response.json(); if (!response.ok || !result.ok) throw new Error(result.error || '服务器错误');
      ED.saved = value; ED.dirty = deckJSON() !== ED.saved;
      if (!ED.dirty) draftStore(null);
      saveStatus(ED.dirty ? '未保存' : '已保存到 deck.json · ' + result.saved_at);
    } catch (error) { ED.dirty = true; saveStatus('保存失败：' + error.message, true); }
    finally { ED.saving = false; if (ED.saveAgain || (ED.dirty && deckJSON() !== value)) { ED.saveAgain = false; clearTimeout(ED.saveTimer); ED.saveTimer = setTimeout(saveProject, 800); } }
    return;
  }
  if (!ED.handle && window.showSaveFilePicker) {
    try { ED.handle = await showSaveFilePicker({suggestedName: 'deck.json', types: [{description: 'JSON', accept: {'application/json': ['.json']}}]}); }
    catch (error) { if (error.name !== 'AbortError') saveStatus('保存失败：' + error.message, true); return; }
  }
  if (ED.handle) {
    const value = deckJSON(); saveStatus('保存中…');
    try { const file = await ED.handle.createWritable(); await file.write(value); await file.close(); ED.saved = value; ED.dirty = deckJSON() !== ED.saved;
      if (!ED.dirty) draftStore(null); saveStatus(ED.dirty ? '未保存' : '已保存到 deck.json · ' + new Date().toLocaleTimeString('zh-CN', {hour12: false}));
      if (ED.dirty) { clearTimeout(ED.saveTimer); ED.saveTimer = setTimeout(saveProject, 800); }
    } catch (error) { saveStatus('保存失败：' + error.message, true); }
  } else if (!window.showSaveFilePicker) { save('deck.json', deckJSON(), 'application/json'); saveStatus('已下载 deck.json'); }
}
async function initSave() {
  if (ED.initialized) {
    if (ED.saveMode !== 'server') $('.e-project-save').hidden = false;
    saveStatus(ED.dirty ? '未保存' : ED.saveMode === 'server' ? '已连接项目' : '未连接项目');
    return;
  }
  ED.initialized = true;
  ED.saved = deckJSON();
  try { const draft = localStorage.getItem(draftKey());
    if (draft && draft !== ED.saved) {
      const bar = $('.e-draft'); bar.hidden = false;
      bar.querySelector('[data-d="restore"]').onclick = () => { try { const value = JSON.parse(draft); if (!value.meta || !Array.isArray(value.slides) || !value.slides.length) throw Error();
        for (const [key, uri] of Object.entries(value.uploads || {})) {
          const im = new Image(), v = '--img' + Object.keys(LX.IMG).length;
          LX.IMG[key] = {uri, w: 0, h: 0, v}; document.documentElement.style.setProperty(v, `url(${uri})`);
          im.onload = () => { LX.IMG[key].w = im.naturalWidth; LX.IMG[key].h = im.naturalHeight; if (ST.mode === 'edit') redraw(); }; im.src = uri;
        }
        delete value.uploads; LX.D = value; ED.undo = []; ED.redo = []; bar.hidden = true; deckChanged(); redraw(); } catch (_) { saveStatus('恢复失败：草稿无效', true); } };
      bar.querySelector('[data-d="discard"]').onclick = () => { draftStore(null); bar.hidden = true; };
    }
  } catch (_) {}
  if (location.protocol.startsWith('http')) {
    try { const response = await fetch('/api/ping'); const result = await response.json(); if (response.ok && result.ok) ED.saveMode = 'server'; } catch (_) {}
  }
  if (ED.saveMode === 'server') { saveStatus(ED.dirty ? '未保存' : '已连接项目'); if (ED.dirty) ED.saveTimer = setTimeout(saveProject, 800); }
  else { $('.e-project-save').hidden = false; saveStatus('未连接项目'); }
}
function describe(p) {
  const s = LX.D.slides[ST.i], v = getP(s, p), cut = t => t.length > 34 ? t.slice(0, 33) + '…' : t;
  if (p === 'chart.gap') return '差值标注（尺寸线）'; if (p === 'chart.sig') return '显著性标注'; if (p === 'figure.focus') return '放大到焦点区域';
  if (/^chart\.bars/.test(p)) return '柱 · ' + (Array.isArray(v.label) ? v.label.join(' ') : v.label); if (/^chart\.series/.test(p)) return '折线 · ' + v.label;
  if (/^chart\.rows/.test(p)) return '系数 · ' + plain(v.label); if (/^table\.rows/.test(p)) return '表格行 · ' + plain(v.label);
  if (p === 'title') return '标题 · ' + cut(plain(getText(p)));
  if (p === 'sub') return '副标题 · ' + cut(plain(getText(p)));
  if (p === 'by') return '作者行 · ' + cut(plain(getText(p)));
  if (p === 'caption') return '图注 · ' + cut(plain(getText(p)));
  if (p === 'refs') return '参考文献 · ' + cut(plain(getText(p)));
  if (p === '@meta.short') return '页脚短标题';
  if (p === '@meta.author') return '页脚讲者';
  if (p === '@meta.email') return '页脚邮箱';
  return '文字 · ' + cut(plain(getText(p)));
}
function showPanel(name) {
  $$('.e-panels button').forEach(b => b.setAttribute('aria-pressed', b.dataset.panel === name));
  $('.e-panels').dataset.active = name;
}
function edit() {
  ST.mode = 'edit'; document.body.className = 'edit'; if (ED.prev == null) ED.prev = 99;
  ui.innerHTML = `<div class="e-top"><b>academic_niceslides 编辑</b><button data-a="present">放映</button><button data-a="gallery">全部风格</button><button data-a="undo">撤销</button><button data-a="redo">重做</button>
<span class="e-sp"></span><button data-a="lint" class="e-lint" type="button">检查中…</button><span class="e-save-status"></span><button data-a="project-save" class="e-project-save" hidden>保存到 deck.json</button><button data-a="html" class="pri">保存为 HTML</button><button data-a="json">导出 deck.json</button><button data-a="copy">复制 JSON</button><button data-a="pdf">打印成 PDF</button></div>
<div class="e-draft" hidden>发现上次没保存的修改：<button data-d="restore">恢复</button><button data-d="discard">丢弃</button></div>
<div class="e-panels" data-active="list"><button data-panel="list" aria-pressed="true">页面</button><button data-panel="insp" aria-pressed="false">属性与讲稿</button></div>
<aside class="e-list"></aside><aside class="e-insp"></aside><div class="e-scrub"></div><div id="e-tb"></div><div id="e-gut"><i></i></div><div id="lx-lintbox"></div>`;
  $$('.e-panels button').forEach(b => b.onclick = () => showPanel(b.dataset.panel));
  $('.e-top').onclick = e => { const a = e.target.dataset.a; if (!a) return;
    if (a === 'present') { e.stopPropagation(); ST.from = 'edit'; present(ST.i, 0); if (!ED.presentHinted) { ED.presentHinted = true; toast('按 Esc 返回编辑'); } }
    else if (a === 'gallery') gallery();
    else if (a === 'undo') { if (ED.undo.length) { ED.redo.push(JSON.stringify(LX.D)); LX.D = JSON.parse(ED.undo.pop()); ST.style = LX.STY[LX.D.meta.style] ? LX.D.meta.style : ST.style; deckChanged(); redraw(); } }
    else if (a === 'redo') { if (ED.redo.length) { ED.undo.push(JSON.stringify(LX.D)); LX.D = JSON.parse(ED.redo.pop()); ST.style = LX.STY[LX.D.meta.style] ? LX.D.meta.style : ST.style; deckChanged(); redraw(); } }
    else if (a === 'lint') openLintPanel();
    else if (a === 'project-save') saveProject();
    else if (a === 'html') save((txt(LX.D.meta.short) || 'deck').replace(/[^\w一-鿿]+/g, '-') + '.html', fileHTML(), 'text/html');
    else if (a === 'json') save('deck.json', deckJSON(), 'application/json');
    else if (a === 'copy') navigator.clipboard.writeText(deckJSON()).then(() => toast('已复制 deck.json 的内容'), () => toast('浏览器拒绝了复制'));
    else if (a === 'pdf') { staticMode('expand'); setTimeout(() => { try { print(); } catch (_) {} edit(); }, 300); } };
  initSave();
  if (LX.STY[ST.style] && ST.style !== (LX.D.meta.style || ORDER[0])) commit(() => { LX.D.meta.style = ST.style; });
  else redraw();
}
function save(name, text, type) {
  try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], {type})); a.download = name; document.body.appendChild(a); a.click(); a.remove();
    toast('已保存 ' + name + '。如果没有开始下载，请用“复制 JSON”。'); } catch (_) { toast('这个环境不能下载文件，请用“复制 JSON”。'); }
}
function fileHTML() {
  const imgs = {}; for (const k in DATA.images) { const {uri, w, h} = DATA.images[k]; imgs[k] = {uri, w, h}; }
  const data = JSON.stringify({...DATA, deck: LX.D, images: imgs, open: 'present'}).replace(/</g, '\\u003c');
  const styles = $$('head style').filter(s => !s.dataset.rt).map(s => s.outerHTML).join('');
  const scripts = $$('script[data-keep]').map(s => `<script data-keep>${s.textContent}<\/script>`).join('');
  return `<!DOCTYPE html><html lang="${document.documentElement.lang || 'en'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(txt(LX.D.meta.short) || 'Deck')}</title>${styles}</head><body><script id="lectern-data" type="application/json">${data}<\/script><div id="stage"></div><div id="ui"></div>${scripts}</body></html>`;
}
function redraw() {
  flushNotes();
  ED.editing = null; hideTB();
  const n = LX.D.slides.length; ST.i = Math.max(0, Math.min(ST.i, n - 1)); const s = LX.D.slides[ST.i];
  stage.innerHTML = deckHTML(ST.style); const S = $$('.slide', stage); S.forEach((x, k) => x.classList.toggle('cur', k === ST.i));
  const cur = S[ST.i], steps = +cur.dataset.steps, at = Math.min(ED.prev, steps); applyStep(cur, at);
  function fit() {
    // When the sidebars move below the preview, measure the space above the scrubber.
    const compact = $('.e-panels').offsetHeight > 0;
    const w = innerWidth - (compact ? 24 : 640);
    const h = compact ? $('.e-scrub').getBoundingClientRect().top - 72 : innerHeight - 150;
    document.body.style.setProperty('--fit', Math.max(.01, Math.min(w / 1920, h / 1080)));
  }
  fit();
  onresize = () => {
    if (ST.mode !== 'edit') return;
    fit(); gutter(cur, s);
    if (ED.editing) placeTB(ED.editing.getBoundingClientRect());
  };
  const bu = $('.e-top [data-a="undo"]'), br = $('.e-top [data-a="redo"]');
  if (bu) bu.disabled = !ED.undo.length; if (br) br.disabled = !ED.redo.length;
  // slide list
  $('.e-list').innerHTML = LX.D.slides.map((x, k) => `<div class="e-item${k === ST.i ? ' on' : ''}" data-k="${k}"><i>${k + 1}</i><span>${esc(plain(x.title))}</span>
<em><button data-m="up" title="上移">↑</button><button data-m="down" title="下移">↓</button><button data-m="dup" title="复制这一页">⧉</button><button data-m="del" title="删除这一页">✕</button></em></div>`).join('') +
    `<button class="e-add-slide" data-m="new">＋ 新建一页</button>`;
  $('.e-list').onclick = e => { const m = e.target.dataset.m, A = LX.D.slides;
    if (m === 'new') { commit(() => { const ids = new Set(A.map(x => x.id)); let n = 1; while (ids.has('slide-' + n)) n++;
      const sec = typeof A[ST.i].section === 'number' ? A[ST.i].section : 0;
      A.splice(ST.i + 1, 0, {id: 'slide-' + n, layout: 'flow', section: sec, full: true, title: '点这里写这一页的核心结论',
        steps: ['点这里写第一条要点，说明一个完整意思。', '点这里写第二条要点，可按需要增删或调整。']}); ST.i += 1; ED.prev = 99; }); return; }
    const it = e.target.closest('.e-item'); if (!it) return; const k = +it.dataset.k;
    if (!m) { ST.i = k; ED.prev = 99; return redraw(); }
    if (m === 'up') { if (k > 0) commit(() => { [A[k - 1], A[k]] = [A[k], A[k - 1]]; ST.i = k - 1; }); }
    else if (m === 'down') { if (k < A.length - 1) commit(() => { [A[k + 1], A[k]] = [A[k], A[k + 1]]; ST.i = k + 1; }); }
    else if (m === 'dup') commit(() => { const c = JSON.parse(JSON.stringify(A[k])), ids = new Set(A.map(x => x.id)), base = (A[k].id || 'slide').replace(/-copy(?:-\d+)?$/, '');
      let id = base + '-copy', n = 2; while (ids.has(id)) id = `${base}-copy-${n++}`; c.id = id; A.splice(k + 1, 0, c); ST.i = k + 1; });
    else if (m === 'del') { if (A.length > 1) { commit(() => { A.splice(k, 1); ST.i = Math.min(k, A.length - 1); }); toast('已删除，可点撤销恢复'); } else toast('至少保留一页'); } };
  // step scrubber
  $('.e-scrub').innerHTML = `<span>预览第几次点击：</span>` + Array.from({length: steps + 1}, (_, k) => `<button data-k="${k}" class="${k === at ? 'on' : ''}">${k === 0 ? '刚翻到这页' : '点击 ' + k}</button>`).join('');
  $('.e-scrub').onclick = e => { if (e.target.dataset.k != null) { ED.prev = +e.target.dataset.k; redraw(); } };
  // inspector
  const paths = [...new Set($$('[data-sp]', cur).map(e => e.dataset.sp))];
  const stepRows = paths.map(p => `<div class="e-step" data-p="${p}"><span>${esc(describe(p))}</span><button data-d="-1">−</button><b>${getAt(p) || '随页'}</b><button data-d="1">+</button></div>`).join('');
  const tk = LX.D.meta.tokens || {};
  const insp = $('.e-insp'), scroll = insp.scrollTop;
  // remember only panels the user opened or closed by hand; the others follow their default (e.g. 文字大小 opens when a size is set)
  const opened = new Map($$('details', insp).filter(d => String(d.open) !== d.dataset.def).map(d => [d.querySelector(':scope > summary')?.textContent.trim(), d.open]));
  insp.innerHTML = `<details open><summary>出现顺序</summary><p class="e-hint">每一项在第几次点击时出现。“随页”表示翻到这页就在。把鼠标放在一行上，页面里对应的元素会被框出来。</p>${stepRows || '<p class="e-hint">这一页没有可分步的元素。</p>'}
${s.layout === 'paperfig' ? '<button class="e-fig">调整原图的裁切和放大区域</button>' : ''}${s.chart && s.chart.kind === 'bars' ? `<p class="e-row"><button class="e-gap">${s.chart.gap ? '移除' : '添加'}差值标注</button><button class="e-sig">${s.chart.sig ? '移除' : '添加'}显著性标注</button></p>` : ''}</details>
${identityPanel()}${layoutPanel(s)}${sizePanel(cur)}<details open><summary>风格</summary><label>整套风格<select class="e-style">${ORDER.map(k => `<option value="${k}"${k === ST.style ? ' selected' : ''}>${esc(LX.STY[k].cn)} · ${esc(LX.STY[k].en)}</option>`).join('')}</select></label>
<label class="e-col">对照系列的颜色<input type="color" data-t="--a" value="${tk['--a'] || hex(cur, '--a')}"><i>${tk['--a'] ? '已自定义' : '风格默认'}</i></label>
<label class="e-col">焦点系列的颜色<input type="color" data-t="--b" value="${tk['--b'] || hex(cur, '--b')}"><i>${tk['--b'] ? '已自定义' : '风格默认'}</i></label>
<label class="e-col">强调色<input type="color" data-t="--e" value="${tk['--e'] || hex(cur, '--b')}"><i>${tk['--e'] ? '已自定义' : '风格默认'}</i></label>
<button class="e-tokreset">颜色恢复为风格默认</button><p class="e-hint">颜色改动对全稿生效，对比度不够时下面的检查会报出来。</p></details>
<details class="e-fact-panel"><summary>插入数字</summary><p class="e-hint">页面上的数字只能来自这张表。先点一下要改的文字，再点这里的一行。</p><input class="e-ff" placeholder="筛选，例如 rate 或 3.2"><div class="e-facts"></div></details>
<details open><summary>讲稿（这一页要说的话）</summary><textarea class="e-say" rows="10">${esc(s.say || '')}</textarea></details>
<details><summary>高级字段</summary><p class="e-hint">图表的标签、坐标范围、刻度等都在这里。改完按 Tab 或点别处生效。</p><div class="e-form">${form(s, '')}</div></details>
<details open><summary>检查</summary><div class="e-lintlist"></div></details>`;
  $$('details', insp).forEach(d => { d.dataset.def = String(d.open); const key = d.querySelector(':scope > summary')?.textContent.trim(); if (opened.has(key)) d.open = opened.get(key); });
  insp.scrollTop = scroll;
  $$('.e-step', insp).forEach(r => { const p = r.dataset.p, hl = on => $$(`[data-sp="${p}"]`, cur).forEach(e => e.classList.toggle('e-hl', on));
    r.onmouseenter = () => hl(true); r.onmouseleave = () => hl(false);
    r.onclick = e => { const d = +e.target.dataset.d; if (!d) return; const v = getAt(p) + d;
      if (v > 4) return toast('一页最多 4 次点击');
      commit(() => { setAt(p, Math.max(0, v)); ED.prev = Math.max(0, v); }); }; });
  $('.e-style', insp).onchange = e => { ST.style = e.target.value; commit(() => { LX.D.meta.style = ST.style; }); };
  $$('.e-col input', insp).forEach(i => i.onchange = () => commit(() => { (LX.D.meta.tokens ||= {})[i.dataset.t] = i.value; }));
  $('.e-tokreset', insp).onclick = () => commit(() => { delete LX.D.meta.tokens; });
  const say = $('.e-say', insp);
  say.oninput = () => { if (!ED.noteBefore) ED.noteBefore = JSON.stringify(LX.D); s.say = say.value; deckChanged();
    clearTimeout(ED.noteTimer); ED.noteTimer = setTimeout(flushNotes, 500); };
  say.onblur = flushNotes;
  const ff = $('.e-ff', insp), drawFacts = () => { const q = ff.value.toLowerCase();
    $('.e-facts', insp).innerHTML = Object.entries(LX.F).filter(([k, f]) => !q || k.toLowerCase().includes(q) || f.text.includes(q)).slice(0, 60)
      .map(([k, f]) => `<button data-k="${k}" title="${esc(f.how)}"><b>${esc(f.text)}</b><code>{${k}}</code><span>${esc(f.how)}</span></button>`).join(''); };
  ff.oninput = drawFacts; drawFacts();
  $('.e-facts', insp).onmousedown = e => { const b = e.target.closest('button'); if (!b) return; e.preventDefault(); if (ED.editing) { insertFact(b.dataset.k); return; }
    const tok = `{${b.dataset.k}}`, f = ED.last;
    if (f && document.contains(f)) { if (f.isContentEditable) document.execCommand('insertText', false, tok); else { f.setRangeText(tok, f.selectionStart, f.selectionEnd, 'end'); } }
    else navigator.clipboard.writeText(tok).then(() => toast('已复制 ' + tok), () => {}); };
  $$('.e-form [data-f]', insp).forEach(f => { f.onfocus = () => ED.last = f; f.onchange = () => commit(() => { const p = f.dataset.f;
    if (p.endsWith('.size')) return setSize(p.slice(0, -5), +f.value);
    const old = getP(s, p);
    setP(s, p, f.type === 'checkbox' ? f.checked : typeof old === 'number' ? +f.value : Array.isArray(old) ? f.value.split(',').map((x, i) => typeof old[i] === 'number' && x.trim() !== '' && !isNaN(+x) ? +x : x.trim()) : f.value); }); });
  const fb = $('.e-fig', insp); if (fb) fb.onclick = figureEditor;
  bindPanels(insp, s, cur);
  const gb = $('.e-gap', insp), sb = $('.e-sig', insp), nx = () => Math.min(4, +cur.dataset.steps + 1);
  if (gb) gb.onclick = () => commit(() => { if (s.chart.gap) delete s.chart.gap; else s.chart.gap = {text: ['difference between', 'the two groups'], at: nx()}; ED.prev = 99; });
  if (sb) sb.onclick = () => commit(() => { if (s.chart.sig) delete s.chart.sig; else s.chart.sig = {text: 'test result: insert a registered number', at: nx()}; ED.prev = 99; });
  bindStage(cur, s);
  clearTimeout(ED.timer); ED.timer = setTimeout(runLint, 250);
}
function flushNotes() {
  if (!ED.noteBefore) return;
  clearTimeout(ED.noteTimer);
  if (ED.noteBefore !== JSON.stringify(LX.D)) {
    ED.redo = []; ED.undo.push(ED.noteBefore); if (ED.undo.length > 80) ED.undo.shift();
  }
  ED.noteBefore = null;
}
function openLintPanel() {
  showPanel('insp');
  if (ED.lintResults?.length) { ST.i = ED.lintResults[0].slide - 1; ED.prev = 99; redraw(); }
  const insp = $('.e-insp'), panel = $$(':scope > details', insp).find(d => d.querySelector('summary')?.textContent.trim() === '检查');
  if (panel) { panel.open = true; insp.scrollTop += panel.getBoundingClientRect().top - insp.getBoundingClientRect().top - 8; }
}
function form(o, base) {
  return Object.entries(o).map(([k, v]) => { const p = base ? base + '.' + k : k;
    if (p === 'id') return `<label class="e-f"><span>页面编号</span><input data-f="id" value="${esc(v)}" readonly title="页面编号不可修改"></label>`;
    if (p === 'layout') return `<label class="e-f"><span>页面版式</span><select data-f="layout">${[['title', '封面'], ['fig', '图表'], ['flow', '流程'], ['models', '模型'], ['paperfig', '论文图片'], ['close', '结尾']].map(([key, name]) => `<option value="${key}"${v === key ? ' selected' : ''}>${name}</option>`).join('')}</select></label>`;
    if (v == null) return ''; if (typeof v === 'boolean') return `<label class="e-f"><span>${k}</span><input type="checkbox" data-f="${p}"${v ? ' checked' : ''}></label>`;
    if (typeof v === 'number') return `<label class="e-f"><span>${k}</span><input type="number" step="any" data-f="${p}" value="${v}"></label>`;
    if (typeof v === 'string') return `<label class="e-f"><span>${k}</span><textarea rows="${Math.min(4, Math.ceil(v.length / 34) || 1)}" data-f="${p}">${esc(v)}</textarea></label>`;
    if (Array.isArray(v) && v.every(x => x == null || typeof x !== 'object')) return `<label class="e-f"><span>${k}</span><input data-f="${p}" value="${esc(v.join(', '))}"></label>`;
    return `<details class="e-sub"><summary>${k}</summary>${form(v, p)}</details>`; }).join('');
}
const LINT_ZH = {
  'provenance': ['数字未登记', '从“插入数字”选用已登记的数字。'],
  'min-size': ['文字太小', '放大文字，或减少这一页的内容。'],
  'giant': ['文字大过标题', '缩小这处文字。'],
  'overflow': ['内容超出页面', '缩短文字或缩小文字。'],
  'eyebrow': ['文字压到标题上方', '调整文字或页面版式。'],
  'stat-callout': ['数字大过正文', '缩小这处数字。'],
  'contrast': ['颜色不够清楚', '换用对比更强的文字颜色。'],
  'one-family': ['字体不统一', '统一这一页的字体。'],
  'title-lines': ['标题行数太多', '缩短标题或缩小标题。'],
  'assertion': ['标题不是完整句子', '把标题写成一句完整的话，末尾不用冒号。'],
  'fragment': ['文字太短', '把这段写成完整句子。'],
  'overlap': ['内容互相遮挡', '缩短文字或调整页面版式。'],
  'label-collision': ['图表标签重叠', '缩短标签或调整图表。'],
  'step-gap': ['出现顺序有空档', '让每次点击都出现一项。'],
  'too-many-clicks': ['点击次数太多', '把内容分到另一页。'],
  'logo-place': ['标识位置不对', '把标识放在封面或页脚。'],
  'logo-size': ['标识太大', '缩小标识。'],
  'logo-stretch': ['标识变形', '按原比例放置标识。'],
  'figure-credit': ['图片缺少来源', '填写图片来源。'],
  'figure-legible': ['图片文字太小', '放大图片中的文字区域。']
};
function runLint() {
  const box = $('#lx-lintbox'); if (!box) return; box.innerHTML = deckHTML(ST.style); $$('.slide', box).forEach(s => applyStep(s, +s.dataset.steps));
  document.fonts.ready.then(() => { const res = LINT(box); box.innerHTML = ''; const badge = $('.e-lint'), list = $('.e-lintlist'); if (!badge) return; ED.lintResults = res;
    badge.textContent = res.length ? `检查：${res.length} 项未过` : '检查：全部通过'; badge.className = 'e-lint ' + (res.length ? 'bad' : 'ok');
    list.innerHTML = res.length ? res.map(r => { const [name, hint] = LINT_ZH[r.rule] || ['页面检查未通过', '检查这一页的内容。'];
      return `<button data-k="${r.slide - 1}" title="${esc(r.msg)}"><b>第 ${r.slide} 页 · ${name}</b><span>${hint}</span></button>`; }).join('') : '<p class="e-hint">当前风格下没有问题。交付前换几种风格各看一眼。</p>';
    list.onclick = e => { const b = e.target.closest('button'); if (b) { ST.i = +b.dataset.k; ED.prev = 99; redraw(); } }; });
}
function figureEditor() {
  const s = LX.D.slides[ST.i], fg = s.figure, im = LX.IMG[fg.src], crop = [...(fg.crop || [0, 0, 1, 1])];
  const fo = fg.focus ? fg.focus.box : [0.25, 0.25, 0.5, 0.5], foc = [crop[0] + fo[0] * crop[2], crop[1] + fo[1] * crop[3], fo[2] * crop[2], fo[3] * crop[3]];
  const W = Math.min(innerWidth - 120, 1000, (innerHeight - 220) * im.w / im.h), H = W * im.h / im.w, m = document.createElement('div'); m.className = 'e-modal';
  const handles = '<i data-h="nw"></i><i data-h="ne"></i><i data-h="sw"></i><i data-h="se"></i>';
  m.innerHTML = `<div class="e-box"><p><b>原图的裁切和放大区域</b>　实线框是页面上显示的范围，虚线框是点击后放大到的范围。拖动框移动，拖四个角改大小。原图本身不会被改动。</p>
<div class="e-canvas" style="width:${W}px;height:${H}px;background-image:url(${im.uri})"><div class="e-rect crop">${handles}</div><div class="e-rect focus">${handles}</div></div>
<p><label><input type="checkbox" class="e-usef"${fg.focus ? ' checked' : ''}> 点击后放大到虚线框</label><span class="e-sp"></span><button data-a="cancel">取消</button><button data-a="ok" class="pri">完成</button></p></div>`;
  document.body.appendChild(m);
  const bind = (cls, b) => { const r = $('.' + cls, m), put = () => Object.assign(r.style, {left: b[0] * W + 'px', top: b[1] * H + 'px', width: b[2] * W + 'px', height: b[3] * H + 'px'}); put();
    r.onpointerdown = e => { e.preventDefault(); r.setPointerCapture(e.pointerId); const h = e.target.dataset.h || '', x0 = e.clientX, y0 = e.clientY, b0 = [...b], r0 = b0[0] + b0[2], bot0 = b0[1] + b0[3];
      r.onpointermove = ev => { const dx = (ev.clientX - x0) / W, dy = (ev.clientY - y0) / H;
        if (h) {
          if (h.includes('w')) { const nx = Math.max(0, Math.min(r0 - .05, b0[0] + dx)); b[0] = nx; b[2] = r0 - nx; }
          if (h.includes('e')) b[2] = Math.max(.05, Math.min(1 - b0[0], b0[2] + dx));
          if (h.includes('n')) { const ny = Math.max(0, Math.min(bot0 - .05, b0[1] + dy)); b[1] = ny; b[3] = bot0 - ny; }
          if (h.includes('s')) b[3] = Math.max(.05, Math.min(1 - b0[1], b0[3] + dy));
        } else { b[0] = Math.max(0, Math.min(1 - b0[2], b0[0] + dx)); b[1] = Math.max(0, Math.min(1 - b0[3], b0[1] + dy)); } put(); };
      r.onpointerup = r.onpointercancel = () => { r.onpointermove = null; }; }; };
  bind('crop', crop); bind('focus', foc);
  const uf = $('.e-usef', m), tog = () => $('.focus', m).style.display = uf.checked ? '' : 'none'; uf.onchange = tog; tog();
  m.onclick = e => { const a = e.target.dataset.a; if (!a) return; m.remove(); if (a !== 'ok') return;
    commit(() => { const r4 = v => +v.toFixed(4); fg.crop = crop.map(r4);
      if (uf.checked) { const x0 = Math.max(crop[0], foc[0]), y0 = Math.max(crop[1], foc[1]), x1 = Math.min(crop[0] + crop[2], foc[0] + foc[2]), y1 = Math.min(crop[1] + crop[3], foc[1] + foc[3]);
        fg.focus = {box: [(x0 - crop[0]) / crop[2], (y0 - crop[1]) / crop[3], Math.max(.05, (x1 - x0) / crop[2]), Math.max(.05, (y1 - y0) / crop[3])].map(r4), at: (fg.focus && fg.focus.at) || 1}; }
      else delete fg.focus; ED.prev = 99; }); };
}
addEventListener('beforeunload', e => { if (ED.dirty) { e.preventDefault(); e.returnValue = ''; } });
/* ===================== Slides-like editing on the page ===================== */
const KINDS = [['s', '加粗'], ['a', '对照系列色'], ['b', '焦点系列色'], ['e', '强调色'], ['m', '次要灰']];
const LISTP = p => { const m = /^(notes|steps|points)\.(\d+)$/.exec(p); return m && [m[1], +m[2]]; };
function hideTB() { const t = $('#e-tb'); if (t) { t.style.display = 'none'; t.innerHTML = ''; t.className = ''; } $$('.e-sel').forEach(e => e.classList.remove('e-sel')); }
function placeTB(r) { const tb = $('#e-tb'); tb.style.display = 'flex'; const w = tb.offsetWidth, h = tb.offsetHeight;
  let x = r.left + r.width / 2 - w / 2, y = r.top - h - 12; if (y < 56) y = r.bottom + 12; if (y + h > innerHeight - 50) y = Math.max(56, r.top + 8);
  const compact = $('.e-panels').offsetHeight > 0;
  tb.style.left = Math.max(compact ? 6 : 236, Math.min(innerWidth - (compact ? 6 : 356) - w, x)) + 'px';
  tb.style.top = y + 'px'; }
const swatch = (cur, k) => { const css = getComputedStyle(cur), v = k === 's' ? '' : css.getPropertyValue(k === 'm' ? '--mute' : k === 'e' ? '--e' : (k === 'a' ? '--a' : '--b')).trim();
  return v || css.getPropertyValue(k === 'e' ? '--b' : '--ink').trim(); };
function hex(el, v) { const c = getComputedStyle(el).getPropertyValue(v).trim(); if (/^#[0-9a-f]{6}$/i.test(c)) return c;
  const m = c.match(/[\d.]+/g); return m ? '#' + m.slice(0, 3).map(x => (+x).toString(16).padStart(2, '0')).join('') : '#000000'; }
function deckJSON() { const D = JSON.parse(JSON.stringify(LX.D)), used = [...new Set(JSON.stringify(D).match(/upload\/[\w.-]+/g) || [])];
  if (used.length) D.uploads = Object.fromEntries(used.filter(k => LX.IMG[k]).map(k => [k, LX.IMG[k].uri])); return JSON.stringify(D, null, 1); }
function pickImage(cb) { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*';
  i.onchange = () => { const f = i.files[0]; if (!f) return; const rd = new FileReader();
    rd.onload = () => { const im = new Image(); im.onload = () => { const key = 'upload/' + Date.now().toString(36) + '-' + f.name.replace(/[^\w.-]+/g, '_');
      LX.IMG[key] = {uri: rd.result, w: im.naturalWidth || 300, h: im.naturalHeight || 100, v: '--img' + Object.keys(LX.IMG).length};
      document.documentElement.style.setProperty(LX.IMG[key].v, `url(${rd.result})`); cb(key, LX.IMG[key]); }; im.src = rd.result; };
    rd.readAsDataURL(f); };
  i.click(); }
/* markup <-> page: the page shows formatted text; on leaving, the DOM is turned back into deck markup */
function ser(n) { let o = '';
  for (const c of n.childNodes) {
    if (c.nodeType === 3) { o += c.textContent; continue; } if (c.nodeType !== 1) continue;
    if (c.dataset.fact) o += `{${c.dataset.fact}}`; else if (c.classList.contains('cite')) o += `[c|${c.textContent}]`;
    else if (c.classList.contains('k')) { const k = ['s', 'a', 'b', 'e', 'm'].find(x => c.classList.contains(x)), t = ser(c); o += t.trim() && k ? `[${k}|${t}]` : t; }
    else if (c.tagName === 'BR') o += '\n'; else o += ser(c); }
  return o; }
function fmt(elm, kind) {
  const sel = getSelection(); if (!sel.rangeCount) return; const r = sel.getRangeAt(0); if (!elm.contains(r.commonAncestorContainer)) return;
  if (r.collapsed) return toast('先选中要改的文字');
  const probe = r.cloneContents(); if (probe.querySelector('.cite')) return toast('文献引用保持原样，不能再加格式');
  const frag = r.extractContents(); frag.querySelectorAll('.k').forEach(x => x.replaceWith(...x.childNodes));
  const node = document.createElement(kind === 's' ? 'strong' : 'span');
  if (kind !== 'clear') node.className = 'k ' + kind;
  node.appendChild(frag); r.insertNode(node);
  // A range inside a formatted span collapses inside that span. Split it around the replacement.
  while (node.parentElement !== elm && node.parentElement?.classList.contains('k')) {
    const old = node.parentElement, after = old.cloneNode(false);
    while (node.nextSibling) after.appendChild(node.nextSibling);
    old.after(node, after);
    const tail = old.lastChild;
    if (tail?.nodeType === 3) { const m = /\s+$/.exec(tail.textContent);
      if (m) { tail.textContent = tail.textContent.slice(0, -m[0].length); node.before(document.createTextNode(m[0])); } }
    if (!old.textContent) old.remove();
    if (!after.textContent) after.remove();
    else {
      const first = after.firstChild;
      if (first?.nodeType === 3) { const m = /^\s+/.exec(first.textContent);
        if (m) { first.textContent = first.textContent.slice(m[0].length); after.before(document.createTextNode(m[0])); } }
      if (!after.textContent) after.remove();
    }
  }
  const nr = document.createRange();
  if (kind === 'clear') { const first = node.firstChild, last = node.lastChild; node.replaceWith(...node.childNodes);
    if (first && last) { nr.setStartBefore(first); nr.setEndAfter(last); } else nr.selectNodeContents(elm); }
  else nr.selectNodeContents(node);
  sel.removeAllRanges();
  sel.addRange(nr); ED.range = nr.cloneRange(); }
function insertFact(k) {
  const elm = ED.editing; if (!elm) return; elm.focus(); const sel = getSelection(); sel.removeAllRanges(); let r = ED.range;
  if (!r || !elm.contains(r.commonAncestorContainer)) { r = document.createRange(); r.selectNodeContents(elm); r.collapse(false); }
  sel.addRange(r); const sp = document.createElement('span'); sp.dataset.fact = k; sp.contentEditable = 'false'; sp.textContent = LX.F[k].text.replace(/-/g, M);
  r.deleteContents(); r.insertNode(sp); r.setStartAfter(sp); r.collapse(true); sel.removeAllRanges(); sel.addRange(r); ED.range = r.cloneRange(); }
function factPicker(onPick) {
  return `<div class="e-fp"><input class="e-fpq" placeholder="找数字：rate、3.2、gap…"><div class="e-fpl"></div></div>`; }
function bindFactPicker(root, onPick) { const q = $('.e-fpq', root), L = $('.e-fpl', root), draw = () => { const v = q.value.toLowerCase();
    L.innerHTML = Object.entries(LX.F).filter(([k, f]) => !v || k.toLowerCase().includes(v) || f.text.includes(v) || f.how.toLowerCase().includes(v)).slice(0, 40)
      .map(([k, f]) => `<button data-k="${k}"><b>${esc(f.text)}</b><span>${esc(f.how)}</span></button>`).join(''); };
  q.oninput = draw; draw(); L.onmousedown = e => { const b = e.target.closest('button'); if (b) { e.preventDefault(); onPick(b.dataset.k); } }; }
/* finishing an edit: any press outside the text being edited and its toolbar */
addEventListener('pointerdown', e => { if (ST.mode !== 'edit' || !ED.editing) return; if (ED.editing.contains(e.target) || e.target.closest('#e-tb,.e-fact-panel')) return;
  const tp = e.target.closest('#stage [data-path]'); finishText(true);
  if (tp) { const n = $(`#stage .slide.cur [data-path="${tp.dataset.path}"]`); if (n) { e.preventDefault(); editText(n, {clientX: e.clientX, clientY: e.clientY}); } } }, true);
document.addEventListener('selectionchange', () => { const el = ED.editing, sel = getSelection(); if (el && sel.rangeCount && el.contains(sel.getRangeAt(0).commonAncestorContainer)) ED.range = sel.getRangeAt(0).cloneRange(); });
/* check whether the edited text overflows the slide, its own box, or pushes sibling blocks into overlap/overflow */
function isOverflowing(elm, cur) {
  const R0 = cur.getBoundingClientRect(); if (!R0.width || !R0.height) return false;
  const sc = R0.width / 1920, tol = Math.max(1, sc), cs = getComputedStyle(elm);
  if (elm.clientWidth > 0 && elm.scrollWidth > elm.clientWidth + (cs.fontStyle === 'italic' ? 12 : 4)) return true;
  if (elm.clientHeight > 0 && cs.overflowY !== 'visible' && elm.scrollHeight > elm.clientHeight + 4) return true;
  const out = r => r.width > 0 && (r.left < R0.left - tol || r.right > R0.right + tol || r.top < R0.top - tol || r.bottom > R0.bottom + tol);
  if (out(elm.getBoundingClientRect())) return true;
  const rng = document.createRange(); rng.selectNodeContents(elm);
  if (out(rng.getBoundingClientRect())) return true;
  const blk = elm.closest('h1,h2,p,li,figcaption,footer') || elm;
  const blocks = [...cur.querySelectorAll('h1,h2,p,li,figcaption,table,svg,footer,.pf,.logos,.qr')]
    .filter(e => !e.parentElement.closest('p,li,figcaption,table,svg,footer') && e.getBoundingClientRect().width && !e.closest('.off'));
  const hit = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 4 * sc && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4 * sc;
  const br = blk.getBoundingClientRect();
  for (const o of blocks) { if (o === blk || blk.contains(o) || o.contains(blk)) continue; if (hit(br, o.getBoundingClientRect())) return true; }
  const scope = elm.closest('.words,.notes,figure,.right,.foot,.L-close ol') || (elm.tagName === 'H2' ? cur : null);
  if (scope) {
    const foot = cur.querySelector('footer'), fr = foot && foot.getBoundingClientRect().width ? foot.getBoundingClientRect() : null;
    const cfoot = cur.classList.contains('L-close') ? cur.querySelector('.foot') : null;
    const cfr = cfoot && cfoot.getBoundingClientRect().width ? cfoot.getBoundingClientRect() : null;
    for (const e of blocks) {
      if (e === blk || e === foot || !scope.contains(e)) continue;
      const eb = e.getBoundingClientRect();
      if (eb.bottom > R0.bottom + tol || eb.right > R0.right + tol) return true;
      if (fr && hit(eb, fr)) return true;
      if (cfr && !cfoot.contains(e) && hit(eb, cfr)) return true;
    }
  }
  return false;
}
function normalSpaces(t, src) {
  if (!t.includes('\u00a0') || t === src) return t;
  if (!src.includes('\u00a0')) return t.replace(/\u00a0/g, ' ');
  // Keep only nonbreaking spaces that still match a character in the source text.
  const rows = Array.from({length: src.length + 1}, () => new Uint32Array(t.length + 1));
  for (let i = src.length - 1; i >= 0; i--) for (let j = t.length - 1; j >= 0; j--)
    rows[i][j] = src[i] === t[j] ? rows[i + 1][j + 1] + 1 : Math.max(rows[i + 1][j], rows[i][j + 1]);
  const keep = new Set(); let i = 0, j = 0;
  while (i < src.length && j < t.length) {
    if (src[i] === t[j]) { if (t[j] === '\u00a0') keep.add(j); i++; j++; }
    else if (rows[i + 1][j] >= rows[i][j + 1]) i++; else j++;
  }
  return t.split('').map((c, k) => c === '\u00a0' && !keep.has(k) ? ' ' : c).join('');
}
function finishText(keep, then) { const elm = ED.editing; if (!elm) return; ED.editing = null;
  const p = elm.dataset.path, src = getText(p), oldSz = ED.size0 ?? getSize(p), newSz = ED.size ?? oldSz;
  const t = normalSpaces(ser(elm), src);  // keep the author's spaces and line breaks
  const textChanged = keep && t !== src, sizeChanged = keep && newSz !== oldSz;
  if (then) return commit(() => { if (textChanged) setText(p, t); if (sizeChanged) setSize(p, newSz); then(); });
  if (textChanged || sizeChanged) commit(() => { if (textChanged) setText(p, t); if (sizeChanged) setSize(p, newSz); }); else redraw(); }
function editText(elm, ev) {
  if (ED.editing === elm) return; const cur = elm.closest('.slide'), p = elm.dataset.path, lst = LISTP(p);
  hideTB(); ED.editing = elm; ED.size0 = getSize(p); ED.size = ED.size0;
  elm.contentEditable = 'true'; elm.classList.add('e-editing'); $$('[data-fact],.cite', elm).forEach(f => f.contentEditable = 'false');
  elm.focus(); const sel = getSelection(); let r = ev && document.caretRangeFromPoint ? document.caretRangeFromPoint(ev.clientX, ev.clientY) : null;
  if (!r || !elm.contains(r.startContainer)) { r = document.createRange(); r.selectNodeContents(elm); r.collapse(false); } sel.removeAllRanges(); sel.addRange(r); ED.range = r.cloneRange();
  const tb = $('#e-tb'); tb.className = 'txt';
  tb.innerHTML = KINDS.map(([k, n]) => `<button data-f="${k}" title="${n}" class="sw${k === 's' ? ' bold' : ''}"${k === 's' ? '' : ` style="--c:${swatch(cur, k)}"`}>${k === 's' ? 'B' : ''}</button>`).join('') +
    `<button data-f="clear" title="清除格式">清除</button>` +
    `<i class="e-div"></i><button data-f="sz-" title="字号缩小一档（×0.92）">A−</button><button data-f="sz+" title="字号放大一档（×1.08）">A＋</button><button data-f="sz0" title="恢复风格默认字号">原大小</button><span class="e-szv"></span>` +
    `<i class="e-div"></i><span class="e-note" title="Enter 完成，Shift+Enter 换行">⇧⏎ 换行</span><i class="e-div"></i><button data-f="num">插入数字</button>` +
    (lst ? `<i class="e-div"></i><button data-f="up" title="上移">↑</button><button data-f="down" title="下移">↓</button><button data-f="add" title="在下面加一段">＋</button><button data-f="dup" title="复制这一段">⧉</button><button data-f="del" title="删除这一段">✕</button>` : '') +
    `<div class="e-ovf"></div><div class="e-tbx"></div>`;
  let ov_fail = false;  // set when 缩小到放得下 found no size/line break that fits
  const previewSize = k => { ED.size = clampSize(k); if (ED.size) elm.dataset.sz = String(ED.size); else delete elm.dataset.sz; applyElSize(elm, ED.size); };
  const syncSizeUI = () => {
    const bDec = $('[data-f="sz-"]', tb), bInc = $('[data-f="sz+"]', tb), bRst = $('[data-f="sz0"]', tb), sv = $('.e-szv', tb), ov = $('.e-ovf', tb);
    if (bDec) bDec.disabled = ED.size <= SIZE_MIN;
    if (bInc) bInc.disabled = ED.size >= SIZE_MAX;
    if (bRst) bRst.disabled = ED.size === 0;
    if (sv) sv.textContent = fmtSize(ED.size);
    if (ov) {
      if (isOverflowing(elm, cur)) {
        ov.innerHTML = ov_fail || ED.size <= SIZE_MIN
          ? `<span>缩小并换行后仍放不下，请删减文字</span>`
          : `<span>超出页面</span><button data-f="fit">缩小到放得下</button>`;
      } else ov.innerHTML = '';
    }
    placeTB(elm.getBoundingClientRect());
  };
  syncSizeUI();
  tb.onmousedown = e => { if (!e.target.closest('input')) e.preventDefault(); };
  tb.onclick = e => { const b = e.target.closest('[data-f]'); if (!b || b.disabled) return; const f = b.dataset.f;
    if (KINDS.some(([k]) => k === f) || f === 'clear') { fmt(elm, f); syncSizeUI(); return; }
    if (f === 'sz-') { previewSize(ED.size - 1); syncSizeUI(); return; }
    if (f === 'sz+') { previewSize(ED.size + 1); syncSizeUI(); return; }
    if (f === 'sz0') { previewSize(0); syncSizeUI(); return; }
    if (f === 'fit') {
      // 1) smaller sizes; 2) if that is not enough, one line break near the middle (after ':' when close), then sizes again
      const k0 = ED.size, tryDown = from => { for (let k = from; k >= SIZE_MIN; k--) { previewSize(k); if (!isOverflowing(elm, cur)) return true; } return false; };
      if (tryDown(k0 - 1)) { syncSizeUI(); return; }
      const undo = breakNearMiddle(elm);
      if (undo) { if (tryDown(k0)) { toast('已在中间加了一个换行'); syncSizeUI(); return; } undo(); }
      previewSize(k0); ov_fail = true; syncSizeUI(); return;
    }
    if (f === 'num') { const x = $('.e-tbx', tb); if (x.innerHTML) { x.innerHTML = ''; placeTB(elm.getBoundingClientRect()); return; } x.innerHTML = factPicker(); bindFactPicker(x, k => { insertFact(k); syncSizeUI(); }); $('.e-fpq', x).focus(); placeTB(elm.getBoundingClientRect()); return; }
    const [arr, k] = lst, s = LX.D.slides[ST.i]; let next = null, select = false;
    finishText(true, () => { const A = s[arr];
      if (f === 'up' && k > 0) { [A[k - 1], A[k]] = [A[k], A[k - 1]]; next = k - 1; }
      else if (f === 'down' && k < A.length - 1) { [A[k + 1], A[k]] = [A[k], A[k + 1]]; next = k + 1; }
      else if (f === 'dup') { A.splice(k + 1, 0, JSON.parse(JSON.stringify(A[k]))); next = k + 1; select = true; }
      else if (f === 'add') { A.splice(k + 1, 0, {t: cur.lang === 'zh' ? '在这里写一句完整的话。' : 'New paragraph: write a complete sentence here.', at: (A[k] && A[k].at) || 0}); next = k + 1; select = true; }
      else if (f === 'del') { if (A.length > 1 || arr === 'notes') A.splice(k, 1); else toast('至少保留一项'); } ED.prev = 99; });
    if (next != null) { const n = $(`#stage .slide.cur [data-path="${arr}.${next}"]`);
      if (n) { editText(n); if (select) { const r = document.createRange(), sel = getSelection(); r.selectNodeContents(n); sel.removeAllRanges(); sel.addRange(r); ED.range = r.cloneRange(); } } } };
  elm.oninput = () => syncSizeUI();
  elm.onkeydown = k => { if (k.isComposing || k.keyCode === 229) return;  // IME (pinyin etc.) uses Enter to confirm a word
    if (k.key === 'Enter' && k.shiftKey) { k.preventDefault(); document.execCommand('insertLineBreak'); syncSizeUI(); } else if (k.key === 'Enter') { k.preventDefault(); finishText(true); } else if (k.key === 'Escape') finishText(false);
    else if ((k.metaKey || k.ctrlKey) && k.key.toLowerCase() === 'b') { k.preventDefault(); fmt(elm, 's'); syncSizeUI(); }
    else if ((k.metaKey || k.ctrlKey) && ['i', 'u'].includes(k.key.toLowerCase())) k.preventDefault(); };
  elm.onpaste = e => { e.preventDefault(); const lines = (e.clipboardData.getData('text/plain') || '').replace(/\r\n?/g, '\n').split('\n');
    const sel = getSelection(), r = sel.rangeCount ? sel.getRangeAt(0) : ED.range;
    if (!r || !elm.contains(r.commonAncestorContainer)) return;
    const frag = document.createDocumentFragment(); let last;
    lines.forEach((line, i) => { if (i) { last = document.createElement('br'); frag.appendChild(last); }
      if (line) { last = document.createTextNode(line.replace(/[^\S\n]+/g, ' ')); frag.appendChild(last); } });
    r.deleteContents(); r.insertNode(frag);
    if (last) { r.setStartAfter(last); r.collapse(true); sel.removeAllRanges(); sel.addRange(r); ED.range = r.cloneRange(); } syncSizeUI(); };
}
/* insert one <br> at the space nearest the middle of the visible text (prefer right after ':' or '：' when it is close);
   returns a function that undoes it, or null when there is no place to break */
function breakNearMiddle(elm) {
  const nodes = [], w = document.createTreeWalker(elm, NodeFilter.SHOW_TEXT); let n, total = 0;
  while ((n = w.nextNode())) { if (n.parentElement.closest('[data-fact],.cite')) { total += n.textContent.length; continue; } nodes.push([n, total]); total += n.textContent.length; }
  if (elm.querySelector('br') || /\n/.test(elm.innerText.trim())) return null;  // already on several lines
  const cand = [];
  for (const [node, off] of nodes) { const t = node.textContent;
    for (let i = 0; i < t.length; i++) if (t[i] === ' ' || /[，：、；]/.test(t[i])) cand.push({node, i, pos: off + i, colon: /[:：]/.test(t[i - 1] || '') || t[i] === '：'}); }
  const mid = total / 2, inner = cand.filter(c => c.pos > total * 0.2 && c.pos < total * 0.8); if (!inner.length) return null;
  const best = inner.reduce((a, c) => (Math.abs(c.pos - mid) - (c.colon ? total * 0.25 : 0)) < (Math.abs(a.pos - mid) - (a.colon ? total * 0.25 : 0)) ? c : a);
  const t = best.node.textContent, keep = t[best.i] !== ' ', before = t.slice(0, best.i + (keep ? 1 : 0)), after = t.slice(best.i + 1);
  const br = document.createElement('br'), tail = document.createTextNode(after);
  best.node.textContent = before; best.node.after(br, tail);
  return () => { best.node.textContent = t; br.remove(); tail.remove(); };
}
/* labels inside charts and tables: a small field over the label */
function editLabel(node) {
  const p = node.dataset.lpath, s = LX.D.slides[ST.i], v = getP(s, p), arr = Array.isArray(v), tb = $('#e-tb'); hideTB(); node.classList.add('e-sel');
  tb.className = 'lbl'; tb.innerHTML = `<textarea class="e-lin" rows="3">${esc(arr ? v.join('\n') : v)}</textarea><button data-f="ok" class="pri">好</button><button data-f="num">插入数字</button>
<p class="e-hint">每行是一行标签。数字只能从“插入数字”里选。</p><div class="e-tbx"></div>`;
  placeTB(node.getBoundingClientRect()); const inp = $('.e-lin', tb); inp.focus(); inp.select();
  const done = () => { const t = inp.value.replace(/\r\n?/g, '\n').trim(); if (!t) return hideTB(); commit(() => setP(s, p, arr ? t.split('\n') : t)); };
  inp.onkeydown = e => { if (e.isComposing || e.keyCode === 229) return; if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); done(); } if (e.key === 'Escape') hideTB(); };
  tb.onclick = e => { const f = (e.target.closest('[data-f]') || {}).dataset?.f; if (f === 'ok') done();
    if (f === 'num') { const x = $('.e-tbx', tb); x.innerHTML = factPicker(); bindFactPicker(x, k => { inp.setRangeText(`{${k}}`, inp.selectionStart, inp.selectionEnd, 'end'); inp.focus(); }); placeTB(node.getBoundingClientRect()); } };
  tb.onmousedown = null;
}
/* images: logos, the recurring anchor, paper figures */
function assetTB(node, replaced = false) {
  const a = node.dataset.asset, s = LX.D.slides[ST.i], m = LX.D.meta, tb = $('#e-tb'); hideTB(); tb.onmousedown = null; const box = node.classList.contains('asset') ? node.firstElementChild : node; box.classList.add('e-sel'); tb.className = 'img';
  if (a.startsWith('logo.')) { const k = +a.split('.')[1], l = m.logos[k];
    tb.innerHTML = `<b>Logo ${k + 1}</b><button data-f="rep">换一张图片</button><button data-f="dark">${l.dark ? '换' : '加'}深色背景用的版本</button>${k ? '<button data-f="first">放到最前</button>' : ''}<button data-f="add">再加一个 logo</button><button data-f="del">删除</button>
<p class="e-hint">页脚只放第一个 logo，扉页放全部。图片不会被拉伸或改色。</p>`;
    tb.onclick = e => { const f = (e.target.closest('[data-f]') || {}).dataset?.f; if (!f) return;
      if (f === 'rep') pickImage(key => commit(() => { l.file = key; delete l.dark; }));
      if (f === 'dark') pickImage(key => commit(() => { l.dark = key; }));
      if (f === 'add') pickImage(key => commit(() => { m.logos.push({file: key, alt: 'Logo'}); }));
      if (f === 'first') commit(() => { m.logos.unshift(m.logos.splice(k, 1)[0]); });
      if (f === 'del') commit(() => { m.logos.splice(k, 1); }); }; }
  else if (a === 'anchor') { const figs = [...new Set(LX.D.slides.filter(x => x.figure).map(x => x.figure.src))];
    tb.innerHTML = `<b>贯穿全稿的示意图</b><button data-f="rep">换成我的图片</button>${figs.map((f, i) => `<button data-f="fig" data-src="${esc(f)}">用论文图 ${i + 1}</button>`).join('')}${m.anchor && m.anchor.kind === 'pair' ? '' : '<button data-f="pair">恢复样张的示意图</button>'}<button data-f="none">不显示</button>
<p class="e-hint">它会出现在扉页、方法页和结论页。最好是论文里的一张关键图或装置示意图。</p>`;
    tb.onclick = e => { const b = e.target.closest('[data-f]'); if (!b) return; const f = b.dataset.f;
      if (f === 'rep') pickImage(key => commit(() => { m.anchor = {kind: 'image', src: key}; }));
      if (f === 'fig') commit(() => { m.anchor = {kind: 'image', src: b.dataset.src}; });
      if (f === 'pair') commit(() => { m.anchor = {kind: 'pair'}; }); if (f === 'none') commit(() => { delete m.anchor; }); }; }
  else if (a === 'figure') { const fg = s.figure;
    tb.innerHTML = `<b>论文原图</b><button data-f="crop">裁切与放大</button><button data-f="rep">换一张图片</button>
<label class="e-tpx">原图里最小的字约 <input type="number" min="4" step="1" value="${fg.text_px || ''}"> 像素高</label>${layoutButtons(s)}
<label class="e-fsrc">图片来源 <input type="text" value="${esc(fg.source || '')}" placeholder="例如：Figure 2 of Author (Year)"></label>
<p class="e-hint${replaced ? ' e-rephint' : ''}">${replaced ? '已换图：请填写图片来源，并核对原图里最小的字高（若太小请点“裁切与放大”）。' : '字高用来检查放映时是否看得清；用 extract.py 取图时会自动填写。'}</p>`;
    const tpxIn = $('.e-tpx input', tb), srcIn = $('.e-fsrc input', tb);
    tpxIn.onchange = e => commit(() => { fg.text_px = +e.target.value || 0; });
    srcIn.onchange = e => commit(() => { fg.source = e.target.value.trim(); });
    tpxIn.onkeydown = srcIn.onkeydown = e => { if (!e.isComposing && e.key === 'Enter') e.target.blur(); };
    tb.onclick = e => { const f = (e.target.closest('[data-f]') || {}).dataset?.f; if (!f) return;
      if (f === 'crop') { hideTB(); figureEditor(); } else if (f === 'rep') pickImage((key, im) => {
        commit(() => { fg.src = key; fg.crop = [0, 0, 1, 1]; delete fg.focus; delete fg.cover; fg.text_px = Math.max(8, Math.round(im.h / 70)); fg.source = ''; });
        toast('已换图：请填写图片来源，并核对原图里最小的字高');
        const pf = $('#stage .slide.cur [data-asset="figure"]'); if (pf) assetTB(pf, true);
      });
      else layoutAct(s, f); }; }
  placeTB(box.getBoundingClientRect());
}
/* arrangement: which side the evidence sits, how wide it is, where the text sits */
const LAYOUTS = ['fig', 'paperfig', 'flow', 'close'];
const layOK = s => LAYOUTS.includes(s.layout) && !LX.STY[ST.style].fixed_layout;
function layoutButtons(s) { if (!layOK(s)) return LAYOUTS.includes(s.layout) ? '<i class="e-div"></i><span class="e-note">这种风格的版式是固定的</span>' : '';
  const w = s.layout === 'fig' || s.layout === 'paperfig';
  return `<i class="e-div"></i><button data-f="swap" title="图和文字左右对调">⇄ 对调</button>${w ? '<button data-f="narrow" title="图窄一栏">图 −</button><button data-f="wide" title="图宽一栏">图 ＋</button>' : ''}` +
    (w ? '<button data-f="vtop" title="文字靠上">文字↑</button><button data-f="vmid" title="文字居中">文字·</button><button data-f="vend" title="文字靠下">文字↓</button>' : '') + (s.lay ? '<button data-f="reset">恢复风格默认</button>' : ''); }
function layoutAct(s, f) { const st = LX.STY[ST.style], L = s.lay || {}, side = L.side || st.fig_side || 'l', k = L.split || 8;
  const set = o => commit(() => { s.lay = {...L, ...o}; });
  if (f === 'swap') set({side: side === 'l' ? 'r' : 'l'}); else if (f === 'wide') { if (k < 9) set({split: k + 1}); else toast('最多占 9 栏，文字栏不能再窄'); }
  else if (f === 'narrow') { if (k > 5) set({split: k - 1}); else toast('最少占 5 栏，图再窄就看不清'); }
  else if (f === 'vtop') set({valign: 'start'}); else if (f === 'vmid') set({valign: 'center'}); else if (f === 'vend') set({valign: 'end'}); else if (f === 'reset') commit(() => { delete s.lay; }); }
function layoutTB(node, s) { const tb = $('#e-tb'); hideTB(); node.classList.add('e-sel'); tb.className = 'lay';
  tb.innerHTML = `<b>版式</b>${layoutButtons(s) || '<span class="e-note">这一页没有可调的版式</span>'}<p class="e-hint">也可以拖动图和文字之间的竖条。宽度按网格吸附，所以页面始终对齐。</p>`;
  tb.onclick = e => { const f = (e.target.closest('[data-f]') || {}).dataset?.f; if (f) layoutAct(s, f); }; placeTB(node.getBoundingClientRect()); }
function gutter(cur, s) { const g = $('#e-gut'); g.style.display = 'none'; if (!layOK(s) || !(s.layout === 'fig' || s.layout === 'paperfig')) return;
  const fig = $('figure', cur), notes = $('.notes', cur); if (!fig || !notes) return; const F = fig.getBoundingClientRect(), N = notes.getBoundingClientRect(), R = cur.getBoundingClientRect(), sc = R.width / 1920;
  const left = F.left < N.left, x = left ? (F.right + N.left) / 2 : (N.right + F.left) / 2; Object.assign(g.style, {display: 'block', left: x - 8 + 'px', top: Math.min(F.top, N.top) + 'px', height: Math.max(F.height, N.height) + 'px'});
  const colX = c => R.left + (120 + c * (1712 / 12) - 16) * sc;
  g.onpointerdown = e => { e.preventDefault(); g.setPointerCapture(e.pointerId); g.classList.add('drag'); let k = (s.lay && s.lay.split) || 8;
    g.onpointermove = ev => { const c = Math.round(((ev.clientX - R.left) / sc - 120 + 16) / (1712 / 12)); k = Math.max(5, Math.min(9, left ? c : 12 - c)); g.style.left = colX(left ? k : 12 - k) - 8 + 'px'; g.dataset.k = `图占 ${k} 栏`; };
    g.onpointerup = () => { g.onpointermove = null; g.classList.remove('drag'); if (k !== ((s.lay && s.lay.split) || 8)) commit(() => { s.lay = {...(s.lay || {}), split: k}; }); }; }; }
function bindStage(cur, s) {
  $$('[data-path]', cur).forEach(elm => elm.onclick = e => { e.stopPropagation(); if (ED.editing !== elm) editText(elm, e); });
  $$('[data-lpath]', cur).forEach(n => n.onclick = e => { e.stopPropagation();
    if (e.target.closest('svg.chart [data-fact]')) return toast('图表里的数字来自 facts.json，不能在这里改');
    editLabel(n); });
  $$('[data-asset]', cur).forEach(n => n.onclick = e => { e.stopPropagation(); assetTB(n); });
  const ch = $('figure svg.chart', cur) || $('.anchor', cur); if (ch) ch.onclick = e => {
    if (e.target.closest('[data-lpath],[data-asset]')) return;
    e.stopPropagation();
    if (ch.matches('svg.chart') && e.target.closest('[data-fact]')) return toast('图表里的数字来自 facts.json，不能在这里改');
    if (layOK(s)) layoutTB(ch, s);
  };
  cur.onclick = e => { if (!e.target.closest('[data-path],[data-lpath],[data-asset]')) hideTB(); };
  requestAnimationFrame(() => gutter(cur, s));
}
/* inspector panels */
function identityPanel() { const m = LX.D.meta, f = (k, n, ph) => `<label>${n}<input data-m="${k}" value="${esc(txt(m[k]))}" placeholder="${ph}"></label>`;
  const logos = (m.logos || []).map((l, k) => { const im = LX.IMG[l.file]; return `<div class="e-logo"><span class="thumb">${im ? `<img src="${im.uri}" alt="">` : ''}</span><span>${esc(l.alt || 'Logo ' + (k + 1))}</span><button data-l="rep" data-k="${k}">换</button><button data-l="del" data-k="${k}">删</button></div>`; }).join('');
  return `<details><summary>署名与标识</summary>${f('short', '页脚短标题', '论文的短标题')}${f('author', '讲者', '姓名')}${f('email', '邮箱', 'name@institute.edu')}${f('cite', '完整出处', 'Author (Year), Journal …')}${f('link', '论文链接（结论页二维码）', 'https://doi.org/…')}
<p class="e-hint">讲者和邮箱显示在每一页的页脚。二维码在重新构建时生成。</p><div class="e-logos">${logos || '<p class="e-hint">还没有 logo。</p>'}</div><button data-l="add">添加 logo</button>
<p class="e-hint">也可以直接点页面上的 logo 或示意图来替换。</p></details>`; }
function layoutPanel(s) { if (!LAYOUTS.includes(s.layout)) return '';
  return `<details${s.lay ? ' open' : ''}><summary>版式</summary><div class="e-row e-layrow">${layoutButtons(s) || ''}</div><p class="e-hint">只改这一页。宽度按 12 栏网格吸附；换风格时这些设置保留。</p></details>`; }
function sizePanel(cur) {
  const paths = [...new Set($$('[data-path]', cur).map(e => e.dataset.path))].filter(p => getSize(p) !== 0);
  const rows = paths.map(p => `<div class="e-szrow" data-p="${esc(p)}"><span>${esc(describe(p))}</span><b>${fmtSize(getSize(p))}</b><button data-sr="${esc(p)}">原大小</button></div>`).join('');
  return `<details${rows ? ' open' : ''}><summary>文字大小</summary>${rows || '<p class="e-hint">这一页的文字都是风格默认大小。</p>'}<p class="e-hint">点击页面上的文字，在工具条里用 A− / A＋ 调整大小（−4 到 ＋3）；若超出页面会提示缩小。</p></details>`;
}
function bindPanels(insp, s, cur) {
  $$('[data-m]', insp).forEach(i => i.onchange = () => commit(() => { const v = i.value.trim(); if (v) setText('@meta.' + i.dataset.m, v); else delete LX.D.meta[i.dataset.m]; }));
  $$('[data-l]', insp).forEach(b => b.onclick = () => { const m = LX.D.meta, k = +b.dataset.k; m.logos ||= [];
    if (b.dataset.l === 'add') pickImage(key => commit(() => m.logos.push({file: key, alt: 'Logo'})));
    if (b.dataset.l === 'rep') pickImage(key => commit(() => { m.logos[k].file = key; delete m.logos[k].dark; }));
    if (b.dataset.l === 'del') commit(() => m.logos.splice(k, 1)); });
  const lr = $('.e-layrow', insp); if (lr) lr.onclick = e => { const f = (e.target.closest('[data-f]') || {}).dataset?.f; if (f) layoutAct(s, f); };
  $$('.e-szrow', insp).forEach(r => { const p = r.dataset.p, hl = on => $$(`[data-path="${p}"]`, cur).forEach(e => e.classList.toggle('e-hl', on));
    r.onmouseenter = () => hl(true); r.onmouseleave = () => hl(false);
    const btn = $('[data-sr]', r); if (btn) btn.onclick = () => commit(() => setSize(p, 0)); });
}
addEventListener('keydown', e => { if (ST.mode !== 'edit') return;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') { e.preventDefault(); saveProject(); return; }
  if (ED.editing || e.target.closest('input,textarea,select')) return;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); $(`[data-a="${e.shiftKey ? 'redo' : 'undo'}"]`).click(); }
  else if (e.key === 'Escape') hideTB(); else if (e.key === 'ArrowDown' || e.key === 'PageDown') { if (ST.i < LX.D.slides.length - 1) { ST.i++; ED.prev = 99; redraw(); } }
  else if (e.key === 'ArrowUp' || e.key === 'PageUp') { if (ST.i > 0) { ST.i--; ED.prev = 99; redraw(); } } });

/* boot */
(() => { const m = hp[0] && !hp[0].includes('=') ? hp[0] : (DATA.open || 'present');
  if (['flat', 'expand', 'handout'].includes(m)) staticMode(m); else if (m === 'gallery') gallery(); else if (m === 'edit') edit(); else present(0, 0); })();

