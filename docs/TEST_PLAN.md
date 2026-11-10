## v0.2.3 — RAVEN//OS presentation regression checklist
1. Confirm the Loadout window opens on Foundry 12.343 and shows the RAVEN//OS amber header; RAVEN Interface Core enabled and disabled should both show a usable interface.
2. Verify selected presets remain highlighted and selected after a refresh, and the disclosure button still expands/collapses.
3. Confirm the Native RED Stash picker, Link, Open Stash, Drop Queue, Clear Queue, Store, Retrieve, and Batch Store/Retrieve controls remain visible and clickable.
4. Confirm Preset Editor (new/overwrite/rename/delete), Artwork (capture/browse/save/clear), Apply (preview/apply), and Inspect Recovery buttons remain accessible and correctly labelled.
5. Test a failed native transfer journal with disposable LAB gear; red Recovery badge and warning must remain legible. Do not clear any production journal automatically.
6. Test smaller window widths, keyboard focus, and user reduced-motion preferences. Ensure CSS does not affect other Foundry dialogs or Paul's modules.
7. Only after UI checks pass, run the original v0.2.2 native transfer acceptance tests below on disposable actors (not live characters).

## v0.2.2 — equipment dock multi-drop acceptance test
1. Use a fresh disposable LAB Character with two *plain* weapons and an empty native RED Stash.
2. Open Equipment Dock. Drag weapon A onto the drop zone; verify **1 queued** appears. Drag weapon B; verify **2 queued** and **both names**.
3. Drag weapon B again; verify queue remains **2** (not duplicated).
4. Remove weapon A using its X; verify only weapon B remains. Clear queue; verify Store button returns to single-item mode.
5. Drag A and B again and click **Store 2 queued items**. Verify the confirmation names both. Confirm, then verify exactly two originals are absent and the Stash has exactly those two items.
6. Retrieve both with existing **Batch Retrieve** checkboxes. Verify original items restored exactly once.
7. Test a loaded, upgraded SMG combined with one ordinary weapon. Confirm its upgrades and loaded magazine survive.
8. Select an item in the single dropdown after queueing two; confirm queue clears and only the selected single item is offered for storage.
9. If any transfer errors, stop and use Inspect Recovery; do not repeat before inspecting.

## v0.2.1 Focused test sequence
1. On disposable LAB actors, verify the linked storage dropdown contains only native RED Container Actors.
2. If a legacy v0.2.0 transaction is locked, click Inspect Recovery. Confirm it shows source and destination but does **not** offer automatic deletion for invalid installed links. For clean testing recreate disposable LAB actors; don't clear a live PC lock.
3. Create a clean character and RED Stash. Test a **plain** weapon round trip before anything upgraded.
4. Test one upgraded SMG with an empty destination, inspect its installed child IDs before and after.
5. Only after an upgraded one-item round trip works, test Batch Store two plain weapons and Batch Retrieve. Verify counts and states.
6. Test abort-on-error: a deliberately conflicting named weapon in destination should stop the batch before later items move. Inspect inventories; avoid destructive test on a live PC.
7. Try switching Casual / Street Combat only once the upgraded weapon round trip passes.

# v0.2 native RED Stash stability test — disposable LAB Actors only

## Stage 0 — verify storage

- Confirm `[LAB] Character` is Character and linked `[LAB] Native Stash` is Actor type **container** (not Item Piles Vault).
- Place a **linked** Container token on a storage scene and configure it as **Stash** via native RED sheet. Owner permission for character + stash.
- Confirm **Open Stash** launches the native RED inventory, not the Item Piles grid/shop UI.

## Stage 1 — no-upgrade round trip

- Give LAB character an ordinary crowbar. **Equipment Dock → Store**. Confirm exactly one appears in RED Stash and none on character.
- **Retrieve**. Confirm it returns once and Stash loses its copy; no extra items.

## Stage 2 — modified weapon

- Give LAB character a *disposable* Heavy SMG + Silencer + Smartgun Link, and 17 rounds in its magazine. Note ammo variety and weapon properties.
- Save **Combat**. Store using Equipment Dock. Open RED Stash; verify weapon and upgrades appear correctly nested.
- Retrieve using dock. Verify attachments, 17 rounds and ammo variety, then repeat twice.
- If a transfer errors, **stop** and use **Inspect Recovery**. Never click Store/Retrieve twice after an error.

## Stage 3 — presets

- Save **Casual** excluding weapons; choose Full scope. Set Combat with weapon equipped.
- Apply Casual with **Retrieve & deposit**; verify SMG moves to stash and no orphan upgrades are left.
- Apply Combat; verify SMG is restored and equipped. Do three round trips before ten-cycle stress testing.
- Test Equip Only mode; verify no change in Stash inventory.
- Close/reopen UI and confirm selected preset remains selected.

## Stage 4 — armor, clothing, and artwork

- Test upgraded armor with reduced SP and tracked state (be ready to stop if RED reacts unexpectedly); then upgraded clothing with effects.
- Test token + portrait per preset; confirm scene token behavior and no errors while moving.

## Stage 5 — player account and stress

- Repeat one modified weapon round-trip as non-GM owner of both Actors; RED Container player **Take** action may differ from GM drag behavior.
- Only after independent tests pass: ten alternating Casual/Combat cycles, refresh, then one additional round-trip.

## Passing criterion

No missing/duplicate root items, damaged upgrades, altered magazine or SP, orphaned references, unsafe cleanup, incorrect preset states, or lost data on reload. If anything fails, retain both Actors and the native transfer journal for diagnosis.
