"""缩小到放得下: when smaller sizes are not enough for a one-line title, one line break near the middle is added.
Run: python3 engine/build.py examples/resume && python3 tests/editor/test_fit_break.py"""
import asyncio, pathlib, sys
ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))
from chrome import launch
from playwright.async_api import async_playwright

LONG = "Same Résumé, Different Name: Callback Gaps in Hiring"
WANT = "Same Résumé, Different Name:\nCallback Gaps in Hiring"


async def main():
    async with async_playwright() as p:
        b = await launch(p)
        pg = await b.new_page(viewport={"width": 1600, "height": 1000})
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        await pg.goto((ROOT / "examples/resume/out/deck.html").as_uri() + "#edit")
        await pg.wait_for_selector(".e-insp .e-style")
        # a style that keeps the cover title on one line (some styles set white-space: nowrap)
        await pg.add_style_tag(content=".slide.L-title h1{white-space:pre-line;text-wrap:nowrap}")
        await pg.evaluate("(t) => { ST.i = 0; LX.D.slides[0].title = t; redraw(); }", LONG)
        await pg.locator('#stage .slide.cur [data-path="title"]').click()
        await pg.wait_for_timeout(200)
        fit = pg.locator("#e-tb button", has_text="缩小到放得下")
        assert await fit.count() == 1, "overflow help not shown"
        await fit.click()
        await pg.wait_for_timeout(200)
        await pg.keyboard.press("Enter")
        await pg.wait_for_timeout(300)
        title = await pg.evaluate("LX.D.slides[0].title")
        t = title if isinstance(title, str) else title["t"]
        assert t == WANT, repr(title)
        assert not errs, errs
        await b.close()
    print("PASS: fit adds one line break after the colon when sizes alone do not fit")


asyncio.run(main())
