"""Exercise the local editor save path in a real browser."""
import asyncio
import json
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import tempfile
import unittest
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from playwright.async_api import async_playwright


ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))
import chrome  # noqa: E402


class SaveTest(unittest.IsolatedAsyncioTestCase):
    async def test_edit_autosaves_and_bad_post_does_not_change_deck(self):
        with tempfile.TemporaryDirectory() as temp:
            project = Path(temp) / "resume"
            shutil.copytree(ROOT / "examples/resume", project, ignore=shutil.ignore_patterns("out", ".history"))
            with socket.socket() as sock:
                sock.bind(("127.0.0.1", 0))
                port = sock.getsockname()[1]
            process = subprocess.Popen(
                [sys.executable, str(ROOT / "engine/serve.py"), str(project), "--port", str(port), "--no-open"],
                stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True,
            )
            try:
                for _ in range(100):
                    if process.poll() is not None:
                        self.fail("serve.py exited: " + process.stderr.read())
                    try:
                        with urlopen(f"http://127.0.0.1:{port}/api/ping", timeout=0.2) as reply:
                            self.assertEqual(json.load(reply)["project"], "resume")
                        break
                    except (URLError, TimeoutError):
                        await asyncio.sleep(0.1)
                else:
                    self.fail("serve.py did not start")

                async with async_playwright() as playwright:
                    browser = await chrome.launch(playwright)
                    try:
                        page = await browser.new_page(viewport={"width": 1920, "height": 1080})
                        errors = []
                        page.on("pageerror", lambda error: errors.append(str(error)))
                        await page.goto(f"http://127.0.0.1:{port}/deck.html#edit")
                        await page.locator("#stage .slide.cur [data-path='title']").click()
                        await page.keyboard.type(" savedword")
                        await page.keyboard.press("Enter")
                        await page.wait_for_function("document.querySelector('.e-save-status').textContent.includes('已保存到 deck.json ·')", timeout=15000)
                        deck_path = project / "deck.json"
                        saved = deck_path.read_bytes()
                        self.assertIn("savedword", json.loads(saved)["slides"][0]["title"])
                        self.assertTrue(list((project / ".history").glob("deck-*.json")))
                        self.assertEqual(errors, [])
                    finally:
                        await browser.close()

                request = Request(f"http://127.0.0.1:{port}/api/save", data=b'{"slides": []}',
                                  headers={"Content-Type": "application/json"}, method="POST")
                with self.assertRaises(HTTPError) as error:
                    urlopen(request)
                self.assertEqual(error.exception.code, 400)
                self.assertFalse(json.load(error.exception)["ok"])
                self.assertEqual(deck_path.read_bytes(), saved)
            finally:
                process.terminate()
                try:
                    process.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()


if __name__ == "__main__":
    unittest.main()
