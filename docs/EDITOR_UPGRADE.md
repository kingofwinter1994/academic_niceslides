# Editor upgrade: shared brief for all agents

## Goal

Make the in-browser editor (`engine/js/editor.js`, opened with `#edit` on a built `out/deck.html`) a tool a researcher can use for real work:
change text, keep its format, change its size, and save back to the project without losing anything.

## What users reported (round 0)

1. Editing one word in a cover title broke the slide: the title's manual line break was replaced by a space, the title became one long line and lint reported `overflow`. Fixed in commit `05cb68f` (line breaks kept; Shift+Enter adds one).
2. Text size cannot be changed.
3. Saving does not work in practice: "保存为 HTML" downloads a new file to ~/Downloads, and `deck.json` in the project stays unchanged. Edits are lost when the user rebuilds.
4. Formatting is not kept after edits.

## How the engine works (read before you change it)

- `engine/build.py <project>` packs `deck.json` + `facts.json` + images into one `out/deck.html`. The engine JS is inlined (`render.js`, `lint.js`, `app.js`, `editor.js`).
- `render.js` is the only renderer. Every editable text gets `data-path="<json path>"`; chart/table labels get `data-lpath`; images get `data-asset`.
- The editor never treats the page as the source: each edit patches `LX.D` (the deck JSON) and calls `redraw()`.
- Text markup in the JSON: `{fact_id}` = a registered number; `[s|bold]`, `[a|..]`, `[b|..]`, `[e|..]`, `[m|..]` = colour/emphasis kinds; `[c|..]` = citation. `ser()` turns the edited DOM back into this markup.
- A text value is either a string or an object `{t: "...", at: <click number>}`.
- `lint.js` runs in the browser (badge "检查") and `engine/lint.py` runs it headless for every style.

## Hard rules (from SKILL.md / AGENTS.md)

- Never edit `engine/lint.js`, `engine/lint.py` or a style's CSS to make lint pass. Lint is a hard gate.
- Numbers on slides come only from `facts.json` via `{fact_id}`. Do not add a way to type raw numbers that bypasses this.
- No new fonts, no animations that move other elements, no decorative boxes.
- Existing decks must render pixel-identical unless the deck uses a new field you add. Check with `engine/render.py` on `examples/resume` before and after.
- `python3 engine/build.py examples/resume` then `python3 engine/lint.py examples/resume` must print PASS for all 17 styles.
- File deletion must be recoverable: on macOS use `/usr/bin/trash`. Never `rm -rf`.
- Do not commit to `main`, do not push. Commit only on your own branch in your own worktree.
- UI text in the editor is Chinese (simple words). Code comments in English.

## Tracks (round 1)

| Track | Agent | Branch / worktree | Scope |
|---|---|---|---|
| A save | Codex | `ed-save` | Save edits back into the project's `deck.json` |
| B style | agy | `ed-style` | Text size and per-text format controls |
| C tests | Codex | `ed-tests` | Automated editor tests + bug list |
| D review | agy | `ed-review` | Hands-on usability review, no code changes |

Keep to your track's files where you can. The coordinator (Claude) merges the branches.
