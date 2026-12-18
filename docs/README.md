# Cyberpunk RED — Loadout & Equipment Manager 0.3.0

**Foundry V13 (13.351) + `cyberpunk-red-core` 0.93.2** (target). Also runs on V12.343 + RED 0.92.4. Any other version is locked out until verified. Uses native RED Container actors (Stashes). **Item Piles is not used.**

A paper-doll Loadout window: pick a loadout, press **GEAR UP**, and the module pulls that gear out of your linked Stashes, puts it on the right way (Equipped / Carried / Concealed), and swaps your portrait and token.

## What's new since 0.2.3
Rebuilt from scratch on Foundry's ApplicationV2. The window updates in place and refreshes live when gear changes on the sheet. The transfer engine is the same journaled engine as 0.2.x.

- **Paper-doll layout:** weapons on the left; your loadout art in the middle; Head / Face / Upper body / Lower body / Accessories slots on the right (2 jewelry slots).
- **Loadouts as tabs** with a readiness dot (Ready / in a Stash / missing). Duplicate, rename in place, delete with confirm.
- **Easy editing:** press Edit, click a slot and pick from everything on you or in any linked Stash. Or drag gear from the sheet onto the figure. "Copy what I have on" is still there.
- **Gear up preview:** shows what will be retrieved, what's missing, the load afterwards, and each item not in the loadout with its own **Keep / Store** switch (remembered per item).
- **Several Stashes** per character (Apartment, Car Trunk…). Gear up finds each item in whichever Stash holds it.
- **Concealment:** Carried weapons can be Concealed or Visible; Equipped = in hand = visible; non-concealable weapons say so. Gear up applies it.
- **Supplies:** track ammo, grenades, meds, etc. with a target count (have / target, − / + right on the panel). **Restock** tops up from a Stash and says what's still short; **Unload** sends back surplus and picked-up ammo (asks first). Gear up can restock tracked supplies automatically; it never touches ammo you don't track.
- **Art:** per-loadout portrait + token, by **Upload…** (the GM's client saves it; players need no upload rights), **Link…** (paste an image URL) or **Browse…** (if you have file-browser rights). Per-loadout "Swap art on gear up".
- **Weight (optional):** with MMuton's Cyberpunk RED Weight System active, the top bar shows LOAD current / capacity from that module, and the preview estimates load after gearing up. Over capacity only warns.
- **Locked in combat:** the window greys out and unlocks by itself when the fight ends.
- **Recovery:** if a transfer or supply move is interrupted, a red banner pauses everything until you Review it.

## Install
1. Back up the world and the current `Data/modules/cpr-loadout-manager` folder.
2. With the world shut down, **replace** (don't merge) `Data/modules/cpr-loadout-manager` with the folder from the zip.
3. Start the world; refresh every client.
4. First open per character copies its 0.2.x loadouts into the new format (`cprLoadoutsV5`). The 0.2.x data (`cprLoadoutsV1`, `cprLoadoutStashId`) is left untouched.

**Rollback:** put the 0.2.3 folder back. Its data was never changed, so it carries on where it was (0.3.0 edits aren't visible to it).

## Data
Actor flags (scope `world`):
- `cprLoadoutsV5`: loadouts.
- `cprLoadoutStashIds`: linked Stashes.
- `cprLoadoutPrefs`: selected loadout, Keep/Store memory, last Stash, restock on/off.
- `cprLoadoutNativeTransferV1` / `cprLoadoutSupplyTxV1`: transfer journals.

Item flag `cprLoadoutUID` = stable item identity across moves. Uploaded art goes to `cpr-loadouts/<actorId>/` (setting).

## Versions
- Verified pairs: Foundry 12 + RED 0.92.4, Foundry 13 + RED 0.93.2. The RED item fields this module reads are identical in both; the one difference (RED 0.93 moved the install tree to `flags['cyberpunk-red-core'].cprInstallTree`) is handled in `native-transfer.js` and `supplies.js`, same fix as 0.2.3-beta.v13.2.
- V13 sheets are ApplicationV2: the "Loadout" entry is in the sheet's header menu (⋮). V12 sheets get a header button.
- Next version bump (e.g. RED 0.94 / V14): every RED field, version check and Foundry API shim is in `scripts/adapter.js`. Update `SUPPORTED`, re-check the fields, bump `module.json`, run the TEST_PLAN.
- MMuton's weight module is V12-only for now, so on V13 the LOAD bar stays hidden until it has a V13 version (fork agreed).

## Tests
`node --test tests/model.test.mjs` runs the pure-logic tests (planning, supplies, migration, slot editing).
