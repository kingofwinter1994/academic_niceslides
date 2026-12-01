# Editor bug list

Browser status: the coordinator ran commit `103081f` outside the sandbox: 8 passed, 6 failed. Cases 05, 07, 08, and 10 had harness errors; cases 12 and 14 exposed B4 and B5. This worktree now contains uncommitted follow-up fixes. Chrome still closes during launch inside the sandbox, so the new browser results are pending.

## Fixed in commit 103081f, browser confirmed for cases 01-04, 06, 09, 11, and 13

### B1. Literal brackets and pipes disappear

- Repro: Set a title to `brackets [ ] and pipe |`; enter edit mode and press Enter without typing.
- Observed from code: `ser()` removed every `[`, `]`, and `|` from text nodes.
- Expected: The JSON string stays byte-for-byte unchanged.
- Root cause: `ser()`, `engine/js/editor.js:161`, used `.replace(/[\[\]|]/g, '')`.
- Fix: Preserve text-node content verbatim.

### B2. Spaces and empty lines disappear

- Repro: Set a title to `a  b`, `a\u00a0b`, or `first\n\nsecond`; edit one word or finish without typing.
- Observed from code: `finishText()` compressed whitespace, trimmed each line, and removed empty lines.
- Expected: Untouched whitespace remains in the JSON string.
- Root cause: `finishText()`, `engine/js/editor.js:193`, applied `replace(/\s+/g, ' ')`, `trim()`, and `filter(Boolean)`.
- Fix: Use `ser(elm)` directly. This follow-up normalizes new U+00A0 spaces from Chrome while keeping U+00A0 matched in the source; case 15 still needs a browser run.

### B3. Inspector changes numeric-looking string labels into numbers

- Repro: In “本页全部字段”, change `chart.bars.0.label` to `2024, 2025` when its original value is an array of strings.
- Observed from code: The handler converted both entries to JSON numbers.
- Expected: The array remains an array of strings. Numeric arrays, such as `chart.ticks`, remain numeric.
- Root cause: inspector form `onchange`, `engine/js/editor.js:90-91`, parsed every numeric-looking array entry without checking its original type.
- Fix: Convert an entry only if its old entry was a number. Case 08 must be rerun after opening its closed inspector panel.

## Fixed in uncommitted follow-up, browser confirmation pending

### B4. Multiline paste loses line breaks

- Repro: Edit `notes.0`; paste plain text `first\nsecond`.
- Observed from code: The paste handler replaces all whitespace with a single space before insertion.
- Expected: The bullet contains a line break and preserves it in JSON.
- Root cause: `editText()` paste handler, `engine/js/editor.js:221`, calls `.replace(/\s+/g, ' ')`.
- Fix: Insert text nodes and a `<br>` for each newline. Collapse whitespace inside each line. Case 12 also checks a blank line and repeated whitespace.

### B5. Formatting a word inside a longer formatted span expands the selection

- Repro: Start with `[a|two words]`; select only `two`; choose B.
- Observed from code: `fmt()` expands the selection to the whole `.k` element before extracting it.
- Expected: Only `two` gets the new format; `words` keeps its old format.
- Root cause: `fmt()`, `engine/js/editor.js:168-169`, moves the range to the boundaries of `ks` and `ke`.
- Fix: Extract only the selected fragment, split the old formatted span, and keep the unselected pieces in their old kind. Case 14 checks a selection at the start and in the middle.

## Run status

- Coordinator run of `103081f`: **8 passed, 6 failed**.
- Follow-up run inside sandbox: Chrome launch blocked; new pass/fail pending outside sandbox.
- Run `python3 engine/build.py examples/resume` and `python3 tests/editor/run_all.py` outside the sandbox to check this follow-up.
