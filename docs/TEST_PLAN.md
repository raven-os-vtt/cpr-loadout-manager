# 0.3.0 live test plan

Run on the **V13 test install** (`C:\FoundryV13Test`, http://localhost:30013), never on Paul's server first. Install 0.3.0 over the patched 0.2.3-beta.v13.2 there (keep a copy of that folder to roll back). Optionally repeat on the V12 mirror's `cpr-test` world. Use a throwaway character ("LAB Rook") and two throwaway Container actors set to Stash mode ("LAB Apartment", "LAB Trunk"), with linked tokens. Test as GM first, then as a Player who owns the character and both Stashes.

## 1. Install and migrate
- [ ] Replace the module folder, reload. Console shows `[cpr-loadout-manager] 0.3.0 ready`.
- [ ] Give LAB Rook a 0.2.3 preset first (or copy one from a backup), then open Loadout. The status line says the loadouts were copied; the old preset's items and art show up.
- [ ] `game.modules.get('cpr-loadout-manager').api.inspect('<actorId>')` shows `migrationPending: false`.

## 2. Window
- [ ] V13: "Loadout" is in the RED sheet's header menu (⋮). (V12: header button.) The window opens, resizes, and doesn't close/reopen when you click things.
- [ ] Equip/unequip something on the RED sheet: the window updates by itself.
- [ ] (Until 0.3.16) Start a combat: the LOCKED overlay appears. From 0.4.0 there is no combat lock.

## 3. Editing
- [ ] Edit → click each slot → the picker lists matching gear from Rook and both Stashes. Pick, clear, Cancel.
- [ ] Drag a jacket from the RED sheet onto the figure in Edit mode: it lands in Jacket.
- [ ] + Add weapon; → Carried / Equip; × remove; Concealed toggle only works on Carried, concealable weapons.
- [ ] Rename, Duplicate, Delete (with confirm). Gear is never touched.

## 4. Gear up (core)
- [ ] Put a modded weapon (with an attachment and loaded ammo) and a helmet in LAB Apartment, include them in a loadout, press GEAR UP. The preview lists both. Confirm.
- [ ] They arrive Equipped as saved; the attachment and loaded ammo survive; nothing is duplicated in the Stash.
- [ ] Items not in the loadout: try Keep on one and Store on another. Kept Equipped items drop to Carried; stored ones land in the chosen Stash. The choice is remembered next time.
- [ ] A loadout item that exists nowhere shows "missing" and is skipped with a warning.
- [ ] Equip only: nothing moves; Stash items are listed as skipped.
- [ ] Art: portrait and token change, including the token on the scene.

## 5. Supplies
- [ ] Track loose Heavy Pistol ammo (Track button), set the target with + / −, Restock from LAB Apartment. Exact counts move; the stack loaded in the pistol is untouched.
- [ ] Set a target higher than the Stash holds: Restock moves what's there and says what's short.
- [ ] Pick up some shotgun shells (untracked): Unload asks first, then sends them back. Gear up with "Restock" ticked doesn't touch them.
- [ ] Close the RED sheet and repeat once with it open: counts are the same (no surprise merging).

## 6. Recovery
- [ ] During a multi-item gear up, reload the browser mid-way. On reopening, the red banner appears; Review offers the safe step; after it, both inventories are right.

## 7. Player
- [ ] As the Player: everything above works on their own character and Stashes.
- [ ] Upload art as the Player with the GM online: the file appears in `cpr-loadouts/<actorId>/` and the loadout uses it. With no GM online: a clear message suggests Link instead.
- [ ] Link… with an https image works; a `javascript:` link is refused.

## 8. Weight (optional)
- [ ] With MMuton's weight module active: the LOAD bar matches its Gear-tab bar; the preview shows "Load after"; going over only warns. Turn the module off: the readout disappears, nothing breaks.

## 9. 0.3.1 additions
- [ ] Right-click a character token: the HUD shows a vest button; it opens the Loadout window. Not shown on non-character tokens.
- [ ] Right-click the helmet slot: Unequip · keep Carried → the sheet shows Carried; the top bar says `WEARING … · 1 change`. The loadout still lists it as Equipped.
- [ ] Right-click → Store in LAB Apartment, then right-click → Get from LAB Apartment and equip. Count items on both actors before and after: unchanged.
- [ ] Swap for… a second helmet from a Stash: it's fetched and equipped; the old one becomes Carried.
- [ ] Loadout section: Change in loadout…, Set Carried in loadout, Remove from loadout change only the saved plan (no items move).
- [ ] Edit → + Add gear: add an Agent and a radio from a Stash. Gear up fetches the radio; a flashlight on the character isn't offered for storing.
- [ ] A stack of gear (e.g. 4 flares) isn't offered as loadout gear and can't be moved by the engine.
- [ ] Inventory panel lists what isn't shown above; tracked supplies and loadout items aren't repeated.
- [ ] STASH panel: ★ changes the default (the Supplies dropdown follows); + Link and × work; unlinking moves nothing.
- [ ] Supplies: × untracks without moving anything; − is disabled at 1.
- [ ] Edit mode with a long weapon list: the left column scrolls, the footer stays tidy.

## 10. 0.3.2 live view
- [ ] With the RED sheet open next to the window: right-click a carried weapon → Draw. It moves to Weapons · equipped in the window at once, with `→ Carried on gear up` if the loadout has it Carried. It feels quick (no multi-second wait).
- [ ] Unequip the Agent on the sheet: it leaves Worn gear and shows in Inventory. `+ Add from inventory` puts it back on.
- [ ] Select another loadout tab: the yellow notes and dashed rows show what gear up would change; the caption counts them. Gear up: the notes disappear and the caption says it matches.
- [ ] Edit shows the saved plan; Done returns to the live view.
- [ ] STASH → + Link lists only Stash-type containers the character's player owns.
- [ ] Supplies and Inventory fold open and closed.

## 11. 0.3.3
- [ ] Inventory → Owned: `Carry` on one item, then `Carry all`. The sheet shows them Carried; amounts don't change.
- [ ] Right-click a drug stack in Inventory: Open item sheet and Carry only.
- [ ] With a few yellow notes showing, press SET LOADOUT: caption says it matches; the shield (or any carried extra) is now in the loadout; nothing moved. Undo puts the loadout back.
- [ ] Right-click a loadout tab: Rename, Duplicate, Delete (asks first) all work; no gear moves.

## 12. 0.3.4 token quick swap
- [ ] Right-click Ivars's token, hover the vest: the list shows his loadouts with art; the worn one has a check.
- [ ] Pick a loadout whose leftovers you've chosen Keep/Store for before: it gears up without opening the window; counts on Ivars and the Stash add up; the notice says what moved.
- [ ] Pick one with a new leftover item: the window opens on that loadout with the preview, nothing has moved yet.
- [ ] Click the vest itself: the window opens. From 0.4.0 it also works in combat.
- [ ] As a player (Peon Claude, owning a test character): the hover list works for their own token only.

## 13. 0.3.5 Go-Bag
Record item counts on the character and the Stash before and after every step (bag contents included).
- [ ] LOAD bar matches Go-Bag's own number on the sheet.
- [ ] Inventory: each bag shows load / capacity and its contents; packed items aren't listed elsewhere in Inventory.
- [ ] Gear up a loadout without the jacket: the jacket goes to the Stash with its pockets' contents still inside; a loadout item packed in it comes out first and stays; the preview lists both; the load estimate matches the bar after.
- [ ] Gear up a loadout with the jacket and a packed item: the jacket comes back with its contents; the packed item isn't fetched on its own ("Inside a bag").
- [ ] A packed item not in the loadout stays in its bag at gear up (not offered for storing).
- [ ] Right-click Store a backpack with things in it, then Stash tab: tick the backpack and one item inside, Retrieve: the backpack arrives once with everything inside.
- [ ] Take out (button and right-click) on a packed item: it leaves the bag, Carried.
- [ ] "Copy what … has on" leaves packed items out of the loadout.
- [ ] With the RED sheet open, gear up: it takes about a second and the sheet redraws once at the end.
- [ ] As Peon Claude owning the character and Stash: open from the sheet header, Take out, Store, Get and equip, gear up both ways.

## 14. 0.3.6 round 12
- [ ] A weapon or item set to Owned on the sheet shows as Carried in the window; no Owned group, no Carry buttons.
- [ ] Fold Weapons · carried, Supplies, Bags and Inventory one by one: each stays in place under the one above.
- [ ] Bags lists every bag on the character (clothing only with something in it), with contents and Take out; bags aren't repeated in Inventory.
- [ ] STASH → "Move items between … and a Stash →" opens the transfer view; "← Back to loadout" returns.
- [ ] Worn gear shows as cards, three across; right-click works on them.
- [ ] Right-click a carried weapon → Store in a Stash ▸ lists the linked Stashes; pick one: it moves (counts checked).
- [ ] Right-click an equipped item → Unequip · put in bag ▸ lists bags; one that can't take it says why; pick one that fits: it's packed and no longer Equipped.
- [ ] Right-click a stack (drug) → Put in bag ▸ works; right-click a packed item → Move to another bag ▸ works.
- [ ] Item icons show; the client setting turns them off.
- [ ] As Peon Claude: the same menus and Bags section work on their own character.

## 15. 0.3.7
- [ ] Store an empty bag in a Stash that already has an item of the same name (e.g. a Carryall stack): it moves, and doesn't merge into the stack (counts and amounts checked).
- [ ] Store an ordinary item into a Stash that has one of the same name: refused with the plain message; nothing moved.
- [ ] Right-click a packed weapon in Bags → Draw · Equip: it leaves the bag and is Equipped; a packed gear item → Equip.
- [ ] Scroll the left column down, right-click a row: the column stays where it was.
- [ ] Fold a bag: its contents hide and the row says how many are inside; unfold brings them back; Bags · N still counts it.

## 16. 0.3.8
- [ ] Store a weapon into a Stash that already has one of the same name: it arrives as its own item (two of them), nothing merged; Get it back: same.
- [ ] Store a single gear item (amount 1) into a Stash holding a stack of the same name: separate item, the stack's amount unchanged.
- [ ] Gear up and Store all work with same-name items on both sides (counts checked).
- [ ] Stash things are amber (button, panel, menu lines, transfer view, notes); bags are cyan.


## 17. 0.3.16
- [ ] A loadout with only missing items: top bar "n not found", under the picture "Nothing to change. n not found.", preview "Nothing to change."
- [ ] Draw a weapon the loadout has Carried: "1 different, n not found", yellow "Will be put away", preview "Put away (1): <weapon>".
- [ ] A missing item in a slot says "Not found: <name>" in full, light red, on two lines if needed; its tooltip and ⋮ menu say it could not be located; the menu has no "Save as Carried".
- [ ] A carried weapon outside the loadout: "Not in this loadout. GEAR UP asks."; the preview asks Keep or store.
- [ ] Double-click the big picture and the round one: a file dialog; ⋮ and right-click: upload, link, browse, current, remove. The character's portrait and token stay the same until GEAR UP.
- [ ] As a player with "Upload New Files" and no GM online: the upload saves. Without the permission: a plain message; a link works. With a GM online: the upload saves through the GM.
- [ ] In the console: no LOADOUT// lettering; notes and names aren't cut off.

## 18. 0.4.0
- [ ] Two guns loaded from one stack, rounds left: store one, get it back, both ways. Rounds in the stack, both magazines and item counts don't change; the other gun stays loaded.
- [ ] The same with an empty stack (×0): the stack stays while another gun is loaded from it.
- [ ] Bars: GEAR UP · SAVE WHAT'S ON · EDIT MODE · DUPLICATE, and DONE EDITING · DELETE.
- [ ] Camera button: Portrait and Token in one menu. Right-click on one picture shows only that one. Double-click still uploads.
- [ ] Hover over every button and over the yellow and red notes: they say what they mean.
- [ ] In a started combat: GEAR UP and Equip work.
- [ ] GM: Crew gear from the console tile, the macro and `api.crewGear()`; every character once; a change on a character shows by itself; a click on a row opens their window. A player can't open it.
- [ ] Style check: runs for the character of that row without a selected token; gone with the setting off, or without the macro.

## 19. 0.4.1
- [ ] GM: the tile, the window title and the setting say Player Gear. One line per character, headings stay on top while scrolling; overloaded and missing armor are light red.
- [ ] A click on a line unfolds weapons, clothing, bags and the two buttons; a second click folds it; a change on the character keeps it unfolded.
- [ ] With the Style Checker macro: a rating on each line without any window opening; unfolded: threat level, fits in, out of place. Change a worn piece of clothing: the rating follows. Setting off or no macro: none of it shows.
- [ ] An item with the Fixer's mark (`flags.raven-os-fixer.hold`) on the character: + New loadout and SAVE WHAT'S ON leave it out; GEAR UP doesn't list it under Keep or store and leaves it as it is; its row says "Held for a deal. GEAR UP leaves it."; a held ammo stack is not in Supplies and Put back leaves it.
