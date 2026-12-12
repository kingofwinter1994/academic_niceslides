"""Build a standalone browser test from the resume example. Open out/gallery-check.html.

Run after python3 engine/build.py examples/resume --open gallery.
No server or automation driver is needed. The test only changes the in-memory demo.
"""
from pathlib import Path
import html

out = Path(__file__).resolve().parents[1] / "examples/resume/out"
deck = (out / "deck.html").read_text(encoding="utf-8")
checks = r"""
<script>
(async () => {
  const report = parent.report;
  const settle = async () => {
    document.body.getBoundingClientRect();
    await document.fonts.ready;
    await Promise.all([...document.images].map(im => im.decode()));
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  };
  const require = (ok, msg) => { if (!ok) throw new Error(msg); };
  try {
    require(ORDER.length === 17, '请先构建全部 17 套风格');
    const original = ST.style;
    for (const style of ORDER) {
      ST.style = style;
      staticMode('flat');
      await settle();
      const errors = LINT(stage);
      const cover = $('.L-title', stage).getBoundingClientRect();
      const art = $('.L-title .art', stage).getBoundingClientRect();
      if (art.top < cover.top - 1 || art.bottom > cover.bottom + 1) errors.push({slide:1,msg:'配图超出封面'});
      report(LX.STY[style].cn, errors.map(e => '第 ' + e.slide + ' 页 ' + e.msg));
    }
    const anchor = LX.D.meta.anchor;
    delete LX.D.meta.anchor;
    const issues = [];
    for (const style of ORDER) {
      ST.style = style;
      staticMode('flat');
      await settle();
      const title = $('.L-title', stage);
      if (!title.matches('.type-only') || $('.art', title)) issues.push(style + ' 仍有空配图框');
      for (const e of LINT(stage)) if (e.slide === 1) issues.push(style + ' ' + e.msg);
    }
    report('无图封面', issues);
    LX.D.meta.anchor = anchor;
    ST.style = original;
    gallery();
    await settle();
    for (const width of [1360, 390]) {
      frameElement.width = width;
      await settle();
      require(document.documentElement.scrollWidth <= width, '画廊超出屏幕');
      require($$('.frame').length === ORDER.length, '预览数不一致');
      for (const f of $$('.frame')) {
        const a = f.getBoundingClientRect(), b = $('.slide', f).getBoundingClientRect();
        require(a.width > 0 && Math.abs(a.width-b.width)<1 && Math.abs(a.height-b.height)<1, '缩放错误');
      }
      report(width + ' px 画廊');
    }
    const picker = $('.g-pick select');
    picker.value = '0'; picker.onchange();
    require($('[data-dir="-1"]').disabled, '首页仍可后退');
    $('[data-dir="1"]').click();
    require(ST.gpage === 1, '页码没有前进');
    const themes = $('.g-index select');
    themes.value = original; themes.onchange();
    require($$('.frame').length === LX.D.slides.length, '整套预览不完整');
    $('.frame[data-i="1"]').click();
    require(ST.mode === 'present' && ST.at === 0, '放映起点不正确');
    const item = $('.slide.cur [data-step="1"]', stage);
    require(item.classList.contains('off'), '提前显示');
    next();
    require(!item.classList.contains('off'), '未按点击顺序显示');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    require((parseFloat(getComputedStyle(item).transitionDuration) === 0) === reduced, '动效设置错误');
    prev();
    require(item.classList.contains('off'), '回退失败');
    report('翻页与分步放映');
    edit();
    await settle();
    const slideBox = $('.slide.cur',stage).getBoundingClientRect();
    require(slideBox.left >= 0 && slideBox.right <= innerWidth && slideBox.width > 300, '编辑预览超出屏幕或过小');
    $('[data-panel="insp"]').click();
    require($('.e-insp').offsetWidth && !$('.e-list').offsetWidth, '面板切换失败');
    report('窄屏编辑器');
    parent.done();
  } catch (e) {
    report('检查中断', [e.message]);
    parent.done();
  }
})();
</script>
"""
page = """<!doctype html><html lang="zh"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>幻灯片排版检查</title>
<style>
body{font:16px/1.6 system-ui;color:#222;background:#f6f5f1;max-width:760px;margin:4vh auto;padding:0 20px}
h1{font-size:26px}p{border-top:1px solid #ccc;padding:6px 0;margin:0}
b{display:inline-block;width:70px;color:#236142}.bad b{color:#982908}
iframe{position:fixed;left:-4000px;top:0;border:0}
</style>
<h1>幻灯片排版检查</h1><h2>正在检查…</h2><main></main>
<script>
let failures = 0, total = 0;
function report(label, errors = []) {
  total++;
  const row = document.createElement('p'), state = document.createElement('b');
  if (errors.length) { failures++; row.className = 'bad'; }
  state.textContent = errors.length ? 'FAIL' : 'PASS';
  row.append(state, label);
  for (const error of errors) row.append(document.createElement('br'),error);
  document.querySelector('main').append(row);
}
function done() {
  document.querySelector('h2').textContent = (total-failures) + ' / ' + total + ' 项通过';
}
</script>
"""
assert deck.endswith("</body></html>")
embedded = deck.removesuffix("</body></html>") + checks + "</body></html>"
target = out / "gallery-check.html"
target.write_text(page + '<iframe title="测试样稿" width="1920" height="1080" srcdoc="' +
                  html.escape(embedded, quote=True) + '"></iframe></html>', encoding="utf-8")
print(target)
