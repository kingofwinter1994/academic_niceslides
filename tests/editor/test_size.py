"""Playwright tests for per-text size controls, overflow help, persistence and inspector."""
import asyncio
import json
import math
import pathlib
import shutil
import subprocess
import sys
import tempfile

from playwright.async_api import async_playwright

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))
import chrome  # noqa: E402

RESUME = ROOT / "examples" / "resume"
DECK_HTML = RESUME / "out" / "deck.html"


async def run():
    assert DECK_HTML.exists(), f"Build {RESUME} first: {DECK_HTML} not found"
    page_errors = []

    async with async_playwright() as pw:
        browser = await chrome.launch(pw)
        page = await browser.new_page(viewport={"width": 1600, "height": 960})
        page.on("pageerror", lambda err: page_errors.append(str(err)))

        # 1. Open edit mode and check baseline font size of slide-1 title
        await page.goto(f"file://{DECK_HTML}#edit")
        await page.wait_for_selector("#stage .slide.cur h1[data-path='title']")
        await page.evaluate("() => document.fonts.ready")

        base_fs = await page.evaluate(
            "parseFloat(getComputedStyle(document.querySelector('#stage .slide.cur h1[data-path=\"title\"]')).fontSize)"
        )
        assert base_fs > 40, f"Unexpected base font size: {base_fs}"

        # No false-positive overflow warnings when clicking clean slide-1 title
        title_el = page.locator("#stage .slide.cur h1[data-path='title']")
        await title_el.click()
        await page.wait_for_selector("#e-tb.txt")
        ovf_clean = await page.locator("#e-tb .e-ovf").inner_text()
        assert ovf_clean.strip() == "", f"Unexpected overflow warning on clean title: {ovf_clean!r}"

        # 2. Press "A＋" twice, finish with Enter
        btn_inc = page.locator("#e-tb button", has_text="A＋")
        await btn_inc.click()
        await btn_inc.click()
        await page.keyboard.press("Enter")

        # Assert LX.D.slides[0].title.size === 2 and computed font size grew by ~1.08^2
        state = await page.evaluate("""() => {
          const el = document.querySelector('#stage .slide.cur h1[data-path="title"]');
          return {
            title: LX.D.slides[0].title,
            fs: parseFloat(getComputedStyle(el).fontSize),
          };
        }""")
        assert isinstance(state["title"], dict), f"Expected object title, got {state['title']!r}"
        assert state["title"].get("size") == 2, f"Expected size === 2, got {state['title']!r}"
        expected_fs = base_fs * (1.08 ** 2)
        assert math.isclose(state["fs"], expected_fs, rel_tol=0.005), (
            f"Expected fontSize ~{expected_fs:.2f}, got {state['fs']:.2f}"
        )

        # 3. Inspector "文字大小" lists the resized title
        insp_text = await page.locator(".e-insp").inner_text()
        assert "文字大小" in insp_text, "Inspector missing '文字大小' section"
        sz_rows = page.locator(".e-insp .e-szrow")
        assert await sz_rows.count() == 1, f"Expected 1 resized row, got {await sz_rows.count()}"

        # 4. Reload saved HTML from fileHTML() and verify size survives in present, flat, expand, handout, edit
        saved_html = await page.evaluate("fileHTML()")
        with tempfile.TemporaryDirectory() as tmpdir:
            tmp = pathlib.Path(tmpdir)
            saved_path = tmp / "saved.html"
            saved_path.write_text(saved_html, encoding="utf-8")

            for mode in ("present", "flat", "expand", "handout", "edit"):
                p2 = await browser.new_page(viewport={"width": 1600, "height": 960})
                p2.on("pageerror", lambda err: page_errors.append(f"[{mode}] {err}"))
                await p2.goto(f"file://{saved_path}#{mode}")
                await p2.wait_for_selector("#stage .slide h1[data-path='title']")
                await p2.evaluate("() => document.fonts.ready")
                res = await p2.evaluate("""() => {
                  const el = document.querySelector('#stage .slide h1[data-path="title"]');
                  return {
                    size: LX.D.slides[0].title && LX.D.slides[0].title.size,
                    fs: parseFloat(getComputedStyle(el).fontSize),
                  };
                }""")
                assert res["size"] == 2, f"[{mode}] Expected size 2, got {res}"
                assert math.isclose(res["fs"], expected_fs, rel_tol=0.005), (
                    f"[{mode}] Expected fontSize ~{expected_fs:.2f}, got {res['fs']:.2f}"
                )
                await p2.close()

            # 5. Export deck.json and rebuild with engine/build.py -> size survives rebuild
            exported_json = await page.evaluate("deckJSON()")
            proj = tmp / "proj"
            shutil.copytree(RESUME, proj, ignore=shutil.ignore_patterns("out"))
            (proj / "deck.json").write_text(exported_json, encoding="utf-8")
            subprocess.run(
                [sys.executable, str(ROOT / "engine" / "build.py"), str(proj), "--styles", "plate"],
                check=True,
                capture_output=True,
                text=True,
            )
            p3 = await browser.new_page(viewport={"width": 1600, "height": 960})
            p3.on("pageerror", lambda err: page_errors.append(f"[rebuild] {err}"))
            await p3.goto(f"file://{proj / 'out' / 'deck.html'}#flat")
            await p3.wait_for_selector("#stage .slide h1[data-path='title']")
            await p3.evaluate("() => document.fonts.ready")
            rebuilt = await p3.evaluate("""() => {
              const el = document.querySelector('#stage .slide h1[data-path="title"]');
              return {
                size: LX.D.slides[0].title && LX.D.slides[0].title.size,
                fs: parseFloat(getComputedStyle(el).fontSize),
              };
            }""")
            assert rebuilt["size"] == 2, f"[rebuild] Expected size 2, got {rebuilt}"
            assert math.isclose(rebuilt["fs"], expected_fs, rel_tol=0.005), (
                f"[rebuild] Expected fontSize ~{expected_fs:.2f}, got {rebuilt['fs']:.2f}"
            )
            await p3.close()

            # 6. PowerPoint export reflects the scaled font size
            subprocess.run(
                [sys.executable, str(ROOT / "engine" / "export_pptx.py"), str(proj), "--style", "plate"],
                check=True,
                capture_output=True,
                text=True,
            )
            from pptx import Presentation
            prs = Presentation(proj / "out" / "plate.pptx")
            title_pts = []
            for shape in prs.slides[0].shapes:
                if shape.has_text_frame and "Same résumé" in shape.text_frame.text:
                    for para in shape.text_frame.paragraphs:
                        for run in para.runs:
                            if run.font.size:
                                title_pts.append(run.font.size.pt)
            assert title_pts, "Could not find slide-1 title in exported PPTX"
            expected_pt = round(expected_fs / 2, 1)
            assert math.isclose(title_pts[0], expected_pt, abs_tol=0.2), (
                f"Expected PPTX title size ~{expected_pt}pt, got {title_pts[0]}pt"
            )

        # 7. Undo / Redo preserves and reverts size
        await page.locator(".e-top button[data-a='undo']").click()
        after_undo = await page.evaluate("LX.D.slides[0].title")
        assert isinstance(after_undo, str), f"Expected plain string after undo, got {after_undo!r}"

        await page.locator(".e-top button[data-a='redo']").click()
        after_redo = await page.evaluate("LX.D.slides[0].title")
        assert isinstance(after_redo, dict) and after_redo.get("size") == 2, (
            f"Expected size 2 after redo, got {after_redo!r}"
        )

        # 8. Inspector reset button ("原大小") resets size to 0 and omits size field
        await page.locator(".e-insp .e-szrow button", has_text="原大小").click()
        after_reset = await page.evaluate("""() => {
          const el = document.querySelector('#stage .slide.cur h1[data-path="title"]');
          return {
            title: LX.D.slides[0].title,
            fs: parseFloat(getComputedStyle(el).fontSize),
          };
        }""")
        assert isinstance(after_reset["title"], str), f"Expected string after reset, got {after_reset['title']!r}"
        assert math.isclose(after_reset["fs"], base_fs, rel_tol=0.005), (
            f"Expected base fontSize {base_fs}, got {after_reset['fs']}"
        )
        assert await page.locator(".e-insp .e-szrow").count() == 0

        # 9. Keep all markup ({fact}, [s|..], [a|..], [b|..], [e|..], [m|..], [c|..], \n) when changing size
        rich_text = (
            "[s|Bold] [a|White] [b|Black] [e|Extra] [m|Muted] {rate_white}\n"
            "Second line by [c|Bertrand & Mullainathan (2004)]"
        )
        await page.evaluate("""(t) => {
          LX.D.slides[2].notes[0] = {t, at: 1};
          ST.i = 2; ED.prev = 99; redraw();
        }""", rich_text)
        note_el = page.locator("#stage .slide.cur [data-path='notes.0']")
        await note_el.click()
        await page.wait_for_selector("#e-tb.txt")
        await page.locator("#e-tb button", has_text="A−").click()
        await page.keyboard.press("Enter")
        kept = await page.evaluate("LX.D.slides[2].notes[0]")
        assert kept == {"t": rich_text, "at": 1, "size": -1}, f"Markup or fields altered: {kept!r}"

        # Verify <br> rendered for \n
        has_br = await page.evaluate("!!document.querySelector('#stage .slide.cur [data-path=\"notes.0\"] br')")
        assert has_br, "Expected <br> rendered for newline in rich text"

        # 10. Overflow warning + "缩小到放得下" + minimum-size message
        await page.evaluate("() => { ST.i = 0; ED.prev = 99; redraw(); }")
        # 10a. Overflow that fits after shrinking (slightly longer title overflows at default/large size, fits after shrink)
        await page.evaluate("""() => {
          LX.D.slides[0].title = "Same résumé, different name: who gets called back in Boston and Chicago job ads?";
          redraw();
        }""")
        await page.locator("#stage .slide.cur h1[data-path='title']").click()
        await page.wait_for_selector("#e-tb.txt")
        # Push size up if not already overflowing
        for _ in range(3):
            ovf = await page.locator("#e-tb .e-ovf").inner_text()
            if "超出页面" in ovf:
                break
            await page.locator("#e-tb button", has_text="A＋").click()
        ovf = await page.locator("#e-tb .e-ovf").inner_text()
        assert "超出页面" in ovf, f"Expected overflow warning '超出页面', got {ovf!r}"
        fit_btn = page.locator("#e-tb .e-ovf button", has_text="缩小到放得下")
        assert await fit_btn.is_visible(), "Expected '缩小到放得下' button"
        await fit_btn.click()
        ovf_after = await page.locator("#e-tb .e-ovf").inner_text()
        assert ovf_after.strip() == "", f"Expected overflow cleared after fit, got {ovf_after!r}"
        await page.keyboard.press("Enter")
        fitted = await page.evaluate("LX.D.slides[0].title")
        assert isinstance(fitted, dict) and -4 <= fitted.get("size", 0) <= 2, f"Unexpected fitted title: {fitted!r}"

        # 10b. Extreme overflow where even -4 does not fit
        huge = " ".join(["Extremely long title text that cannot possibly fit on the cover slide"] * 8)
        await page.evaluate("(t) => { LX.D.slides[0].title = t; redraw(); }", huge)
        await page.locator("#stage .slide.cur h1[data-path='title']").click()
        await page.wait_for_selector("#e-tb.txt")
        ovf = await page.locator("#e-tb .e-ovf").inner_text()
        assert "超出页面" in ovf, f"Expected '超出页面' on huge title, got {ovf!r}"
        await page.locator("#e-tb .e-ovf button", has_text="缩小到放得下").click()
        min_msg = await page.locator("#e-tb .e-ovf").inner_text()
        assert "缩到最小仍放不下，请删减文字或用 Shift+Enter 换行" in min_msg, (
            f"Expected min-size overflow message, got {min_msg!r}"
        )
        await page.keyboard.press("Escape")

        await browser.close()

    assert not page_errors, f"Encountered pageerror events: {page_errors}"
    print("PASS: all editor text-size and overflow tests succeeded with 0 pageerror events.")


if __name__ == "__main__":
    asyncio.run(run())
