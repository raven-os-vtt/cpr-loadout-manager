# Changelog

## v0.2.3 Beta — RAVEN//OS visual edition (2026-10-31)
- Re-theme the existing Native Stash Loadout Manager with the RAVEN//OS amber armory aesthetic, animated header and status, angular cards, highlighted controls, and recovery warnings.
- Add an isolated `styles/raven-loadout.css` stylesheet after the existing `styles/loadout.css`.
- Update only the dialog's presentation header, outer wrapper classes, window label, module manifest, and visual stylesheet. All existing `data-action`, `name`, drag-drop, select and recovery hooks are retained.
- Include reduced-motion support and optional visual compatibility with RAVEN//OS Interface Core 0.1.0 (not a required dependency).
- Do not modify `scripts/native-transfer.js`, `scripts/art.js`, `tests/native-transfer.test.mjs`, native Stash actor flags, presets, transfer/journal/recovery logic, or permissions.
- Local tests: JS syntax and native transfer mocks. **No Foundry v12 client validation performed.**
- Warning: v0.2.2 known beta limitations and unresolved installed-item verification issues remain unchanged.


## v0.2.2 Beta (2026-10-30)
- Fix Equipment Dock multi-drop workflow: each drop appends to a visible storage queue rather than replacing the single-item dropdown selection.
- Store button processes all queued items in one confirmed, sequential native RED transfer batch.
- Show selected queue items, count, remove-item controls and Clear queue button. Re-dropping an already queued item does not duplicate it.
- Selecting a single item in the dropdown switches back to single-item mode.
- Preflight all queued item IDs before the first transfer; keep existing recovery and abort-on-first-failure behavior.
- No modifications to `native-transfer.js`, preset data, Stash link flags or token-artwork logic.
- **Live Foundry validation still required for multi-drop UI.** One-item upgraded weapon native Store/Retrieve was reported working in v0.2.1.

# Changelog

## v0.2.1 Beta (2026-10-30)
- Filter linked-storage selection to accessible native RED Container Actors only.
- Add multi-select Batch Store and Batch Retrieve in Equipment Dock (sequential, stops on first error).
- Extend native transaction journal with destination item ID snapshot before each transfer.
- Make recovery show diagnostic details of the transaction and created documents; never automatically remove a malformed weapon copy.
- Improve installed-item cross-reference errors by naming the other item that refers to the installed component.
- Prevent incorrectly clearing a prepared transaction if new destination documents were created but no UID copy exists.
- Preserve named presets, artwork, prior version's safe-transfer restrictions and all existing data flags.
- **Known limitation:** The underlying installed-item duplication/cross-reference issue seen in actual Foundry has not been fixed or validated; tests remain laboratory-only.

# Changelog

## 0.2.0-beta — Native RED Stash conversion

- Replaced Item Piles Vault + sealed wrapper functionality with RED-native Container Actor storage.
- Removed Item Piles module dependency, bridge listener, and transfer-guard registrations.
- Integrated native RED 0.92.4 installed-item tree serialization and destination construction, modelled on CPRActorSheet item drops.
- Added transaction journaling, verification, and guarded recovery for single-item Actor-to-Actor transfers.
- Added Stash selector, Open Stash, individual Store/Retrieve equipment dock; preserved preset tiles, selected preset, compact Crew HQ-style UI and token/portrait art.
- Preserved `world.cprLoadoutsV1` and `world.cprLoadoutUID`; linked Stash uses a NEW `world.cprLoadoutStashId` flag.
- Added overwrite protection for known items still stored in linked Stash.
- Preserved previous v0.1.4 ZIP in distribution as recoverable backup.

Runtime status: **not yet tested in a live Foundry world**. JS syntax and isolated mock tests passed.
