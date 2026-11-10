## v0.2.3-beta — RAVEN//OS visual build (2026-10-31)

This release is a **visual-only restyle of v0.2.2 Native RED Stash Beta**, not a native transfer bug fix. The existing source files `scripts/native-transfer.js`, `scripts/art.js`, and the v0.2.2 transfer tests are unchanged. Do not use unverified native transfer operations on live PCs merely because the interface has changed.

**New interface:** RAVEN//OS amber armory header, live equipment status readouts, angular panels, selected loadout illumination, cyan Stash equipment dock, red recovery warnings, subtle entrance/pulse animations, and reduced-motion support. Styling is scoped to `.cprlm.raven-ui` and loaded from `styles/raven-loadout.css` after the existing stylesheet. The module reuses the `raven-ui` / `rv-*` theme vocabulary from RAVEN//OS Interface Core 0.1.0. Core is **recommended, not required**: the Loadout Manager includes its own fallback skin to avoid an unstyled window if Core is disabled. It does not restyle any other Foundry interface.

**Installation:**

1. Back up your entire Foundry world and the installed `Data/modules/cpr-loadout-manager` folder. The provided release also includes an untouched `BACKUP_v0_2_2_NATIVE_STASH_BETA.zip` from the upload.
2. Close/disable the world or arrange with your host before replacing module files. Upload only the `cpr-loadout-manager/` folder in this archive to `Data/modules/`, **replacing**, not merging with, the previous directory.
3. If desired, install and enable `raven-os-interface-core` v0.1.0 separately for the shared styling system. This Loadout Manager will still have its own RAVEN skin without it.
4. Have the host restart if module metadata is cached. Refresh Foundry clients after enabling/updating the module.
5. Open a disposable LAB Character and use the sheet's **Loadout** header button. Check the UI and the selected preset; do not begin with live equipment transfers.
6. Re-run the v0.2.2 test plan on disposable LAB Character and native RED Stash Actors. Inspect Recovery if an existing journal is blocking an operation; do not clear journal flags manually.

**Rollback:** Keep the current world data intact. Replace the module folder with the untouched v0.2.2 source archive after disabling the module/world, then refresh. No actor flags, data schema, or settings were intentionally changed in this visual release.

## v0.2.2 — multi-drop queue
The equipment dock now accepts consecutive weapon, armor or clothing drops from the linked character sheet. Each item is added to a **visible queue** (with remove and clear controls). The same main **Store** button changes to **Store N queued items**; review the confirmation before the transfers start. Items move sequentially, not atomically: earlier successful moves remain if a later one fails. The separate Batch Store / Retrieve checkbox feature still works. If you use the single-item dropdown, the pending drag-drop queue is cleared to avoid accidental extra transfers. No changes to the RED-native transfer engine.

## v0.2.1 Beta — Important safety note
The v0.2.0 live test revealed a RED installed-item verification failure involving Heavy Pistol (Junk). This release improves diagnostics and recovery safeguards but does **not** claim to fix RED-native copied upgrades. Do not run on live PC equipment. The existing v0.2.0 unfinished journal continues to block the actor. If Recovery says manual review is required, recreate the disposable LAB character/stash; do not clear flags blindly on a live actor. Batch mode is one-by-one verification, not an atomic all-or-nothing transfer.

# Cyberpunk RED — Loadout & Equipment Manager v0.2.0 BETA

**Foundry VTT 12.343 · `cyberpunk-red-core` v0.92.4**. Item Piles is **not required** and is **not used** by this module.

## What changed

Version 0.2 replaces the previous Item Piles Vault / sealed-wrapper approach with native RED Container Actors (Stash). No sealed wrappers, automatic unsealing, vault migration, or Item Piles hooks remain. Existing `world.cprLoadoutsV1` named presets, `world.cprLoadoutUID` equipment IDs, and per-preset token/portrait art are retained. The selected preset stays selected in the UI.

**Important**: v0.2 stores its linked Stash ID in **`world.cprLoadoutStashId`**. The old `world.cprLoadoutLockerId` points to an Item Piles Vault and is deliberately NOT migrated automatically. Link a fresh native RED Container Actor in the Footlocker panel. Old sealed wrapper gear cannot be transferred; do not attempt to use old vault contents with this release.

## Installation

1. Back up your **Foundry world**, not merely your Actor export.
2. Close the world. Save the existing `Data/modules/cpr-loadout-manager` folder as a recoverable copy.
3. **Replace** the existing folder with the `cpr-loadout-manager` folder from this ZIP; don't merge folders (old `bridge.js` / `guard.js` must not remain on disk).
4. Disable any standalone **CPR Sealed Vault Bridge** and old related experimental modules.
5. Start Foundry and enable **Cyberpunk RED — Loadout & Equipment Manager**. Refresh client pages.
6. Create a disposable native RED **Container Actor** called e.g. `[LAB] Native Stash`; assign character owner permission to its test player. Configure its mode as **Stash** from a scene-placed token, as the RED system requires. Use a **linked token** so the Stash sheet and module reference the same world Actor inventory.
7. Open `[LAB] Character` and click **Loadout**. In **Native RED Stash**, select the new Container Actor and click **Link**.
8. Run the single-item test plan below before applying complete loadouts.

You may leave the Item Piles module enabled for **unrelated** scenes/loot; it is no longer a dependency here. Avoid marking the personal RED Stash as an Item Piles pile/vault. When testing native transfers, use the **RED character/Container sheets** or this manager, not an Item Piles window.

## Intended workflow

- Save `Street Combat` with your modified Heavy SMG, armor, etc.
- Save `Casual` with **Save without weapons** checked.
- Use **Retrieve & deposit (RED Stash)** when applying presets; the module moves items between the Character Actor and linked Container Actor via RED's native item construction/deletion path.
- Use **Equipment Dock** to move individual weapons and armor independently of presets. You can drag an item from the RED character sheet onto the dock to **select** it; click **Store** to confirm the move. You may also use the RED Container sheet's native actions directly.
- Use **Equip only** to change Equipped/Carried states without moving inventory.
- Use **Open Stash** to open the linked RED Container sheet.
- Existing artwork assignments continue to update portrait, prototype token, and scene token with optional Token Variant Art.

## Transfer safety

The code follows the operations in RED 0.92.4's `_cprOnItemDrop` and `createEmbeddedDocuments`: serialize installed items using `createInstalledObjectData()` and `flags.cprInstallTree`, create on destination with `{createInstalled:true}`, validate identity/magazine/SP/installed upgrade summary, then delete the original with `{unloadAmmo:false,deleteInstalled:true}` and the appropriate installed-item IDs. **This is a programmatic implementation patterned on RED source, not literally synthetic drag/drop events.**

Each transfer creates a per-character journal under `world.cprLoadoutNativeTransferV1`. If creation/deletion/verification fails, future transfers are blocked until Recovery is inspected. The recovery UI only clears a journal after verifying the destination, or removes a verified duplicate destination while the original remains intact. Unknown/ambiguous states require manual review.

**Known beta limitations**

- No simulated Foundry test substitutes for actual v12 runtime testing; always use disposable actors initially.
- This beta handles standalone root weapons, armor, and individual (unstacked) clothing. It deliberately does not move ammo stacks, cyberware, vehicles, arbitrary gear, or old sealed wrappers through its equipment dock.
- Presets record the character's currently present equipment. Don't overwrite a combat preset while that preset's equipment is still in the Stash; the UI blocks known cases.
- Player needs Owner permission on **both** Character and Stash Actor. No GM socket proxy. Don't run concurrent transfers from multiple clients.
- Overlapping items with the same name and type at destination are blocked to avoid stacking or ambiguous restoration.
- Source ammo stack amounts are preserved; RED's native transfer convention creates zero-quantity installed ammo references for loaded weapons.
- Loadout application is **sequential, not atomic**. If a later item fails, earlier successfully transferred items remain moved. Inspect both inventories and Recovery, then decide whether to retry.
- Container **configuration** is handled by RED's native token Stash UI, not by this module. Use linked tokens, not unlinked synthetic copies, for reliable inventory identity.
- Features beyond simple RED-native transfers (especially complex nesting, tracked armor, Active Effects with system-specific derived behavior, player permissions and Token Variant Art integration) need real-world verification.

## Official code references examined

- `CPRActorSheet._cprOnItemDrop`: https://gitlab.com/cyberpunk-red-team/fvtt-cyberpunk-red-core/-/blob/v0.92.4/src/modules/actor/sheet/cpr-actor-sheet.js
- `CPRActor.createEmbeddedDocuments` / `.deleteEmbeddedDocuments`: https://gitlab.com/cyberpunk-red-team/fvtt-cyberpunk-red-core/-/blob/v0.92.4/src/modules/actor/cpr-actor.js
- `cpr-container.js` `createInstalledObjectData` and `createInstalledItemsOnActor`: https://gitlab.com/cyberpunk-red-team/fvtt-cyberpunk-red-core/-/blob/v0.92.4/src/modules/item/mixins/cpr-container.js
