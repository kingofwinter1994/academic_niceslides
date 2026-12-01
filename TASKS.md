# Tasks

## Round 2 text track
- [x] Keep text selected across formatting actions; move and label the accent picker.
- [x] Keep bullet actions in editing, use a language-aware placeholder, and finish on Enter at the end.
- [x] Cap click order at four and preview the changed step.
- [x] Edit chart labels by lines; explain locked chart facts; keep toolbar controls on one row.
- [x] Add editor cases for these changes and run available syntax checks.

- [x] Add Playwright editor cases; record that Chrome exits with SIGABRT before baseline results.
- [x] Fix isolated text and inspector code paths; browser confirmation remains pending.
- [x] Document the open editor bugs and run build and syntax checks.
- [ ] Rerun the follow-up editor suite and all 17 lint styles outside this sandbox.
- [ ] Keep this follow-up uncommitted until the coordinator checks it outside the sandbox.
- [x] Correct editor cases 05, 07, 08, and 10 using the live deck and visible controls.
- [x] Fix multiline paste, partial formatting, and typed-space serialization; add browser coverage.
- [x] Run available focused checks and update editor bug status.

- [x] Extract the archive to `~/code/academic_niceslides` and check GitHub login.
- [x] Add the MIT license and credit Lemo-Opuscar.
- [x] Commit and publish the repository as public.
- [x] Clone the skill to `~/.claude/skills/academic_niceslides` and install requirements.
- [x] Run the resume example and confirm all 17 styles pass lint.
- [x] Reverted the gallery redesign after clarifying that the request concerned GitHub.
- [x] Check gallery navigation, presentation, and all 17 style lint results.

- [x] Restore the original gallery after correcting the request scope.
- [x] Add separate GitHub previews for all 17 styles, with complete decks and reveal GIFs.
- [x] Verify previews, sync the skill clone, and publish the README update.

- [x] Rename the project and repository to `academic_niceslides`; remove the Lectern display name.
- [x] Update installation paths, sync the installed skill, and verify the renamed project.

- [x] Upload and verify `mamingatzu/academic_niceslides`, then delete the old repository.
- [x] Transfer request sent; replaced with upload because GitHub requires email acceptance.
- [x] Update README clone URLs and local remotes; verify GitHub sync.

- [x] Replace old-account attribution and links throughout published history; verify remote commits.
- [ ] Confirm GitHub refreshes the homepage contributor list. Checked 2026-11-18: all 10 commits and the contributor API show only the current account, now named `kingofwinter1994`; the rendered homepage still shows two contributors. No homepage control can hide this section. Repository recreation requires a decision because the repository has 2 stars.

- [x] Track A: save editor changes to project deck.json with recovery and checks.

## Track B (`ed-style`): text size and fit controls
- [x] Capture baseline renders (`plate`, `grid`, `rail`, `night`, `feature`) for pixel-diff verification.
- [x] Implement per-text `size` (-4..+3) data & rendering centrally across all modes (present, edit, static, PDF, render.py, export_pptx.py).
- [x] Add floating toolbar size controls ("A−", "A＋", "原大小") and overflow help ("超出页面", "缩小到放得下").
- [x] Ensure markup, line breaks, undo/redo, fileHTML, deck.json export, and build.py round-trip preserve `size`.
- [x] Add right-panel inspector section "文字大小" with per-item reset buttons.
- [x] Update `SKILL.md` and editor hints.
- [x] Write and run `tests/editor/test_size.py`, full 17-style lint, and 5-style pixel-identical check; commit on `ed-style`.

## Round 2 (`r2-insp`): inspector
- [x] Fix speaker notes, inspector state, and fact insertion.
- [x] Make lint badge actionable and translate lint results for display.
- [x] Restrict advanced layout and id fields.
- [x] Add inspector Playwright tests and check JavaScript syntax. Chrome run remains for coordinator.
## Round 2 Track `flow` (`r2-flow`)
- [x] P0-4: Present from editor starts at step 0, Esc returns to editor, show one-time hint ("按 Esc 返回编辑").
- [x] P0-5: Sync `ST.style` on undo/redo; commit `LX.D.meta.style` when entering editor after picking a style in gallery.
- [x] P2-2: Disable 撤销/重做 buttons when their stacks are empty.
- [x] P2-3: Add "＋ 新建一页" button, unique duplicate slide IDs (`-copy`, `-copy-2`, …), and delete undo toast.
- [x] P1-5: Add "图片来源" input in figure toolbar, Chinese hint after replacing image, and 4-corner resize in crop modal.
- [x] Run 17-style build+lint, existing editor tests (`test_size.py`, `test_save.py`), and new `tests/editor/test_flow.py`; commit on `r2-flow`.
