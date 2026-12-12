# MARD Bead Generator project instructions

This is a local-first static MARD bead-pattern generator, not a per-cell editor.

When conversion changes, use a local sample through the normal import and compare the pattern with its color counts. For export changes inspect the actual exported result.

## Product and data boundaries

- Keep image processing in the browser. Do not add a backend, accounts, analytics, image upload, cloud persistence, or API keys.
- Do not add paint/erase/fill/layers/undo-redo or other per-cell editing tools unless the user explicitly changes the product boundary.
- `src/data/mard-221.json` and `src/data/mard-291.json` must remain traceable to the fixed approved source. Never invent or silently merge codes/HEX values.
- Update `THIRD_PARTY_NOTICES.md` when the underlying palette source changes.
- Preserve the documented clean-room boundary from AGPL sources in `docs/research-and-attribution.md`.
- Final algorithm output must use only codes from the selected MARD palette and remain deterministic for identical inputs/settings.

## Validation

For routine changes, run only the narrow relevant check (`npm run typecheck` or the affected test) plus a quick browser check of the changed behavior once—stop once it passes.

Run the full suite (`npm run lint`, `npm run typecheck`, `npm run test`, `npm run build`, `npm run test:e2e`) only when explicitly requested by the user or doing a formal release.

This is a personal project: stay on `main`, make the smallest complete change, review the final diff, and normally commit/push once after validation.
