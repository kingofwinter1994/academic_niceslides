#!/usr/bin/env python3
"""Browser checks for the built in-page editor. Run after engine/build.py."""
import asyncio
import json
import re
import sys
import tempfile
from pathlib import Path

from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'engine'))
from chrome import launch  # noqa: E402

URL = (ROOT / 'examples/resume/out/deck.html').as_uri() + '#edit'
CASES = []


def case(name):
    def add(fn):
        CASES.append((name, fn))
        return fn
    return add


async def js(page, expr, arg=None):
    return await page.evaluate(expr, arg)


async def reset(page):
    await page.goto('about:blank')  # same-URL goto keeps the old page; force a fresh load
    await page.goto(URL)
    await page.wait_for_selector('.e-insp .e-style')
    await js(page, "() => { ED.dirty = false; clearTimeout(ED.timer); }")


async def data(page):
    return await js(page, '() => JSON.stringify(LX.D)')


async def slide(page, i):
    await js(page, '(i) => { ST.i = i; ED.prev = 99; redraw(); }', i)


async def edit_path(page, path):
    found = await js(page, '''(p) => { const e = document.querySelector('#stage .slide.cur [data-path="' + p + '"]');
      if (!e) return false; e.click(); return ED.editing === e; }''', path)
    assert found, f'cannot edit {path}'


async def finish(page):
    await js(page, '''() => { if (!ED.editing) throw Error('no active edit');
      ED.editing.dispatchEvent(new KeyboardEvent('keydown', {key:'Enter', bubbles:true})); }''')


async def seed(page, i, path, value):
    await js(page, '''({i,p,v}) => { ST.i=i; setP(LX.D.slides[i],p,v); redraw(); }''', {'i': i, 'p': path, 'v': value})


async def replace_word(page, old, new):
    await js(page, '''({old,nu}) => { const e=ED.editing; const w=document.createTreeWalker(e,NodeFilter.SHOW_TEXT);
      let n; while (n=w.nextNode()) { const at=n.textContent.indexOf(old); if(at>=0) {
        n.replaceData(at, old.length, nu); return; } } throw Error('word absent: '+old); }''', {'old': old, 'nu': new})


async def replace_title_word(page):
    source = await js(page, '() => getText("title")')
    visible = await js(page, '() => ED.editing.textContent')
    word = next((w for w in re.findall(r'[A-Za-z]{4,}', source) if w in visible), None)
    assert word, f'no editable word in title: {source!r}'
    await replace_word(page, word, 'Changed')


@case('01 round-trip all styles and paths')
async def round_trip(page):
    original = await data(page)
    order, count = await js(page, '() => [ORDER, LX.D.slides.length]')
    assert len(order) == 17
    for style in order:
        await page.locator('.e-style').select_option(style)
        styled = await data(page)
        for i in range(count):
            await slide(page, i)
            paths = await js(page, "() => [...new Set([...document.querySelectorAll('#stage .slide.cur [data-path]')].map(x=>x.dataset.path))]")
            for path in paths:
                before = await data(page)
                await edit_path(page, path)
                await finish(page)
                assert await data(page) == before, f'{style} slide {i+1} {path}: no-change edit changed JSON'
        assert await data(page) == styled, f'{style}: slide traversal changed JSON'
    assert original != '', 'empty deck'
    # Values absent from the sample still exercise the markup serializer.
    fact = await js(page, '() => Object.keys(LX.F)[0]')
    samples = [f'{{{fact}}}', '[s|strong]', '[a|one]', '[b|two]', '[e|three]',
               '[m|four]', '[c|citation]', 'first\nsecond', 'brackets [ ] and pipe |',
               'a\u00a0b', '\u2212 and {0}'.format(fact)]
    for value in samples:
        await seed(page, 0, 'title', value)
        before = await data(page)
        await edit_path(page, 'title')
        await finish(page)
        assert await data(page) == before, f'synthetic round trip: {value!r}'


@case('02 rich text word edit keeps markup')
async def rich_text(page):
    sample = 'Before {sample_fact} [s|bold] [a|amber] [b|blue] [e|emphasis] [m|muted] [c|citation]\nAfter'
    fact = await js(page, '() => Object.keys(LX.F)[0]')
    sample = sample.replace('sample_fact', fact)
    await seed(page, 0, 'title', sample)
    await edit_path(page, 'title')
    await replace_word(page, 'Before', 'Changed')
    await finish(page)
    actual = await js(page, '() => LX.D.slides[0].title')
    assert actual == sample.replace('Before', 'Changed'), repr(actual)
    await edit_path(page, 'title')
    await replace_word(page, 'amber', 'gold')
    await finish(page)
    actual = await js(page, '() => LX.D.slides[0].title')
    assert actual == sample.replace('Before', 'Changed').replace('[a|amber]', '[a|gold]'), repr(actual)


@case('03 toolbar bold, colours, clear, shortcut')
async def toolbar(page):
    for kind in ['s', 'a', 'b', 'e', 'm']:
        await seed(page, 0, 'title', 'first word last')
        await edit_path(page, 'title')
        await js(page, '''() => { const n=ED.editing.firstChild, r=document.createRange(); r.setStart(n,6); r.setEnd(n,10);
          const s=getSelection(); s.removeAllRanges(); s.addRange(r); }''')
        await page.locator(f'#e-tb [data-f="{kind}"]').click()
        await finish(page)
        assert await js(page, '() => LX.D.slides[0].title') == f'first [{kind}|word] last'
    await edit_path(page, 'title')
    await js(page, '''() => { const e=ED.editing.querySelector('.k'), r=document.createRange(); r.selectNodeContents(e);
      const s=getSelection(); s.removeAllRanges(); s.addRange(r); }''')
    await page.locator('#e-tb [data-f="clear"]').click()
    await finish(page)
    assert await js(page, '() => LX.D.slides[0].title') == 'first word last'
    await edit_path(page, 'title')
    await js(page, '''() => { const n=ED.editing.firstChild,r=document.createRange();r.setStart(n,6);r.setEnd(n,10);
      const s=getSelection();s.removeAllRanges();s.addRange(r); }''')
    await page.keyboard.press('ControlOrMeta+b')
    await finish(page)
    assert await js(page, '() => LX.D.slides[0].title') == 'first [s|word] last'


@case('04 insert registered fact at caret')
async def insert_fact(page):
    fact = await js(page, '() => Object.keys(LX.F)[0]')
    await seed(page, 0, 'title', 'A B')
    await edit_path(page, 'title')
    await js(page, '''() => { const n=ED.editing.firstChild,r=document.createRange();r.setStart(n,2);r.collapse(true);
      const s=getSelection();s.removeAllRanges();s.addRange(r);ED.range=r.cloneRange(); }''')
    await page.locator('#e-tb [data-f="num"]').click()
    await page.locator(f'#e-tb .e-fpl [data-k="{fact}"]').dispatch_event('mousedown')
    await finish(page)
    assert await js(page, '() => LX.D.slides[0].title') == f'A {{{fact}}}B'


@case('05 undo and redo exact JSON')
async def undo_redo(page):
    before = await data(page)
    await edit_path(page, 'title')
    await replace_title_word(page)
    await finish(page)
    after = await data(page)
    assert after != before
    await page.locator('.e-top [data-a="undo"]').click()
    assert await data(page) == before
    await page.locator('.e-top [data-a="redo"]').click()
    assert await data(page) == after


@case('06 list add duplicate move delete')
async def list_ops(page):
    for i, key in [(1, 'steps'), (2, 'notes'), (6, 'points')]:
        await slide(page, i)
        old = await js(page, f'() => JSON.stringify(LX.D.slides[{i}].{key})')
        await edit_path(page, f'{key}.0')
        await page.locator('#e-tb [data-f="add"]').click()
        assert await js(page, f'() => LX.D.slides[{i}].{key}.length') == len(json.loads(old)) + 1
        await edit_path(page, f'{key}.0')
        await page.locator('#e-tb [data-f="dup"]').click()
        after_dup = await js(page, f'() => JSON.stringify(LX.D.slides[{i}].{key})')
        await edit_path(page, f'{key}.1')
        await page.locator('#e-tb [data-f="down"]').click()
        moved = json.loads(await js(page, f'() => JSON.stringify(LX.D.slides[{i}].{key})'))
        assert moved[2] == json.loads(after_dup)[1], f'{key}: down did not move item'
        await edit_path(page, f'{key}.1')
        await page.locator('#e-tb [data-f="up"]').click()
        moved = json.loads(await js(page, f'() => JSON.stringify(LX.D.slides[{i}].{key})'))
        assert moved[0] == json.loads(after_dup)[2], f'{key}: up did not move item'
        await edit_path(page, f'{key}.1')
        await page.locator('#e-tb [data-f="del"]').click()
        assert await js(page, f'() => LX.D.slides[{i}].{key}.length') == len(json.loads(old)) + 1


@case('07 chart and table labels')
async def labels(page):
    for i in range(await js(page, '() => LX.D.slides.length')):
        await slide(page, i)
        paths = await js(page, "() => [...new Set([...document.querySelectorAll('#stage .slide.cur [data-lpath]')].map(x=>x.dataset.lpath))]")
        if not paths: continue
        for path in paths[:2]:
            before = await js(page, '(p) => getP(LX.D.slides[ST.i],p)', path)
            await js(page, '''(p) => document.querySelector('#stage .slide.cur [data-lpath="'+p+'"]')
              .dispatchEvent(new MouseEvent('click', {bubbles:true}))''', path)
            value = 'New\nsecond' if isinstance(before, list) else 'New label'
            await page.locator('#e-tb .e-lin').fill(value)
            await page.locator('#e-tb [data-f="ok"]').click()
            actual = await js(page, '(p) => getP(LX.D.slides[ST.i],p)', path)
            assert actual == (['New', 'second'] if isinstance(before, list) else 'New label'), (path, actual)
    await slide(page, 2)
    array_path = 'chart.bars.0.label'
    await js(page, '''(p) => document.querySelector('#stage .slide.cur [data-lpath="'+p+'"]')
      .dispatchEvent(new MouseEvent('click', {bubbles:true}))''', array_path)
    await page.locator('#e-tb .e-lin').fill('first\nsecond')
    await page.locator('#e-tb [data-f="ok"]').click()
    assert await js(page, '(p) => getP(LX.D.slides[ST.i],p)', array_path) == ['first', 'second']


@case('08 inspector preserves number and array types')
async def inspector(page):
    await slide(page, 2)
    num = 'chart.ymax'
    arr = await js(page, '''() => { const s=LX.D.slides[ST.i]; return [...document.querySelectorAll('.e-form [data-f]')]
      .map(e=>e.dataset.f).find(p=>Array.isArray(getP(s,p)) && getP(s,p).every(x=>typeof x==='number')); }''')
    assert num and arr, (num, arr)
    async def open_field(path):
        await js(page, '''(p) => { const f=document.querySelector('.e-form [data-f="'+p+'"]');
          if (!f) throw Error('field absent: '+p);
          for (let d=f.closest('details'); d; d=d.parentElement.closest('details')) d.open=true; }''', path)
    await open_field(num)
    await page.locator(f'.e-form [data-f="{num}"]').fill('123')
    await page.locator(f'.e-form [data-f="{num}"]').dispatch_event('change')
    assert await js(page, '(p) => getP(LX.D.slides[ST.i],p)', num) == 123
    await open_field(arr)
    await page.locator(f'.e-form [data-f="{arr}"]').fill('1, 2')
    await page.locator(f'.e-form [data-f="{arr}"]').dispatch_event('change')
    assert await js(page, '(p) => getP(LX.D.slides[ST.i],p)', arr) == [1, 2]
    label = 'chart.bars.0.label'
    await open_field(label)
    await page.locator(f'.e-form [data-f="{label}"]').fill('2024, 2025')
    await page.locator(f'.e-form [data-f="{label}"]').dispatch_event('change')
    assert await js(page, '(p) => getP(LX.D.slides[ST.i],p)', label) == ['2024', '2025']


@case('09 step order plus and minus')
async def step_order(page):
    await slide(page, 2)
    row = page.locator('.e-step').first
    p = await row.get_attribute('data-p')
    old = await js(page, '(p) => getAt(p)', p)
    await row.locator('[data-d="1"]').click()
    assert await js(page, '(p) => getAt(p)', p) == old + 1
    await page.locator(f'.e-step[data-p="{p}"] [data-d="-1"]').click()
    assert await js(page, '(p) => getAt(p)', p) == old


@case('10 saved HTML reopens with exact deck')
async def html_round_trip(page, context):
    await edit_path(page, 'title')
    await replace_title_word(page)
    await finish(page)
    wanted, html = await js(page, '() => [JSON.stringify(LX.D), fileHTML()]')
    with tempfile.TemporaryDirectory() as d:
        path = Path(d) / 'roundtrip.html'
        path.write_text(html, encoding='utf-8')
        other = await context.new_page()
        try:
            await other.goto(path.as_uri() + '#edit')
            await other.wait_for_selector('.e-insp .e-style')
            assert await data(other) == wanted
        finally:
            await other.close()


@case('11 IME Enter leaves edit active')
async def ime(page):
    await edit_path(page, 'title')
    await js(page, '''() => ED.editing.dispatchEvent(new KeyboardEvent('keydown',
      {key:'Enter', keyCode:229, isComposing:true, bubbles:true, cancelable:true}))''')
    assert await js(page, '() => !!ED.editing')
    await finish(page)


@case('12 multiline plain-text paste into bullet')
async def paste(page):
    for pasted, expected in [('first\nsecond', 'startfirst\nsecond'),
                             ('first \t second\n\n third', 'startfirst second\n\n third')]:
        await slide(page, 2)
        await seed(page, 2, 'notes.0', 'start')
        await edit_path(page, 'notes.0')
        await js(page, '''(text) => { const e=new Event('paste',{bubbles:true,cancelable:true});
          Object.defineProperty(e,'clipboardData',{value:{getData:()=> text}}); ED.editing.dispatchEvent(e); }''', pasted)
        await finish(page)
        assert await js(page, '() => getText("notes.0")') == expected


@case('15 typed spaces are ordinary; source nonbreaking spaces survive')
async def typed_spaces(page):
    for source in ['first', 'a\u00a0b']:
        await seed(page, 0, 'title', source)
        await edit_path(page, 'title')
        await js(page, '''() => { const r=document.createRange(); r.selectNodeContents(ED.editing);
          r.collapse(false); const s=getSelection(); s.removeAllRanges(); s.addRange(r); }''')
        await page.keyboard.type(' ')
        await finish(page)
        assert await js(page, '() => LX.D.slides[0].title') == source + ' '


@case('14 partial formatting keeps adjacent colour')
async def partial_format(page):
    for source, start, end, expected in [
        ('[a|two words]', 0, 3, '[s|two] [a|words]'),
        ('[a|one two three]', 4, 7, '[a|one] [s|two] [a|three]'),
    ]:
        await seed(page, 0, 'title', source)
        await edit_path(page, 'title')
        await js(page, '''({start,end}) => { const n=ED.editing.querySelector('.k').firstChild,r=document.createRange();
          r.setStart(n,start);r.setEnd(n,end);const s=getSelection();s.removeAllRanges();s.addRange(r); }''',
                 {'start': start, 'end': end})
        await page.locator('#e-tb [data-f="s"]').click()
        await finish(page)
        assert await js(page, '() => LX.D.slides[0].title') == expected


@case('16 formatting keeps selection and accent is visible in style panel')
async def formatting_followup(page):
    await seed(page, 0, 'title', 'first word last')
    await edit_path(page, 'title')
    await js(page, '''() => { const n=ED.editing.firstChild,r=document.createRange();r.setStart(n,6);r.setEnd(n,10);
      const s=getSelection();s.removeAllRanges();s.addRange(r); }''')
    await page.locator('#e-tb [data-f="s"]').click()
    assert await js(page, '() => getSelection().toString()') == 'word'
    await page.locator('#e-tb [data-f="e"]').click()
    assert await js(page, '() => getSelection().toString()') == 'word'
    assert await js(page, '() => getComputedStyle(document.querySelector("#e-tb [data-f=e]")).backgroundColor') != 'rgba(0, 0, 0, 0)'
    assert await page.locator('#e-tb .e-pick').count() == 0
    assert await page.locator('.e-insp label.e-col:has-text("强调色") input[data-t="--e"]').count() == 1
    await finish(page)
    assert await js(page, '() => LX.D.slides[0].title') == 'first [e|word] last'


@case('17 list actions keep focus and Enter finishes at item end')
async def list_focus(page):
    for i, key in [(1, 'steps'), (2, 'notes'), (6, 'points')]:
        await slide(page, i)
        await edit_path(page, f'{key}.0')
        await page.locator('#e-tb [data-f="add"]').click()
        assert await js(page, '() => ED.editing?.dataset.path') == f'{key}.1'
        assert await js(page, '() => getSelection().toString()') == 'New paragraph: write a complete sentence here.'
        await page.locator('#e-tb [data-f="up"]').click()
        assert await js(page, '() => ED.editing?.dataset.path') == f'{key}.0'
        await page.locator('#e-tb [data-f="down"]').click()
        assert await js(page, '() => ED.editing?.dataset.path') == f'{key}.1'
        await page.locator('#e-tb [data-f="dup"]').click()
        assert await js(page, '() => ED.editing?.dataset.path') == f'{key}.2'
        assert await js(page, '() => getSelection().toString()') == 'New paragraph: write a complete sentence here.'
        await js(page, '''() => { const r=document.createRange(),s=getSelection();r.selectNodeContents(ED.editing);
          r.collapse(false);s.removeAllRanges();s.addRange(r); }''')
        await finish(page)
        assert await js(page, '() => ED.editing === null')
    await seed(page, 1, 'title', '中文标题')
    await edit_path(page, 'steps.0')
    await page.locator('#e-tb [data-f="add"]').click()
    assert await js(page, '() => getText("steps.1")') == '在这里写一句完整的话。'
    assert await js(page, '() => getSelection().toString()') == '在这里写一句完整的话。'


@case('18 click order caps at four and previews the changed step')
async def step_cap(page):
    await slide(page, 2)
    p = await page.locator('.e-step').first.get_attribute('data-p')
    old = await js(page, '(p) => getAt(p)', p)
    await page.locator(f'.e-step[data-p="{p}"] [data-d="1"]').click()
    assert await js(page, '() => ED.prev') == old + 1
    await js(page, '(p) => { setAt(p, 4); redraw(); }', p)
    await page.locator(f'.e-step[data-p="{p}"] [data-d="1"]').click()
    assert await js(page, '(p) => getAt(p)', p) == 4
    assert await page.locator('.lx-toast').last.inner_text() == '一页最多 4 次点击'


@case('19 chart label lines and locked chart facts')
async def chart_lines_and_facts(page):
    await slide(page, 2)
    path = 'chart.bars.0.label'
    await js(page, '''(p) => document.querySelector('#stage .slide.cur [data-lpath="'+p+'"]').dispatchEvent(new MouseEvent('click', {bubbles:true}))''', path)
    assert await page.locator('#e-tb textarea.e-lin').count() == 1
    await page.locator('#e-tb textarea.e-lin').fill('first / slash\nsecond')
    await page.locator('#e-tb [data-f="ok"]').click()
    assert await js(page, '(p) => getP(LX.D.slides[ST.i],p)', path) == ['first / slash', 'second']
    string_path = 'chart.sig.text'
    await js(page, '''(p) => document.querySelector('#stage .slide.cur [data-lpath="'+p+'"]').dispatchEvent(new MouseEvent('click', {bubbles:true}))''', string_path)
    await page.locator('#e-tb textarea.e-lin').fill('first\nsecond')
    await page.locator('#e-tb [data-f="ok"]').click()
    assert await js(page, '(p) => getP(LX.D.slides[ST.i],p)', string_path) == 'first\nsecond'
    fact = page.locator('#stage .slide.cur svg.chart [data-fact]').first
    assert await fact.count() == 1
    await fact.click()
    assert await page.locator('.lx-toast').last.inner_text() == '图表里的数字来自 facts.json，不能在这里改'
    assert await page.locator('#e-tb').evaluate('(e) => e.style.display') == 'none'


@case('20 text toolbar stays on one row at desktop width')
async def text_toolbar_row(page):
    await slide(page, 1)
    await edit_path(page, 'steps.0')
    rows = await js(page, '''() => [...document.querySelectorAll('#e-tb > :not(.e-ovf):not(.e-tbx)')]
      .filter(e=>e.getBoundingClientRect().width).map(e=>{ const r=e.getBoundingClientRect();return r.top+r.height/2; })''')
    assert max(rows) - min(rows) <= 2, rows


@case('13 no page or console errors')
async def no_errors(page, errors):
    await page.wait_for_timeout(400)
    assert not errors, '\n'.join(errors[:5])


async def main():
    if not (ROOT / 'examples/resume/out/deck.html').exists():
        print('Build first: python3 engine/build.py examples/resume', file=sys.stderr)
        return 1
    failed = 0
    async with async_playwright() as p:
        try:
            browser = await launch(p)
        except Exception as e:
            print(f'BLOCKED Chrome launch: {type(e).__name__}: {str(e).splitlines()[0]}', flush=True)
            return 1
        context = await browser.new_context(viewport={'width': 1600, 'height': 1000}, accept_downloads=True)
        page = await context.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))
        page.on('console', lambda m: errors.append('console: ' + m.text) if m.type == 'error' else None)
        for name, fn in CASES:
            try:
                await reset(page)
                if fn is html_round_trip:
                    await fn(page, context)
                elif fn is no_errors:
                    await fn(page, errors)
                else:
                    await fn(page)
                print(f'PASS {name}', flush=True)
            except Exception as e:
                failed += 1
                print(f'FAIL {name}: {type(e).__name__}: {e}', flush=True)
        await browser.close()
    print(f'{len(CASES)-failed} passed, {failed} failed', flush=True)
    return int(failed > 0)


if __name__ == '__main__':
    raise SystemExit(asyncio.run(main()))
