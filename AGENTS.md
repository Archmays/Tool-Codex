# Tool-Codex project instructions

Family-use toolbox for literacy, English, structure exploration, bead patterns, and parent-child play. Keep child UIs clear and lightweight, separate parent explanations from the child play surface, and verify new/changed interactions through one child-screen round (visible goal before first action, clear feedback, obvious retry/continue).

## Architecture & retired items

- Reuse the existing Vite/TypeScript/Phaser/DOM-overlay/local-storage architecture (`apps/hub/`, `games/`, and `packages/` only for genuinely shared code; `apps/bead-generator/` has its own nested instructions). Do not refactor stable code or split small games into separate repos.
- Retired games (preserve raw sources, records, and saves): 数学世界、字阵守城、字间行者、墨迹森林、词光岛.
- Use the [visual register guide](docs/design/visual-register-guide.md) and [aesthetic benchmark bank](docs/design/aesthetic-benchmark-bank.md) for new products, exhibits, and substantial visual revisions.

## Child safety, privacy & input contract

- **Prohibited mechanics:** backend child tracking, accounts, cloud child profiles, ads, payments, leaderboards, streak/FOMO/daily-login pressure, loot boxes, punitive progress loss, or humiliating failure copy. Keep local state anonymous and minimal; never put real child names, schools, photos, or identifying family data in code, fixtures, or screenshots.
- Every active game and shared surface must support keyboard, mouse, and touch through the same semantic actions (dragging always needs a click/tap alternative), following `docs/input-contract.md`.
- Prefer approved runtime assets (simple SVG/CSS for simple UI; real/generated/approved assets verified in-game for concrete objects). Hanzi changes follow `docs/hanzi-radical-battle-v2/CONTENT-RULES.md` and `hanzi-structure-quality`.

## Lightweight workflow & verification

- **Routine edits & new games:** Read only the affected files, make the smallest clean change, and verify by running the directly affected test(s) plus trying the changed flow once in a browser (checking keyboard/mouse/touch and child-screen clarity).
- **Skip ceremony:** Treat `machine-first-game-review` only as a lightweight mental checklist. Do **not** run 6-layer `DISCOVERY_MODE`/`ACCEPTANCE_MODE` ceremonies, `PASS_MACHINE` verdicts, source freezes, closure charters, baseline seals, ZIP handoffs, or unrelated full-repo regressions unless explicitly requested by the user.
- Stay on current branch, normally one final commit/push after authorized writes; clean only task-created scratch paths.
