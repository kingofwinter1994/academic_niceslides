"""Playwright tests for Round 2 track 'flow': P0-4, P0-5, P2-2, P2-3, P1-5."""
import asyncio
import math
import pathlib
import sys

from playwright.async_api import async_playwright

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))
import chrome  # noqa: E402

RESUME = ROOT / "examples" / "resume"
DECK_HTML = RESUME / "out" / "deck.html"
SAMPLE_PNG = RESUME / "assets" / "paper_fig2.png"


async def drag_handle(page, selector, dx, dy):
    """Drag a corner handle by (dx, dy) pixels using pointer events."""
    loc = page.locator(selector)
    box = await loc.bounding_box()
    assert box is not None, f"Missing bounding box for {selector}"
    cx = box["x"] + box["width"] / 2
    cy = box["y"] + box["height"] / 2
    await page.mouse.move(cx, cy)
    await page.mouse.down()
    await page.mouse.move(cx + dx, cy + dy, steps=6)
    await page.mouse.up()


async def rect_geom(page, selector):
    return await page.evaluate(
        """(sel) => {
          const el = document.querySelector(sel);
          const l = parseFloat(el.style.left), t = parseFloat(el.style.top),
                w = parseFloat(el.style.width), h = parseFloat(el.style.height);
          return {l, t, w, h, r: l + w, b: t + h};
        }""",
        selector,
    )


async def run():
    assert DECK_HTML.exists(), f"Build {RESUME} first: {DECK_HTML} not found"
    assert SAMPLE_PNG.exists(), f"Sample figure missing: {SAMPLE_PNG}"
    page_errors = []

    async with async_playwright() as pw:
        browser = await chrome.launch(pw)
        page = await browser.new_page(viewport={"width": 1600, "height": 960})
        page.on("pageerror", lambda err: page_errors.append(str(err)))

        await page.goto(f"file://{DECK_HTML}#edit")
        await page.wait_for_selector("#stage .slide.cur")
        await page.evaluate("() => document.fonts.ready")

        # --- P2-2: undo/redo buttons disabled when stacks are empty ---
        undo_btn = page.locator(".e-top button[data-a='undo']")
        redo_btn = page.locator(".e-top button[data-a='redo']")
        assert await undo_btn.is_disabled(), "Undo should be disabled initially"
        assert await redo_btn.is_disabled(), "Redo should be disabled initially"

        # --- P0-4: present from editor starts at step 0, Esc returns, one-time hint ---
        await page.locator(".e-list .e-item[data-k='2']").click()  # rates slide (has 2 steps)
        await page.locator(".e-top button[data-a='present']").click()
        pstate = await page.evaluate("() => ({mode: ST.mode, i: ST.i, at: ST.at, domAt: document.querySelector('#stage .slide.cur')?.dataset.at})")
        assert pstate == {"mode": "present", "i": 2, "at": 0, "domAt": "0"}, f"Expected step 0 on slide 2, got {pstate}"
        toasts = await page.locator(".lx-toast").all_inner_texts()
        assert any("按 Esc 返回编辑" in t for t in toasts), f"Expected Esc hint toast, got {toasts}"

        # Esc returns to editor
        await page.keyboard.press("Escape")
        estate = await page.evaluate("() => ({mode: ST.mode, cls: document.body.className, i: ST.i})")
        assert estate == {"mode": "edit", "cls": "edit", "i": 2}, f"Esc did not return to editor: {estate}"

        # Remove existing toasts and present a second time -> hint should NOT appear again
        await page.evaluate("() => document.querySelectorAll('.lx-toast').forEach(e => e.remove())")
        await page.locator(".e-top button[data-a='present']").click()
        pstate2 = await page.evaluate("() => ({mode: ST.mode, i: ST.i, at: ST.at})")
        assert pstate2 == {"mode": "present", "i": 2, "at": 0}, f"Second present failed: {pstate2}"
        toasts2 = await page.locator(".lx-toast").all_inner_texts()
        assert not any("按 Esc 返回编辑" in t for t in toasts2), f"Esc hint should only show once, got {toasts2}"
        await page.keyboard.press("Escape")
        assert await page.evaluate("ST.mode") == "edit"

        # --- P0-5: undo/redo syncs ST.style; gallery -> edit commits LX.D.meta.style (undoable) ---
        await page.locator(".e-insp select.e-style").select_option("chalk")
        st_chalk = await page.evaluate("() => ({st: ST.style, meta: LX.D.meta.style, dom: document.querySelector('#stage .deck')?.dataset.style})")
        assert st_chalk == {"st": "chalk", "meta": "chalk", "dom": "chalk"}, f"Style switch failed: {st_chalk}"
        assert not await undo_btn.is_disabled(), "Undo should be enabled after style change"
        assert await redo_btn.is_disabled(), "Redo should be disabled after commit"

        await undo_btn.click()
        st_undo = await page.evaluate("() => ({st: ST.style, meta: LX.D.meta.style, dom: document.querySelector('#stage .deck')?.dataset.style, sel: document.querySelector('.e-insp select.e-style')?.value})")
        assert st_undo == {"st": "plate", "meta": "plate", "dom": "plate", "sel": "plate"}, f"Undo did not sync style: {st_undo}"
        assert await undo_btn.is_disabled(), "Undo should be disabled after undoing only edit"
        assert not await redo_btn.is_disabled(), "Redo should be enabled after undo"

        await redo_btn.click()
        st_redo = await page.evaluate("() => ({st: ST.style, meta: LX.D.meta.style, dom: document.querySelector('#stage .deck')?.dataset.style})")
        assert st_redo == {"st": "chalk", "meta": "chalk", "dom": "chalk"}, f"Redo did not sync style: {st_redo}"
        await undo_btn.click()  # back to plate

        # Gallery -> pick frame ('riso') -> press E -> commits LX.D.meta.style as undoable
        await page.locator(".e-top button[data-a='gallery']").click()
        await page.wait_for_selector(".g-sheet .frame[data-s='riso']")
        await page.locator(".g-sheet .frame[data-s='riso']").first.click()
        assert await page.evaluate("ST.mode") == "present"
        await page.keyboard.press("e")
        await page.wait_for_selector(".e-top")
        st_gal = await page.evaluate("() => ({st: ST.style, meta: LX.D.meta.style, dom: document.querySelector('#stage .deck')?.dataset.style})")
        assert st_gal == {"st": "riso", "meta": "riso", "dom": "riso"}, f"Gallery frame -> edit did not commit style: {st_gal}"
        assert not await undo_btn.is_disabled(), "Gallery style change should be undoable"
        await undo_btn.click()
        st_gal_undo = await page.evaluate("() => ({st: ST.style, meta: LX.D.meta.style, dom: document.querySelector('#stage .deck')?.dataset.style})")
        assert st_gal_undo == {"st": "plate", "meta": "plate", "dom": "plate"}, f"Undo after gallery frame failed: {st_gal_undo}"

        # Gallery -> pick style tab ('night') -> click '编辑这份幻灯片' -> commits LX.D.meta.style as undoable
        await page.locator(".e-top button[data-a='gallery']").click()
        await page.wait_for_selector(".g-nav a[data-v='night']")
        await page.locator(".g-nav a[data-v='night']").click()
        await page.locator(".g-nav a[data-v='edit']").click()
        await page.wait_for_selector(".e-top")
        st_tab = await page.evaluate("() => ({st: ST.style, meta: LX.D.meta.style, dom: document.querySelector('#stage .deck')?.dataset.style})")
        assert st_tab == {"st": "night", "meta": "night", "dom": "night"}, f"Gallery tab -> edit did not commit style: {st_tab}"
        await undo_btn.click()
        st_tab_undo = await page.evaluate("() => ({st: ST.style, meta: LX.D.meta.style, dom: document.querySelector('#stage .deck')?.dataset.style})")
        assert st_tab_undo == {"st": "plate", "meta": "plate", "dom": "plate"}, f"Undo after gallery tab failed: {st_tab_undo}"

        # --- P2-3: '＋ 新建一页', unique duplicate IDs, delete toast ---
        await page.locator(".e-list .e-item[data-k='2']").click()  # rates
        new_btn = page.locator(".e-list button[data-m='new']")
        assert "新建一页" in await new_btn.inner_text()
        await new_btn.click()
        after_new = await page.evaluate("() => ({len: LX.D.slides.length, i: ST.i, s: LX.D.slides[ST.i]})")
        assert after_new["len"] == 8 and after_new["i"] == 3, f"New slide not inserted after current: {after_new}"
        assert after_new["s"]["layout"] == "flow", f"Unexpected layout for new slide: {after_new['s']}"

        # Verify new slide renders cleanly and passes LINT in all 17 styles
        all_lint_errs = await page.evaluate("""async () => {
          await document.fonts.ready;
          const box = document.getElementById('lx-lintbox');
          const bad = {};
          for (const slug of ORDER) {
            box.innerHTML = deckHTML(slug);
            [...box.querySelectorAll('.slide')].forEach(s => applyStep(s, +s.dataset.steps));
            const res = LINT(box).filter(r => r.id === LX.D.slides[3].id);
            if (res.length) bad[slug] = res;
          }
          box.innerHTML = '';
          return bad;
        }""")
        assert not all_lint_errs, f"New slide failed lint in styles: {all_lint_errs}"

        # Delete the new slide -> toast '已删除，可点撤销恢复', undo restores it
        await page.evaluate("() => document.querySelectorAll('.lx-toast').forEach(e => e.remove())")
        await page.locator(".e-list .e-item.on button[data-m='del']").click()
        assert await page.evaluate("LX.D.slides.length") == 7
        del_toasts = await page.locator(".lx-toast").all_inner_texts()
        assert any("已删除，可点撤销恢复" in t for t in del_toasts), f"Expected delete toast, got {del_toasts}"
        await undo_btn.click()
        assert await page.evaluate("LX.D.slides.length") == 8, "Undo should restore deleted slide"
        await page.locator(".e-list .e-item.on button[data-m='del']").click()
        assert await page.evaluate("LX.D.slides.length") == 7

        # Duplicate 'rates' multiple times -> unique IDs (-copy, -copy-2, -copy-3)
        await page.locator(".e-list .e-item[data-k='2']").click()  # rates
        await page.locator(".e-list .e-item.on button[data-m='dup']").click()
        id1 = await page.evaluate("LX.D.slides[ST.i].id")
        assert id1 == "rates-copy", f"Expected rates-copy, got {id1}"

        await page.locator(".e-list .e-item[data-k='2']").click()  # original rates
        await page.locator(".e-list .e-item.on button[data-m='dup']").click()
        id2 = await page.evaluate("LX.D.slides[ST.i].id")
        assert id2 == "rates-copy-2", f"Expected rates-copy-2, got {id2}"

        # Duplicating a copy also produces next unique number
        await page.locator(".e-list .e-item.on button[data-m='dup']").click()
        id3 = await page.evaluate("LX.D.slides[ST.i].id")
        assert id3 == "rates-copy-3", f"Expected rates-copy-3, got {id3}"

        all_ids = await page.evaluate("LX.D.slides.map(s => s.id)")
        assert len(all_ids) == len(set(all_ids)), f"Duplicate slide IDs found: {all_ids}"

        # Clean up the 3 duplicates via undo
        for _ in range(3):
            await undo_btn.click()
        assert await page.evaluate("LX.D.slides.length") == 7

        # --- P1-5: figure toolbar '图片来源', Chinese hint after replace, 4-corner crop resize ---
        cities_idx = await page.evaluate("LX.D.slides.findIndex(s => s.layout === 'paperfig')")
        assert cities_idx >= 0, "Could not find paperfig slide"
        await page.locator(f".e-list .e-item[data-k='{cities_idx}']").click()

        # Open figure toolbar and edit '图片来源'
        await page.locator("#stage .slide.cur [data-asset='figure']").click()
        await page.wait_for_selector("#e-tb.img .e-fsrc input")
        src_label = await page.locator("#e-tb.img .e-fsrc").inner_text()
        assert "图片来源" in src_label, f"Expected '图片来源' label, got {src_label!r}"
        src_in = page.locator("#e-tb.img .e-fsrc input")
        await src_in.fill("Figure 2 of Smith & Jones (2025)")
        await src_in.press("Enter")
        updated_src = await page.evaluate("() => ({src: LX.D.slides[ST.i].figure.source, credit: document.querySelector('#stage .slide.cur .credit')?.textContent})")
        assert updated_src["src"] == "Figure 2 of Smith & Jones (2025)", f"figure.source not updated: {updated_src}"
        assert "Figure 2 of Smith & Jones (2025)" in updated_src["credit"], f"Credit text not updated: {updated_src}"

        # Replace figure image -> Chinese hint for smallest text height & source
        await page.evaluate("() => document.querySelectorAll('.lx-toast').forEach(e => e.remove())")
        await page.locator("#stage .slide.cur [data-asset='figure']").click()
        await page.wait_for_selector("#e-tb.img button[data-f='rep']")
        async with page.expect_file_chooser() as fc_info:
            await page.locator("#e-tb.img button[data-f='rep']").click()
        fc = await fc_info.value
        await fc.set_files(str(SAMPLE_PNG))
        await page.wait_for_function("LX.D.slides[ST.i].figure.src.startsWith('upload/')", timeout=5000)

        rep_state = await page.evaluate("() => ({src: LX.D.slides[ST.i].figure.src, source: LX.D.slides[ST.i].figure.source})")
        assert rep_state["src"].startswith("upload/"), f"Expected uploaded src, got {rep_state}"
        assert rep_state["source"] == "", f"Expected empty source after replace, got {rep_state}"

        rep_toasts = await page.locator(".lx-toast").all_inner_texts()
        assert any("图片来源" in t and "字高" in t for t in rep_toasts), f"Expected Chinese hint toast after replace, got {rep_toasts}"
        rep_hint = await page.locator("#e-tb.img .e-rephint").inner_text()
        assert "图片来源" in rep_hint and "字高" in rep_hint, f"Expected Chinese hint in toolbar after replace, got {rep_hint!r}"

        # Set source & text_px right in the reopened toolbar
        await page.locator("#e-tb.img .e-fsrc input").fill("Replaced figure source (2025)")
        await page.locator("#e-tb.img .e-fsrc input").press("Enter")
        assert await page.evaluate("LX.D.slides[ST.i].figure.source") == "Replaced figure source (2025)"

        # Open crop modal and test resizing from all 4 corners (nw, ne, sw, se)
        await page.locator("#stage .slide.cur [data-asset='figure']").click()
        await page.locator("#e-tb.img button[data-f='crop']").click()
        await page.wait_for_selector(".e-modal .e-rect.crop")
        for corner in ("nw", "ne", "sw", "se"):
            assert await page.locator(f".e-modal .e-rect.crop i[data-h='{corner}']").count() == 1, f"Missing {corner} handle"

        g0 = await rect_geom(page, ".e-modal .e-rect.crop")

        # 1) Drag NW inward (+40, +30): left & top increase; right & bottom stay fixed
        await drag_handle(page, ".e-modal .e-rect.crop i[data-h='nw']", 40, 30)
        g1 = await rect_geom(page, ".e-modal .e-rect.crop")
        assert g1["l"] > g0["l"] + 25 and g1["t"] > g0["t"] + 15, f"NW did not move left/top: {g0} -> {g1}"
        assert math.isclose(g1["r"], g0["r"], abs_tol=2) and math.isclose(g1["b"], g0["b"], abs_tol=2), f"NW moved right/bottom: {g0} -> {g1}"

        # 2) Drag NE inward (-40, +30): right decreases, top increases; left & bottom stay fixed
        await drag_handle(page, ".e-modal .e-rect.crop i[data-h='ne']", -40, 30)
        g2 = await rect_geom(page, ".e-modal .e-rect.crop")
        assert g2["r"] < g1["r"] - 25 and g2["t"] > g1["t"] + 15, f"NE did not move right/top: {g1} -> {g2}"
        assert math.isclose(g2["l"], g1["l"], abs_tol=2) and math.isclose(g2["b"], g1["b"], abs_tol=2), f"NE moved left/bottom: {g1} -> {g2}"

        # 3) Drag SW inward (+40, -30): left increases, bottom decreases; right & top stay fixed
        await drag_handle(page, ".e-modal .e-rect.crop i[data-h='sw']", 40, -30)
        g3 = await rect_geom(page, ".e-modal .e-rect.crop")
        assert g3["l"] > g2["l"] + 25 and g3["b"] < g2["b"] - 15, f"SW did not move left/bottom: {g2} -> {g3}"
        assert math.isclose(g3["r"], g2["r"], abs_tol=2) and math.isclose(g3["t"], g2["t"], abs_tol=2), f"SW moved right/top: {g2} -> {g3}"

        # 4) Drag SE inward (-40, -30): right & bottom decrease; left & top stay fixed
        await drag_handle(page, ".e-modal .e-rect.crop i[data-h='se']", -40, -30)
        g4 = await rect_geom(page, ".e-modal .e-rect.crop")
        assert g4["r"] < g3["r"] - 25 and g4["b"] < g3["b"] - 15, f"SE did not move right/bottom: {g3} -> {g4}"
        assert math.isclose(g4["l"], g3["l"], abs_tol=2) and math.isclose(g4["t"], g3["t"], abs_tol=2), f"SE moved left/top: {g3} -> {g4}"

        # Confirm crop modal saves updated crop box
        await page.locator(".e-modal button[data-a='ok']").click()
        saved_crop = await page.evaluate("LX.D.slides[ST.i].figure.crop")
        assert len(saved_crop) == 4, f"Unexpected crop: {saved_crop}"
        assert saved_crop[0] > 0.05 and saved_crop[1] > 0.05, f"Expected inset left/top in crop: {saved_crop}"
        assert saved_crop[0] + saved_crop[2] < 0.95 and saved_crop[1] + saved_crop[3] < 0.95, f"Expected inset right/bottom in crop: {saved_crop}"

        # Fresh page starting directly at #gallery: Esc from gallery-present returns to gallery,
        # and choosing a style then editing commits LX.D.meta.style as an undoable change.
        p2 = await browser.new_page(viewport={"width": 1600, "height": 960})
        p2.on("pageerror", lambda err: page_errors.append(f"[gallery-boot] {err}"))
        await p2.goto(f"file://{DECK_HTML}#gallery")
        await p2.wait_for_selector(".g-sheet .frame[data-s='riso']")
        await p2.locator(".g-sheet .frame[data-s='riso']").first.click()
        assert await p2.evaluate("ST.mode") == "present"
        await p2.keyboard.press("Escape")
        assert await p2.evaluate("ST.mode") == "gallery", "Esc from gallery-started present should return to gallery"
        await p2.locator(".g-nav a[data-v='riso']").click()
        await p2.locator(".g-nav a[data-v='edit']").click()
        await p2.wait_for_selector(".e-top")
        gboot = await p2.evaluate("() => ({st: ST.style, meta: LX.D.meta.style, undoDisabled: document.querySelector('.e-top [data-a=\"undo\"]').disabled})")
        assert gboot == {"st": "riso", "meta": "riso", "undoDisabled": False}, f"Gallery boot -> edit failed: {gboot}"
        await p2.locator(".e-top [data-a='undo']").click()
        gboot_undo = await p2.evaluate("() => ({st: ST.style, meta: LX.D.meta.style, dirty: ED.dirty})")
        assert gboot_undo == {"st": "plate", "meta": "plate", "dirty": False}, f"Gallery boot undo failed: {gboot_undo}"
        await p2.close()

        await browser.close()

    assert not page_errors, f"Encountered pageerror events: {page_errors}"
    print("PASS: all Round 2 track 'flow' tests (P0-4, P0-5, P2-2, P2-3, P1-5) succeeded with 0 pageerror events.")


if __name__ == "__main__":
    asyncio.run(run())
