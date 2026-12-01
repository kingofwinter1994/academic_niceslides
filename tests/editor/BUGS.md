# Editor bug list

Browser status on this worktree: **not executed**. `engine/chrome.py` selected `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`; Playwright reported `TargetClosedError` after the browser exited with `SIGABRT`. The findings below come from code reading. The coordinator must run `python3 tests/editor/run_all.py` outside this sandbox to confirm them.

## Fixed in this worktree, browser confirmation pending

### B1. Literal brackets and pipes disappear

- Repro: Set a title to `brackets [ ] and pipe |`; enter edit mode and press Enter without typing.
- Observed from code: `ser()` removed every `[`, `]`, and `|` from text nodes.
- Expected: The JSON string stays byte-for-byte unchanged.
- Root cause: `ser()`, `engine/js/editor.js:161`, used `.replace(/[\[\]|]/g, '')`.
- Fix: Preserve text-node content verbatim. This is currently an uncommitted edit because Git cannot create `index.lock` in the linked worktree metadata.

### B2. Spaces and empty lines disappear

- Repro: Set a title to `a  b`, `a\u00a0b`, or `first\n\nsecond`; edit one word or finish without typing.
- Observed from code: `finishText()` compressed whitespace, trimmed each line, and removed empty lines.
- Expected: Untouched whitespace remains in the JSON string.
- Root cause: `finishText()`, `engine/js/editor.js:193`, applied `replace(/\s+/g, ' ')`, `trim()`, and `filter(Boolean)`.
- Fix: Use `ser(elm)` directly. Browser confirmation and a commit remain pending.

### B3. Inspector changes numeric-looking string labels into numbers

- Repro: In “本页全部字段”, change `chart.bars.0.label` to `2024, 2025` when its original value is an array of strings.
- Observed from code: The handler converted both entries to JSON numbers.
- Expected: The array remains an array of strings. Numeric arrays, such as `chart.ticks`, remain numeric.
- Root cause: inspector form `onchange`, `engine/js/editor.js:90-91`, parsed every numeric-looking array entry without checking its original type.
- Fix: Convert an entry only if its old entry was a number. Browser confirmation and a commit remain pending.

## Open

### B4. Multiline paste loses line breaks

- Repro: Edit `notes.0`; paste plain text `first\nsecond`.
- Observed from code: The paste handler replaces all whitespace with a single space before insertion.
- Expected: The bullet contains a line break and preserves it in JSON.
- Root cause: `editText()` paste handler, `engine/js/editor.js:221`, calls `.replace(/\s+/g, ' ')`.
- Proposed fix: Insert plain text with newline handling, then serialize each inserted line as `\n`. This is outside the permitted isolated functions and needs browser checks for contenteditable block nodes.

### B5. Formatting a word inside a longer formatted span expands the selection

- Repro: Start with `[a|two words]`; select only `two`; choose B.
- Observed from code: `fmt()` expands the selection to the whole `.k` element before extracting it.
- Expected: Only `two` gets the new format; `words` keeps its old format.
- Root cause: `fmt()`, `engine/js/editor.js:168-169`, moves the range to the boundaries of `ks` and `ke`.
- Proposed fix: Split the existing formatted node at the range boundaries, then apply the new kind to the selected fragment. Verify nested and adjacent markup before merging this larger change.

## Run status

- Baseline pass/fail: **unknown / unknown**; Chrome failed before case 01.
- After edits pass/fail: **unknown / unknown**; Chrome still fails at launch.
- Python syntax and JavaScript syntax checks pass. The build succeeds. `engine/lint.py` cannot run because it uses the same Chrome launcher.
