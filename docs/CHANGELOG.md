# Changelog

## 0.3.0 (2026-12-18) — UX rebuild, V13 target
- **Targets Foundry V13 13.351 + RED 0.93.2**; still runs on V12.343 + RED 0.92.4. Includes the 0.2.3-beta.v13.2 install-tree fix, the V13 sheet-header menu entry, and the same fix in supply moves.
- New ApplicationV2 + Handlebars window in a neon HUD style (paper-doll layout). Replaces the V1 Dialog; no jQuery.
- Loadout tabs, readiness dots, duplicate, inline rename, slot-picker editing, drag-to-add, two jewelry slots.
- Gear-up / Equip-only preview with per-item Keep/Store (remembered), multi-Stash retrieval, load estimate, missing items skipped with a warning.
- Concealment per weapon (Carried only; Equipped = in hand).
- Supplies with targets, Restock (partial fills reported), Unload (confirm), journaled partial-stack moves with Recovery.
- Loadout art: GM-relayed player upload, image link, browse, use current look, per-loadout "swap art" toggle.
- Optional load readout via MMuton's Cyberpunk RED Weight System.
- Several Stashes per character; Stash tab with checkboxes and drag between columns.
- Combat lock shown as an overlay; recovery banner.
- Data moved to new flags (`cprLoadoutsV5`, `cprLoadoutStashIds`, `cprLoadoutPrefs`); 0.2.x flags kept for rollback.
- Transfer engine (`native-transfer.js`) unchanged except the version gate now comes from `adapter.js`.
- `module.json`: `socket: true` (art uploads), recommends the weight module and Token Variant Art.
- Tested: 11 node logic tests and a fake-Foundry smoke run as both V12/RED 0.92.4 and V13/RED 0.93.2 (including a weapon with an installed upgrade). **Not yet run in a live Foundry world.**

## 0.2.3-beta (2026-10-31) — RAVEN visual build
Visual re-skin of 0.2.2. See the 0.2.3 package for its notes.
