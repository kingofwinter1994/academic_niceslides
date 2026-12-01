"""Exercise the editor inspector in Chrome via Playwright."""
import asyncio
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

from playwright.async_api import async_playwright


ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))
import chrome  # noqa: E402


class InspectorTest(unittest.IsolatedAsyncioTestCase):
    async def test_inspector_behaviour(self):
        with tempfile.TemporaryDirectory() as temp:
            project = Path(temp) / "resume"
            shutil.copytree(ROOT / "examples/resume", project,
                            ignore=shutil.ignore_patterns("out", ".history"))
            subprocess.run([sys.executable, str(ROOT / "engine/build.py"), str(project),
                            "--styles", "plate"], check=True, capture_output=True, text=True)
            errors = []
            async with async_playwright() as playwright:
                browser = await chrome.launch(playwright)
                try:
                    page = await browser.new_page(viewport={"width": 1600, "height": 960})
                    page.on("pageerror", lambda error: errors.append(str(error)))
                    await page.goto((project / "out/deck.html").as_uri() + "#edit")
                    await page.locator(".e-insp .e-say").wait_for()

                    # Notes start open. Input marks the deck unsaved without replacing the textarea.
                    notes = page.locator(".e-insp .e-say")
                    self.assertTrue(await notes.locator("xpath=..").evaluate("d => d.open"))
                    self.assertEqual(await notes.get_attribute("rows"), "10")
                    before = await page.evaluate("LX.D.slides[0].say")
                    await notes.fill(before + " New note.")
                    self.assertEqual(await page.evaluate("LX.D.slides[0].say"), before + " New note.")
                    self.assertTrue(await page.evaluate("ED.dirty"))
                    self.assertEqual(await page.locator(".e-save-status").inner_text(), "未保存")
                    self.assertIn("New note.", await page.evaluate("localStorage.getItem(draftKey())"))
                    await asyncio.sleep(0.65)
                    self.assertTrue(await notes.evaluate("e => e.isConnected"))
                    self.assertEqual(await page.evaluate("ED.undo.length"), 1)

                    # A redraw keeps open panels and the inspector scroll position.
                    await page.locator(".e-insp summary", has_text="风格").click()
                    await page.locator(".e-insp summary", has_text="高级字段").click()
                    await page.evaluate("() => { document.querySelector('.e-insp').scrollTop = 170; redraw(); }")
                    panel_state = await page.evaluate("""() => ({
                      scroll: document.querySelector('.e-insp').scrollTop,
                      sayOpen: [...document.querySelectorAll('.e-insp > details')].find(d => d.querySelector('summary').textContent.startsWith('讲稿')).open,
                      styleOpen: [...document.querySelectorAll('.e-insp > details')].find(d => d.querySelector('summary').textContent === '风格').open
                    })""")
                    self.assertGreater(panel_state["scroll"], 100)
                    self.assertTrue(panel_state["sayOpen"])
                    self.assertFalse(panel_state["styleOpen"])

                    # The sidebar picker preserves text editing and inserts at the caret.
                    original_title = await page.evaluate("LX.D.slides[0].title")
                    title = page.locator("#stage .slide.cur [data-path='title']")
                    await title.click()
                    await page.keyboard.press("End")
                    await page.locator(".e-fact-panel summary").click()
                    self.assertTrue(await page.evaluate("!!ED.editing"))
                    await page.locator(".e-fact-panel .e-ff").fill("rate_black")
                    self.assertTrue(await page.evaluate("!!ED.editing"))
                    await page.locator(".e-fact-panel .e-facts button[data-k='rate_black']").click()
                    self.assertTrue(await page.evaluate("!!ED.editing"))
                    self.assertEqual(await title.locator("[data-fact='rate_black']").count(), 1)
                    await title.press("Enter")
                    self.assertIn("{rate_black}", await page.evaluate("LX.D.slides[0].title"))

                    # The badge opens 检查, jumps to the first failing slide,
                    # and shows a Chinese name and hint with the original message in title.
                    await page.evaluate("""(originalTitle) => {
                      LX.D.slides[0].title = originalTitle;
                      LX.D.slides[1].title = 'Finding 12: A complete sentence about the experiment';
                      ST.i = 0; redraw();
                    }""", original_title)
                    await page.wait_for_function("document.querySelector('.e-lint').classList.contains('bad')")
                    badge = page.locator(".e-top button.e-lint")
                    self.assertIn("项未过", await badge.inner_text())
                    await badge.click()
                    self.assertEqual(await page.evaluate("ST.i"), 1)
                    lint_panel = page.locator(".e-insp > details", has=page.locator("summary:text-is('检查')"))
                    self.assertTrue(await lint_panel.evaluate("d => d.open"))
                    problem = lint_panel.locator(".e-lintlist button", has_text="数字未登记").first
                    await problem.wait_for()
                    self.assertIn("从“插入数字”", await problem.inner_text())
                    self.assertIn("number without a registered fact", await problem.get_attribute("title"))

                    # Advanced fields expose only renderer-supported layouts and lock the slide id.
                    self.assertTrue(await page.locator(".e-insp > details", has=page.locator("summary:text-is('高级字段')")).evaluate("d => d.open"))
                    self.assertEqual(await page.locator(".e-form select[data-f='layout'] option").evaluate_all(
                        "es => es.map(e => e.value)"),
                        ["title", "fig", "flow", "models", "paperfig", "close"])
                    self.assertTrue(await page.locator(".e-form input[data-f='id']").evaluate("e => e.readOnly"))
                    self.assertEqual(errors, [])
                finally:
                    await browser.close()


if __name__ == "__main__":
    unittest.main()
