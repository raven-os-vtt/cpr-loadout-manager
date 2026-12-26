# RAVEN//OS — Loadout Manager: details

**Foundry V13 (13.351) + `cyberpunk-red-core` 0.93.2** (target). Also runs on V12.343 + RED 0.92.4. Any other version is locked out until verified. Uses native RED Container actors (Stashes). **Item Piles is not used.**

A paper-doll Loadout window: pick a loadout, press **GEAR UP**, and the module pulls that gear out of your linked Stashes, puts it on the right way (Equipped / Carried / Concealed), and swaps your portrait and token.

## What it does
Built on Foundry's ApplicationV2. The window updates in place and refreshes live when gear changes on the sheet. Transfers go through a journaled engine, so an interrupted move can be reviewed and finished.

- **Paper-doll layout:** weapons on the left; your loadout art in the middle; Head / Face / Upper body / Lower body / Accessories slots on the right (2 jewelry slots).
- **Loadouts as tabs** with a readiness dot (everything on you / something in a Stash / something not found). Duplicate, rename in place, delete with confirm.
- **Easy editing:** press EDIT MODE, click a slot and pick from everything on you or in any linked Stash. Or drag gear from the sheet onto the picture. Outside Edit mode, **SAVE WHAT'S ON** makes the loadout what the character has on now, with Undo.
- **Gear up preview:** shows what comes from a Stash, what gets drawn, put on, put away or taken off, what could not be found, the load afterwards, and each item not in the loadout with its own **Keep / Store** switch (remembered per item).
- **Several Stashes** per character (Apartment, Car Trunk…). Gear up finds each item in whichever Stash holds it.
- **Concealment:** Carried weapons can be Concealed or Visible; Equipped = in hand = visible; non-concealable weapons say so. Gear up applies it.
- **Supplies:** track ammo, grenades, meds, etc. with a target count (have / target, − / + right on the panel). **Restock** tops up from a Stash and says what's still short; **Put back** returns surplus and picked-up ammo (asks first). Gear up can restock tracked supplies automatically; it never touches ammo you don't track.
- **Art:** per-loadout portrait + token, changed from the main view: double-click the picture or the round token to upload, or use the ⋮ button (or a right-click) to upload, use a link, browse the server (if you have file-browser rights), take the current one, or remove it. A new picture only changes what GEAR UP puts on. **Saving without a GM:** give Players "Upload New Files" under Configure Settings → Configure Permissions; without it a GM has to be online. Links need neither. Per-loadout "Swap art on GEAR UP".
- **Weight and bags (optional):** with RAVEN//OS Go-Bag active, the top bar shows LOAD current / capacity from Go-Bag, the preview estimates load after gearing up (over capacity only warns), the Inventory panel lists each bag and what's in it (with Take out), and bags move with their contents.
- **Player Gear (GM):** one slim line per player character (loadout, in hand, armor SP, load, styles; problems in light red), the rest on a click. Tile on the RAVEN//OS console's Home, macro `Open_Player_Gear`, or `api.playerGear()`. With the world macro "Style Checker": its verdict on each line and a button that opens it.
- **Works with RAVEN//OS Fixer:** goods held for a deal are never saved into a loadout or moved by GEAR UP.
- **Recovery:** if a transfer or supply move is interrupted, a red banner pauses everything until you Review it.

## Install
In Foundry: **Add-on Modules → Install Module**, paste the manifest URL, then enable the module in your world:

```
https://github.com/raven-os-vtt/cpr-loadout-manager/releases/latest/download/module.json
```

**Coming from 0.2.x (pre-release builds):** the first time each character's Loadout window opens, its 0.2.x loadouts are copied into the current format (`cprLoadoutsV5`). The 0.2.x data (`cprLoadoutsV1`, `cprLoadoutStashId`) is left untouched.

## Data
Actor flags (scope `world`):
- `cprLoadoutsV5`: loadouts.
- `cprLoadoutStashIds`: linked Stashes.
- `cprLoadoutPrefs`: selected loadout, Keep/Store memory, last Stash, restock on/off.
- `cprLoadoutNativeTransferV1` / `cprLoadoutSupplyTxV1`: transfer journals.

Item flag `cprLoadoutUID` = stable item identity across moves. Uploaded art goes to `cpr-loadouts/` (setting): straight in it when the player may upload, in `<actorId>/` when a GM's client saves it.

## Versions
- Verified pairs: Foundry 12 + RED 0.92.4, Foundry 13 + RED 0.93.2. The RED item fields this module reads are identical in both; the one difference (RED 0.93 moved the install tree to `flags['cyberpunk-red-core'].cprInstallTree`) is handled in `native-transfer.js` and `supplies.js`, same fix as 0.2.3-beta.v13.2.
- V13 sheets are ApplicationV2: the "Loadout" entry is in the sheet's header menu (⋮). V12 sheets get a header button.
- Next version bump (e.g. RED 0.94 / V14): every RED field, version check and Foundry API shim is in `scripts/adapter.js`. Update `SUPPORTED`, re-check the fields, bump `module.json`, run the TEST_PLAN.

## Tests
`node --test tests/model.test.mjs` runs the pure-logic tests (planning, supplies, migration, slot editing).
