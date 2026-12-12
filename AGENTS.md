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

## Check the changed play experience

- **Routine edits & new games:** For changed play, try the first move, a mistake, recovery and the next decision from the child screen. Check whether the action teaches the intended idea. Exercise affected input methods together for input changes. Copy-only edits need the affected screen. Reserve child-first-use-observation for explicitly authorized real observation work.
- Use targeted checks for ordinary work. Formal acceptance and release checks require explicit authorization.
- Stay on current branch, normally one final commit/push after authorized writes; clean only task-created scratch paths.
