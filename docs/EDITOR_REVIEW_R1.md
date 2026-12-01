# Editor Usability Review — Round 1 (Track D)

Tested on `examples/resume/out/deck.html#edit` built with `python3 engine/build.py examples/resume --open edit` at commit `3a1c45b`, in real Google Chrome via Playwright (`engine/chrome.py`, viewport `1600×1000`).

Persona: a social-science PhD researcher who writes in Chinese and English, is not a programmer, has ADHD (needs few steps, clear feedback, no surprises), and is making final pre-talk edits.

---

## 1. Summary Table (18 Tasks)

| # | Task | Succeeded | Main problem |
|---|---|---|---|
| 1 | Change one word in slide 1 title | yes | Smooth for same-length swaps; adding even one word clips logos (`overflow`) with no way to shrink text. |
| 2 | Make the title smaller because it is too long | no | No text-size control anywhere in toolbar or inspector. |
| 3 | Break a long title onto two lines | no | `Enter` exits editing; `Shift+Enter` saves `\n` to JSON, but `render.js` does not turn `\n` into `<br>`, so the break vanishes visually on commit. |
| 4 | Bold a phrase, color a phrase, remove formatting | with difficulty | Selection collapses after each click; bold + color cannot combine; partial clear wipes the whole span; accent dot (`e`) looks black and the unlabeled purple strip closes editing and changes global `--e`. |
| 5 | Type Chinese text into a bullet point | yes | Works and sets `lang="zh"`; lint passes for full sentences. Short Chinese bullets (< 9 chars) hit English `fragment` error. |
| 6 | Add a new bullet, move it up, delete it | with difficulty | Every button (`＋`, `↑`, `✕`) exits editing and hides the toolbar; user must re-click the bullet each time. Inserts English placeholder text. |
| 7 | Replace a number with a registered fact | with difficulty | Right sidebar "插入数字" fails to insert into slide text (`ED.last` is never set by `editText`) and copies `{id}` instead; clicking it or its search box disrupts editing. Only the floating toolbar's picker works. |
| 8 | Change a chart label | yes | Works via floating input, but requires custom ` / ` syntax for line breaks. Clicking chart values opens unrelated "版式" toolbar. |
| 9 | Change click reveal order | with difficulty | Swapping two steps flashes red `step-gap` lint error; `+` allows up to 6 clicks even though lint fails above 4; preview always jumps to last step (`ED.prev = 99`). |
| 10 | Move a slide up, duplicate, delete | yes | Works once the slide is selected, but there is no "New slide" button, no drag-reorder, instant delete with no confirmation/toast, and duplicate IDs on repeated copy. |
| 11 | Change whole-deck style, then go back | with difficulty | Dropdown switch works, but clicking **撤销** (Undo) reverts `LX.D.meta.style` while leaving the UI stuck in the new style; switching via "全部风格" never updates `LX.D.meta.style`. |
| 12 | Undo three times, redo once | yes | Works for text/slide edits, but buttons never disable when empty, give no feedback, and `ED.dirty` stays `true` even when back at the clean state. |
| 13 | Save work so it survives closing browser and `build.py` | no | Primary button **"保存为 HTML"** downloads to `~/Downloads/`, toasts "已保存", and clears `ED.dirty`, while `deck.json` stays unchanged. Rebuilding loses all edits unless user manually exports `deck.json` and overwrites the project file. |
| 14 | Edit speaker notes | with difficulty | Panel starts collapsed; typing does not set `ED.dirty` (closing tab loses edits with zero warning); blurring calls `redraw()` and snaps the panel shut. |
| 15 | Replace a figure image and adjust crop | with difficulty | Replacing overwrites `source` with an English placeholder (no toolbar input to fix it) and guesses `text_px` low, turning lint red (`figure-legible`). Crop modal has only one bottom-right handle. |
| 16 | Present from current slide, then return to editor | no | Clicking "放映" skips step 0 (`at` jumps to `1` via bubbled click). Present mode has zero exit UI; `Escape` does nothing. User is trapped unless they know hidden key `E`. |
| 17 | Find why "检查" badge is red and fix in editor | with difficulty | Clicking the top-bar red badge does nothing. Errors sit at the bottom of the right sidebar in raw English developer jargon (`provenance`, `overflow`, `fragment`). |
| 18 | Paste Word text (with line breaks) into a bullet | no | `onpaste` crushes all line breaks into spaces. `ser()` silently deletes all `[` `]` `|` characters (e.g., `[Table 1]` → `Table 1`). Raw numbers trigger English `provenance` errors. |

---

## 2. Task-by-Task Notes & Comparison to Slides / Keynote / PowerPoint

1. **Change one word in slide 1 title** ([01-edit-title-word.png](review_r1/01-edit-title-word.png))
   - *Steps*: Click title → select `different` → type `another` → press `Enter`.
   - *Result*: Updated cleanly (`Same résumé, another name: who gets called back?`); lint green.
   - *vs Slides/Keynote/PPT*: Matches expectations for a same-length edit. Surprise: adding one extra word breaks the slide (`overflow` clipping logos) with no resize option.
   - *Normal user succeeds?*: Yes.

2. **Make the title smaller because it is too long** ([02-make-title-smaller.png](review_r1/02-make-title-smaller.png))
   - *Steps*: Click title → check floating toolbar (`B`, color dots, `清除`, `⇧⏎ 换行`, `插入数字`) → check right inspector and "本页全部字段".
   - *Result*: Impossible. Zero font-size controls exist.
   - *vs Slides/Keynote/PPT*: Every slide editor has `−` / `+` font size controls right in the text toolbar.
   - *Normal user succeeds?*: No.

3. **Break a long title onto two lines** ([03-break-title-two-lines.png](review_r1/03-break-title-two-lines.png))
   - *Steps*: Click title → place cursor after `name:` → press `Enter` (exits editing!) → click again → notice `⇧⏎ 换行` → press `Shift+Enter` (shows 2 lines while editing) → press `Enter` to commit.
   - *Result*: `LX.D.slides[0].title` stores `"Same résumé, different name:\nwho gets called back?"`, but `rich()` in `render.js` does not convert `\n` to `<br>`, and `h1` has `white-space: normal`. The line break disappears visually on commit (`Same résumé, different` / `name: who gets called back?`).
   - *vs Slides/Keynote/PPT*: `Enter` inserts a line break in titles and stays visible after leaving the box.
   - *Normal user succeeds?*: No.

4. **Make one phrase bold, one phrase a color, then remove formatting** ([04-format-bold-color-clear.png](review_r1/04-format-bold-color-clear.png))
   - *Steps*: Slide 2 → click bullet 1 → select phrase → click `B` → selection collapses (clicking a color immediately toasts `"先选中要改的文字"`) → select second phrase → click red dot → press `Enter` → re-click bullet → select all → click `清除` → press `Enter`.
   - *Result*: Formatting persists in JSON (`[s|...]`, `[b|...]`) and clears, but bold + color are mutually exclusive, partial clear removes formatting from the whole span, the `e` swatch renders black on `plate` (`--e` unset), and the unlabeled purple strip `.e-pick` closes editing and changes global `--e`.
   - *vs Slides/Keynote/PPT*: Formatting keeps selection active, bold + color combine freely, and a color picker colors the selected text rather than a global CSS token.
   - *Normal user succeeds?*: With difficulty.

5. **Type Chinese text into a bullet point** ([05-chinese-bullet.png](review_r1/05-chinese-bullet.png))
   - *Steps*: Slide 2 → click bullet 1 → select all → type Chinese sentence → press `Enter`.
   - *Result*: Saved cleanly, `lang="zh"` applied automatically, lint green. IME guard (`isComposing`) prevents premature commit.
   - *vs Slides/Keynote/PPT*: Works as expected for full sentences. Short Chinese bullets (< 9 characters) hit `fragment` lint errors in English.
   - *Normal user succeeds?*: Yes.

6. **Add a new bullet, move it up, delete it** ([06-bullet-add-move-delete.png](review_r1/06-bullet-add-move-delete.png))
   - *Steps*: Slide 2 → click bullet 2 → click `＋` (exits editing, inserts English `"New paragraph: write a complete sentence here."`) → click new bullet 3 → click `↑` (exits editing again) → click moved bullet 2 → click `✕`.
   - *Result*: Works, but requires re-clicking the bullet after every single button press.
   - *vs Slides/Keynote/PPT*: Pressing `Enter` creates a new bullet with cursor already inside it; moving a bullet keeps focus on it.
   - *Normal user succeeds?*: With difficulty.

7. **Replace a number with a registered fact** ([07-replace-registered-number.png](review_r1/07-replace-registered-number.png))
   - *Steps*: Slide 3 → open right sidebar "插入数字" → click bullet 1 → click a fact row → toast says `"已复制 {n}"` (nothing inserted!) → click bullet 1 again → select `9.7%` chip → click toolbar `插入数字` → filter `boston` → click `11.6%` → press `Enter`.
   - *Result*: Right sidebar fact panel is broken for slide text because `ED.last` is never set by `editText()`. Floating toolbar picker works, but the toolbar wraps `✕` onto a second line and selecting a `contentEditable="false"` fact chip is finicky.
   - *vs Slides/Keynote/PPT*: Users expect either typing directly or clicking a chip to swap it cleanly. Here two identically named "插入数字" UIs behave differently and one fails silently.
   - *Normal user succeeds?*: With difficulty.

8. **Change a chart label** ([08-change-chart-label.png](review_r1/08-change-chart-label.png))
   - *Steps*: Slide 3 → click `White-sounding names` under bar 1 → edit `"White-sounding / names"` in popup → click `好`.
   - *Result*: Updates cleanly (`["White-sounding", "applicant names"]`). Clicking bar values (`9.7%`) or axis ticks does not explain they are locked; instead it opens the "版式" toolbar.
   - *vs Slides/Keynote/PPT*: Direct click-to-edit on labels is nice, though ` / ` as a line-break code is unintuitive (and breaks if a label contains `/`).
   - *Normal user succeeds?*: Yes.

9. **Change the order items appear on click** ([09-change-click-order.png](review_r1/09-change-click-order.png))
   - *Steps*: Slide 3 → in right sidebar "出现顺序", click `+` on `差值标注` (1→2) and `+` on `文字` (1→2) → red lint badge (`step-gap: no element appears on click 1`) → click `−` on `显著性标注` (2→1) → lint passes.
   - *Result*: Works after juggling numbers, but intermediate steps flash scary red errors, `+` allows up to 6 even though lint caps at 4, and the stage does not preview the step you just changed (`ED.prev = 99`).
   - *vs Slides/Keynote/PPT*: Keynote/PowerPoint let you drag animation items to reorder without leaving empty click slots.
   - *Normal user succeeds?*: With difficulty.

10. **Move a slide up, duplicate a slide, delete a slide** ([10-slide-move-dup-del.png](review_r1/10-slide-move-dup-del.png))
    - *Steps*: Click slide 3 in left list → click `↑` → click `⧉` → click `✕`.
    - *Result*: All three actions work. However, there is no "Add slide" button, no drag-to-reorder, delete happens immediately with no confirmation or undo toast, and duplicating the same slide twice reuses the same `id` (`rates-copy`).
    - *vs Slides/Keynote/PPT*: Users expect drag-to-reorder, a `+` new-slide button, and visible delete confirmation or undo toast.
    - *Normal user succeeds?*: Yes.

11. **Change style of the whole deck, then go back** ([11-change-style-and-back.png](review_r1/11-change-style-and-back.png))
    - *Steps*: Right sidebar "风格" → pick `黑板 · Chalkboard` → press **撤销** (Undo) to go back → canvas stays `Chalkboard`! Had to pick `期刊图版 · Journal Plate` again manually. Also tested top bar "全部风格" → pick `riso` → press `E` → `ST.style` is `riso` while `LX.D.meta.style` stays `plate`.
    - *Result*: Dropdown switching works, but Undo and Gallery both desync visual style from saved `LX.D.meta.style`.
    - *vs Slides/Keynote/PPT*: Undo always reverts a theme change visually and in the saved file.
    - *Normal user succeeds?*: With difficulty.

12. **Undo three times, redo once** ([12-undo-three-redo-once.png](review_r1/12-undo-three-redo-once.png))
    - *Steps*: Make 3 edits on slide 1 → click `撤销` 3 times → click `重做` once.
    - *Result*: Restored state correctly. Minor issues: buttons are never disabled when stack is empty, no visual feedback, `ED.dirty` remains `true` after undoing all edits, and typing `[edit1]` silently stripped `[` and `]`.
    - *vs Slides/Keynote/PPT*: Undo/Redo buttons dim when unavailable and clear the "unsaved" flag when back at the saved state.
    - *Normal user succeeds?*: Yes.

13. **Save work so it survives closing browser and `build.py`** ([13-save-workflow.png](review_r1/13-save-workflow.png))
    - *Steps*: Edit slide 1 title → click primary black button **"保存为 HTML"** → downloads `Same-r-sum-different-name.html` to `~/Downloads/` → toast says `"已保存..."`, `ED.dirty` becomes `false` → reload `out/deck.html#edit` → edit is gone!
    - *Exact steps a user must do today*:
      1. Ignore the primary black button **"保存为 HTML"**.
      2. Click **"导出 deck.json"** (downloads `~/Downloads/deck.json`, or `deck (1).json` if one already exists).
      3. Open Finder or Terminal, locate `~/Downloads/deck.json`, and manually move/overwrite `examples/resume/deck.json`.
      4. Run `python3 engine/build.py examples/resume` again.
    - *vs Slides/Keynote/PPT*: `Cmd+S` / "Save" updates the actual project file in place.
    - *Normal user succeeds?*: No.

14. **Edit speaker notes** ([14-edit-speaker-notes.png](review_r1/14-edit-speaker-notes.png))
    - *Steps*: Scroll right sidebar → expand collapsed "讲稿（这一页要说的话）" → type Chinese notes → `ED.dirty` is still `null`/falsy before blur → click outside → panel immediately collapses shut!
    - *Result*: Saved into `LX.D.slides[0].say` on blur, but collapsing on every blur and not marking `ED.dirty` while typing are disorienting and risk data loss.
    - *vs Slides/Keynote/PPT*: Speaker notes sit visibly below the slide and save continuously without collapsing.
    - *Normal user succeeds?*: With difficulty.

15. **Replace a figure image and adjust its crop** ([15-replace-figure-crop.png](review_r1/15-replace-figure-crop.png))
    - *Steps*: Slide 6 → click figure → click `换一张图片` → pick PNG → lint immediately turns red (`figure-legible: smallest figure text renders at 9.3px < 24px`) and `fg.source` becomes `"replace with the figure’s source"` → click figure → click `裁切与放大` → drag bottom-right circle handle → click `完成`.
    - *Result*: Image replaces and crops, but lint stays red (`11.6px < 24px`) unless user knows to edit `text_px`, there is no `source` box in the figure toolbar, and only the bottom-right corner can be resized.
    - *vs Slides/Keynote/PPT*: Cropping has 4 corners / 4 edges and replacing a photo does not trigger cryptic pixel-height errors or inject English placeholders.
    - *Normal user succeeds?*: With difficulty.

16. **Present from the current slide, then return to editor** ([16-present-and-return.png](review_r1/16-present-and-return.png))
    - *Steps*: Slide 3 → click `放映` → starts on slide 3 **at click 1 instead of click 0** (skipped initial state!) → look for back button (none) → press `Escape` (nothing happens!) → press hidden key `E` → returns to editor.
    - *Result*: User is trapped in full-window presentation mode with no visible exit and broken `Escape`, plus step 0 is skipped.
    - *vs Slides/Keynote/PPT*: `Escape` always exits slideshow mode; starting from current slide begins at step 0.
    - *Normal user succeeds?*: No.

17. **Find why "检查" badge is red and fix in editor** ([17-red-lint-badge.png](review_r1/17-red-lint-badge.png))
    - *Steps*: Type `50%` into slide 3 bullet → go to slide 1 → click red top-bar pill `检查：1 项未过` (does nothing!) → scroll right sidebar to bottom "检查" → read English `第 3 页 · provenance / number without a registered fact: ...` → click item (jumps to slide 3) → replace `50%` via toolbar `插入数字` → green.
    - *Result*: Fixing works once you decode the English error and find the bottom panel, but a non-programmer researcher will click the red top-bar pill repeatedly and wonder why nothing happens.
    - *vs Slides/Keynote/PPT*: Status pills scroll/open the issue panel on click and show errors in the same language as the UI.
    - *Normal user succeeds?*: With difficulty.

18. **Paste text copied from Word (with line breaks) into a bullet** ([18-paste-from-word.png](review_r1/18-paste-from-word.png))
    - *Steps*: Slide 2 → click bullet 1 → select all → paste `"First line from Word [Table 1].\n\nSecond line after a paragraph break.\nThird line with a detail."` → press `Enter`.
    - *Result*: All line breaks crushed into spaces (`First line from Word Table 1. Second line...`). Square brackets `[` `]` silently deleted (`[Table 1]` → `Table 1`). The `1` triggers an English `provenance` error.
    - *vs Slides/Keynote/PPT*: Pasting multi-line text keeps line breaks (or splits into bullets) and never silently deletes `[` or `]`.
    - *Normal user succeeds?*: No.

---

## 3. Ranked Problem List

All proposed fixes respect the hard rules in `docs/EDITOR_UPGRADE.md`: lint stays a hard gate, numbers come only from `facts.json`, no new fonts/animations/decorative boxes, and editor UI stays in simple Chinese.

### P0 — Data loss or blocks work

1. **P0-1: "保存为 HTML" does not save `deck.json`, yet claims "已保存" and clears the unsaved warning**
   - *What happens*: Clicking the primary black button "保存为 HTML" writes an HTML copy to `~/Downloads/`, toasts `"已保存"`, and sets `ED.dirty = false`. Closing the browser gives no warning, `<project>/deck.json` stays unchanged, and rebuilding with `build.py` wipes out all edits.
   - *Code*: `engine/js/editor.js` lines 22, 28–29 (`edit()`), lines 34–37 (`save()`), line 137 (`beforeunload`).
   - *Proposed fix*: Wire primary **"保存"** to write back to the project's `deck.json` (via Track A's local save bridge or File System Access handle, falling back to explicit download instructions). Never set `ED.dirty = false` when exporting a standalone HTML/PDF copy; show a persistent `"未保存"` / `"已保存"` status next to the save button.

2. **P0-2: Manual line breaks (`Shift+Enter`) vanish visually immediately after commit**
   - *What happens*: `Enter` exits editing instead of breaking a line. Even with `Shift+Enter`, `ser()` stores `\n` in `LX.D`, but `rich()` in `render.js` outputs raw `\n` into HTML with `white-space: normal`, collapsing it back into a space as soon as editing ends.
   - *Code*: `engine/js/editor.js` line 164 (`ser()`), line 193 (`finishText()`), line 218 (`editText()` `onkeydown`), plus `engine/js/render.js` lines 16–19 (`rich()`).
   - *Proposed fix*: Convert `\n` to `<br>` inside `rich()` in `render.js` (after `esc(s)`) so saved line breaks render identically across editor, presenter, PDF, and lint (`title-lines` and `overflow` remain hard lint gates; existing decks without `\n` stay pixel-identical).

3. **P0-3: No text-size control when a title or bullet overflows**
   - *What happens*: Adding even a single word to a cover title can push it to 3 lines and clip the logos (`overflow`), yet there is no way to make the text slightly smaller anywhere in the editor.
   - *Code*: `engine/js/editor.js` lines 201–205 (`editText()` toolbar) and lines 65–74 (`redraw()` inspector).
   - *Proposed fix*: Add bounded `A−` / `A+` / `默认字号` controls in `#e-tb` (via Track B's per-text style field), clamped so body text never drops below the 28px lint floor (`MIN = 28`) and never exceeds title size (`giant` rule). Existing decks without the field render pixel-identical.

4. **P0-4: Clicking "放映" traps the user (`Escape` does nothing, no exit UI) AND skips step 0**
   - *What happens*: In presentation mode there is no exit button or hint, and `Escape` does nothing because `ST.from` is `''`. Worse, clicking "放映" replaces `#ui` and lets the click bubble to `window`, where `!e.target.closest('#ui')` is `true` and immediately triggers `next()`, jumping straight to click 1 (`ST.at = 1`).
   - *Code*: `engine/js/editor.js` line 25 (`$('.e-top').onclick`), paired with `engine/js/app.js` line 62 (bubbled `click` → `next()`) and line 72 (`Escape` handler).
   - *Proposed fix*: In `editor.js` line 25, call `e.stopPropagation()` and set `ST.from = 'edit'` before calling `present(ST.i, 0)`. In `app.js` line 72, return to `edit()` on `Escape` when `ST.from === 'edit'`, and show a short toast (`"按 Esc 或 E 返回编辑"`).

5. **P0-5: Undo after style change and switching style via "全部风格" desync canvas style from saved `LX.D.meta.style`**
   - *What happens*: Undoing a style dropdown change reverts `LX.D.meta.style` to the old style while keeping `ST.style` (and the canvas/dropdown) on the new style. Picking a style in "全部风格" sets `ST.style` without updating `LX.D.meta.style`. In both cases, saving exports a different style than the one on screen.
   - *Code*: `engine/js/editor.js` lines 26–27 (`undo`/`redo`), line 79 (`.e-style` `onchange`), and `engine/js/app.js` line 56 (`gallery()` frame click).
   - *Proposed fix*: On `undo`/`redo` in `editor.js` lines 26–27, restore `ST.style = LX.D.meta.style || ST.style`. When entering `edit()` from `gallery()` after picking a style, commit `LX.D.meta.style = ST.style` so on-screen style and saved JSON always match.

6. **P0-6: Speaker notes lose unsaved typing before blur, and snap closed immediately after every edit**
   - *What happens*: `.e-say` uses `onchange` instead of `oninput`, so closing the tab while focused in speaker notes loses all text without triggering `beforeunload`. On blur, `commit()` calls `redraw()`, rebuilding `.e-insp` and collapsing the "讲稿" `<details>` panel shut.
   - *Code*: `engine/js/editor.js` line 72 (`redraw()` `.e-say` panel), line 82 (`$('.e-say').onchange`).
   - *Proposed fix*: Update `s.say` and set `ED.dirty = true` on `oninput` (with debounced undo push, no full `redraw()` while typing), and preserve open `<details>` panels and `.e-insp` scroll position across `redraw()`.

### P1 — Slows work a lot

7. **P1-1: Right sidebar "插入数字" panel does not insert into slide text**
   - *What happens*: The sidebar hint promises *"先点一下要改的文字，再点这里的一行"*, but `ED.last` is only set for `.e-form` fields (line 90), never in `editText()`. Clicking a sidebar fact copies `{key}` instead of inserting, and clicking the sidebar search box `.e-ff` triggers line 188's `pointerdown` and exits slide editing.
   - *Code*: `engine/js/editor.js` lines 71, 87–90 (`.e-facts` & `ED.last`), lines 176–180 (`insertFact()`), line 188 (`pointerdown`), line 198 (`editText()`).
   - *Proposed fix*: Have `.e-facts` call `insertFact(k)` directly when `ED.editing` is active, and ignore `pointerdown` inside `.e-insp`'s fact picker so it doesn't close `ED.editing`. Clicking a `[data-fact]` chip while editing should select it for one-click replacement (keeping numbers strictly from `facts.json`).

8. **P1-2: Red "检查" badge in top bar is not clickable, and lint errors are in raw English**
   - *What happens*: Clicking `检查：1 项未过` in `.e-top` does nothing. Error messages in `.e-lintlist` are raw English developer strings (`provenance`, `step-gap`, `overflow`, `figure-legible`), mismatching the Chinese UI.
   - *Code*: `engine/js/editor.js` line 22 (`<span class="e-lint">`), lines 24–31 (`.e-top` handler), lines 110–113 (`runLint()`).
   - *Proposed fix*: Turn `.e-lint` into a `<button>` that opens/scrolls to the "检查" list (or jumps to the first failing slide). Map `r.rule` in `editor.js` to plain Chinese explanations and fix hints without altering `lint.js` rules.

9. **P1-3: Pasting from Word flattens all line breaks, and `[` `]` `|` are silently deleted**
   - *What happens*: `elm.onpaste` replaces all `\s+` with a single space, destroying paragraph/line breaks from Word. `ser()` strips all `[` `]` `|` characters without warning, turning `[Table 1]` into `Table 1`.
   - *Code*: `engine/js/editor.js` line 221 (`elm.onpaste`), line 161 (`ser()`).
   - *Proposed fix*: In `elm.onpaste`, normalize `\r\n` to `\n` and insert `<br>` for line breaks instead of collapsing them to spaces. In `ser()`, escape or preserve literal `[` `]` `|` that are not valid `[k|...]` markup tags (or warn the user via toast instead of silently deleting text).

10. **P1-4: Inline formatting UX traps (collapsed selection, mutually exclusive bold+color, black accent dot, surprise global color picker)**
    - *What happens*: `fmt()` collapses selection after every click, strips bold when adding color, and expands partial clear to the whole span. The `e` swatch renders black on default styles (`--e` unset), and `.e-pick` is an unlabeled purple bar that exits editing and changes global `--e`.
    - *Code*: `engine/js/editor.js` line 145 (`swatch()`), lines 166–175 (`fmt()`), lines 202–203 & 208 (`editText()`).
    - *Proposed fix*: Re-select the formatted text at the end of `fmt()`. Allow bold (`s`) to coexist with one color tag (or label clearly). Move the global `--e` color picker into the right sidebar "风格" panel alongside `--a` and `--b`, and give `--e` a visible default color.

11. **P1-5: Replacing a figure injects an uneditable English `source` placeholder and triggers `figure-legible` lint failure**
    - *What happens*: Replacing a `paperfig` image sets `fg.source = 'replace with the figure’s source'` (no input box in the figure toolbar to change it) and guesses `fg.text_px = Math.round(im.h / 70)`, immediately failing `figure-legible`. The crop modal only has a bottom-right resize handle.
    - *Code*: `engine/js/editor.js` lines 255–260 (`assetTB()`), lines 115–136 (`figureEditor()`).
    - *Proposed fix*: Add a **"图片来源"** input directly in `assetTB()` for `a === 'figure'`, prompt the user to set crop/min-text height in plain Chinese after upload (keeping `figure-legible` and `figure-credit` lint intact), and add all 4 corner handles in `figureEditor()`.

12. **P1-6: Bullet list actions (`＋`, `↑`, `↓`, `⧉`) exit editing on every click and insert English placeholder text**
    - *What happens*: Clicking `＋` inserts `"New paragraph: write a complete sentence here."` and exits editing; moving a bullet up/down also exits editing, forcing re-clicks after every step.
    - *Code*: `engine/js/editor.js` lines 213–216 (`editText()` `tb.onclick`).
    - *Proposed fix*: After `add`/`dup`, immediately open `editText()` on the new item with its placeholder text selected (matching slide language). After `up`/`down`, keep the moved item focused with `#e-tb` open.

### P2 — Polish

13. **P2-1: Click-order controls allow > 4 clicks, flash `step-gap` while swapping, and don't preview the changed step**
    - *What happens*: `+` allows values up to 6 even though lint fails above 4 (`too-many-clicks`); swapping two items causes temporary `step-gap` errors; `ED.prev = 99` hides the step change.
    - *Code*: `engine/js/editor.js` line 78 (`r.onclick` in `redraw()`).
    - *Proposed fix*: Cap `+` at `4` with a toast (`"单页最多 4 次点击"`), add a one-click gap-compactor or up/down swap, and preview the modified click step on the stage.

14. **P2-2: Undo/Redo buttons never disable and `ED.dirty` stays `true` after undoing all edits**
    - *What happens*: Empty Undo/Redo buttons still look clickable and silently do nothing; undoing back to the original state still warns on tab close.
    - *Code*: `engine/js/editor.js` lines 10, 21, 26–27.
    - *Proposed fix*: Toggle `disabled` on `[data-a="undo"]` and `[data-a="redo"]` inside `redraw()`, and track the clean stack depth so returning to it resets `ED.dirty = false`.

15. **P2-3: Slide list lacks "New slide", drag-reorder, delete undo toast, and unique duplicate IDs**
    - *What happens*: No `+ 新建` button, `✕` deletes instantly with no feedback, and duplicating the same slide twice creates colliding `id`s (`rates-copy`).
    - *Code*: `engine/js/editor.js` lines 52–57 (`$('.e-list')` in `redraw()`).
    - *Proposed fix*: Deduplicate copied IDs (`-copy-2`), toast `"已删除，可点撤销恢复"` on delete, and add a "复制当前页" / "新建一页" button at the bottom of `.e-list`.

16. **P2-4: Chart label editing uses ` / ` line breaks; clicking locked chart numbers opens "版式"; bullet toolbar wraps `✕` alone**
    - *What happens*: Multi-line bar labels require typing ` / `; clicking `9.7%` on a bar chart opens the layout toolbar instead of explaining that values come from `facts.json`; `#e-tb` wraps `✕` onto a second line on list items.
    - *Code*: `engine/js/editor.js` lines 224–234 (`editLabel()`), line 290 (`bindStage()`), `engine/app.css` line 88 (`#e-tb`).
    - *Proposed fix*: Replace single-line ` / ` input with a small multi-line `<textarea>`; toast `"图表数值来自 facts.json，不能直接手改"` when clicking SVG `[data-fact]` values; adjust `#e-tb` max-width so buttons stay on one tidy row.

17. **P2-5: "本页全部字段" exposes raw English JSON keys (`id`, `layout`, `sub`, `by`, `say`)**
    - *What happens*: Non-programmers see raw schema keys and can break a slide by mistyping `layout`.
    - *Code*: `engine/js/editor.js` lines 73, 100–107 (`form()`).
    - *Proposed fix*: Rename to **"高级字段"**, lock `layout` to a dropdown of valid layouts (and keep `id` read-only by default), and show plain Chinese labels for common fields.
