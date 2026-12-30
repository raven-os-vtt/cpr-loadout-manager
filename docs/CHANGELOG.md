# Changelog

## 0.5.2 (2026-12-30, clean-up; released with everything since 0.4.1)
- Goes with Interface Core 0.26.0, where Deck is the only look. Without Interface Core the module works as before, in its plain look.
- Five functions nothing used are gone.

## 0.5.1 (2026-12-28, Deck polish, branch `deck`, not released)
Deck only.
- More room for the gear in a narrow window: the tip is under **Help**, the bar at the bottom is one row (Duplicate is in the ⋮ of the loadout's tab), and saving is confirmed in a word that goes away by itself.
- Narrow: a link from the weapons to the outfit and slots, and back.
- Before the first loadout there is one New loadout button, not two.

## 0.5.0 (2026-12-28, Deck 04, branch `deck`, not released)
- **Deck look.** For a player whose RAVEN//OS interface is Deck, the Loadout window, Player Gear, the questions it asks and the token's quick list are graphite. Same places, same buttons, same checks. Classic is unchanged.
- On Deck the window folds up when it is narrow (from 380 wide): the picture first, then weapons, supplies and slots in one column, with Gear up in reach at the bottom.
- On Deck the place where a dragged item would land is marked.

## 0.4.1 (2026-12-26): Player Gear, slimmed down
- **"Crew gear" is now "Player Gear"**, and one slim line per character under one row of headings: the loadout they have on, what is in hand, armor SP, load, and the styles they wear. What is wrong is light red: overloaded, no armor, no helmet. A click unfolds the rest: every weapon, clothing by name, bags, and buttons for their Loadout window and the Style Checker.
- **The Style Checker's verdict shows by itself.** With the world macro "Style Checker" present, each line carries its rating, and unfolded: threat level, where the outfit fits in and where it is out of place. The macro itself works it out, as it is; nothing of it is copied. Same setting as before (now "Style check in Player Gear"); without the macro nothing of it shows.
- **Goods a Fixer holds for a deal stay out of loadouts** (RAVEN//OS Fixer marks them "(for <buyer>)"). SAVE WHAT'S ON and + New loadout skip them, GEAR UP doesn't ask about, store or put them away, Supplies leave held stacks alone, and their rows say "Held for a deal. GEAR UP leaves it." They can still be moved by hand.
- For other modules: `api.playerGear()`; `api.crewGear()` still works. The macro file is `macros/Open_Player_Gear.js`.

## 0.4.0 (2026-12-26): crew gear for the GM, no combat lock, and guns that share ammo
- **Fixed: "Installed item Rifle (Basic) is also referenced by…"** Two guns loaded from the same stack of rounds is normal in RED, so it no longer stops a move. A stack that another gun is loaded from is never deleted, also when it is empty. An upgrade that sits in two items at once still stops the move, in plain words.
- **Crew gear (GM):** a small window with one row per player character: the loadout they have on and whether it still matches, weapons in hand and how many are carried, armor SP, load, bags, and clothing with its style. A click opens that character's own window. It opens from a tile on the RAVEN//OS console's Home, from `macros/Open_Crew_Gear.js`, or with `api.crewGear()`.
- **Style check button** in Crew gear: runs the world macro named "Style Checker" for that character, without selecting a token. A world setting turns the button off; without the macro it doesn't show.
- **No lock during combat.** Loadouts can be changed at any time.
- **The bars:** GEAR UP · SAVE WHAT'S ON · EDIT MODE · DUPLICATE. In Edit mode: DONE EDITING · DELETE. "Use what's on now" is gone (SAVE WHAT'S ON does the same, with Undo); Copy is Duplicate again.
- **One camera button on the picture** instead of two ⋮ buttons. Its menu has the portrait and the token. Double-click and right-click still work.
- **Every button says what it does when you hover over it**, and so do the yellow and red notes ("Not in this loadout. GEAR UP asks.").
- The headings in the ⋮ menu are brighter.

## 0.3.16 (2026-12-25): clearer words, and pictures from the main view
- **Every label says what it means** (Lawless's notes and the first play test). A yellow note starts with "Will" and says what GEAR UP will do; what GEAR UP can't do is light red ("Not found", "Exists twice"). The word that matters comes first and is no longer cut off.
- **"3 changes" and "3 missing" were often the same three items.** The top bar now reads "WEARING x · 1 different, 3 not found". The line under the picture says what GEAR UP will do: "GEAR UP changes 1, skips 3 not found", or "Nothing to change. 3 not found."
- **The GEAR UP preview lists what really changes:** Get from a Stash, Draw, Put on, Put away, Take off, Conceal, Make visible. It no longer says "Retrieve (0)", and mentions the pictures only when they will change.
- **SET LOADOUT is now SAVE WHAT'S ON.** Duplicate → Copy, Unload → Put back, Retrieve → Get, Confirm → GEAR UP NOW.
- **⋮ menu:** "Do it now" and "Change the saved loadout" instead of "Now" and "Loadout". "Equip from…" on a weapon is "Equip a different weapon…". A missing item no longer offers "Set Carried in loadout".
- **Items that aren't in the loadout** say "Not in this loadout. GEAR UP asks." A drawn one used to say it would be Carried, while GEAR UP suggests storing it.
- **Change a loadout's pictures from the main view:** double-click the big picture (portrait) or the round one (token) to upload, or use its ⋮ button or a right-click: upload, use a link, browse, use the current one, remove. The character only changes at GEAR UP.
- **Uploading without a GM:** a player with Foundry's "Upload New Files" permission saves straight to the picture folder. A GM's client makes that folder at startup. Without the permission a GM has to be online, as before. Links work for everyone, always.
- The file dialog no longer loses the picture when the window redraws while it is open.
- Notes and slot names may take two lines. The LOADOUT// lettering steps aside inside the RAVEN//OS console, which leaves more room for the tabs. The dots on the tabs have a tooltip.
- Edit: carried weapons show their name again (their place pushed it out of the row).
- Move items to or from a Stash says Carried instead of Owned, as everywhere else.

## 0.3.15 (2026-12-24)
- For other modules: `api.loadouts(actor)`, `api.gearUp(actor, id)` and `api.stashes(actor)`. The RAVEN//OS console uses them for a quick loadout choice and the list of linked containers. Nothing else changed.

## 0.3.14 (2026-12-24)
- For other modules: `api.worn(actor)` gives the loadout a character last geared up in. The RAVEN//OS console shows it. Nothing else changed.

## 0.3.13 (2026-12-24) — first play test with real players
- **Weapon cards show the damage RED really rolls.** Unarmed and Martial Arts follow BODY (they showed the item's printed 1d6); loaded ammo, damage upgrades, role bonuses and active effects count too. Only the number on the card was wrong, never the roll.
- **Lowest and highest damage** under the dice (3d6 → 3–18), before armor and critical injuries.
- **A ⋮ button on every weapon, slot, worn gear, bag and inventory row** opens the same menu as a right-click; also on the active loadout tab (rename, duplicate, delete). Clicking an empty slot opens its menu too.
- **+ New loadout** no longer scrolls away with the tabs, and asks for a name and a starting point: what the character has on now (saved at once, no Edit mode), a copy of the current loadout, or nothing.
- A short hint while a character has exactly one loadout: how to make the second one. "Got it" hides it for good. The empty window explains what a loadout is.
- Edit says that clicking a slot chooses its gear. The Stash link hints mention vehicles.

## 0.3.12 (2026-12-21) — a player's car as a Stash
- **Vehicles link like Stashes** (Lawless: linked, and everything a Stash can do). STASH → + Link now also lists promoted Scene Tools vehicles the character's player owns, marked "(vehicle)"; linked cars show a car icon. Store in / Get from and equip, the transfer view, gear up (as the leftover Stash or a source) and supplies all work with a car.
- Needs RAVEN//OS Go-Bag 0.7.0+ (vehicle cargo). Go-Bag puts whatever arrives into a compartment (Trunk, Glovebox) and keeps it Carried; a bag moves with its contents.
- Only the car's cargo is listed and moved: compartments, the armored chassis and mounted (Equipped) weapons stay with the vehicle.
- The transfer engine accepts a vehicle (a RED mook Actor, same item-creation path as a character) as well as a Container Actor.

## 0.3.11 (2026-12-21) — under the RAVEN//OS umbrella
- **Title: "RAVEN//OS — Loadout Manager"** (module ID unchanged).
- **Keeps its own look under Pneuma Visual Tools' window skin.** With a Visual Tools window skin on (or Interface Core's Turn all on), GEAR UP lost its yellow and the tabs, chips and slot cards took Visual Tools' button colours. The window now carries Interface Core's `ros-shield` class, which rolls that skin back inside it. Needs RAVEN//OS Interface Core 0.8.0+ (recommended, not required); without it nothing changes.
- **Colour tokens come from Interface Core** when it is installed (`var(--ros-red, #ff4655)` and so on: same values, so nothing looks different).

## 0.3.10 (2026-12-20) — Lawless's window checks
- **Bag lines are cyan in the right-click menu:** Put in bag / Unequip · put in bag / Move to another bag, the bag list under them, and Take out of <bag>. Stash lines stay amber.
- **Narrow windows:** the window stops shrinking at 800 × 560 (smaller let the footer cover the columns); the middle figure gives way before the gear columns; worn-gear cards drop to two across when the right column is narrow.
- **Carried weapons no longer say "On <character>"** (it cut names short, e.g. "Bullet Proof Sh"); only a weapon in a bag says where ("In Combat Boots").

## 0.3.9 (2026-12-20) — found in the full test on Ivars
- **Gear up: supplies are sorted last, from the counts after the moves.** A tracked Smoke Grenade had travelled to the Stash inside the Last Haiku Jacket's pocket; gearing back up brought it home inside the jacket, but the restock (planned beforehand) then tried to fetch it from the Stash, failed, and stopped the gear up before "wear the loadout as saved" (Shutnik left Carried, concealment not set). Now: moves → Equipped / Carried / Concealed → restock and unload, planned at that moment. A supply problem is reported in the status line and never skips the earlier steps. The preview counts supplies that ride inside moving bags.
- **Nothing is worn inside a Stash.** An Equipped item stored in a Stash (by gear up, the menu or the transfer view, bags included) now lands Carried there, so a round trip no longer leaves Stash items marked Equipped. Its state on the character is still set by the loadout on the way back. Items already marked Equipped in a Stash are left alone until they next move.

## 0.3.8 (2026-12-20)
- **No more "already has a …" refusals.** Lawless: characters and Stashes will often hold several of the same thing (road flares, heavy pistols). The engine now creates the copy with RED's own `CPRsplitStack` option (honoured by RED 0.92.4 and 0.93.2), so RED never stacks it onto a same-name item, and finds it by its loadout UID as before. The same-name check is gone. Supplies (Restock / Unload) still merge stacks on purpose.
- **Amber = Stashes.** Every Stash interaction (STASH button and panel, Store in a Stash / Get from Stash menu lines, the transfer view, "in <Stash>" notes, the Store choice in the gear-up preview, the tab dot for "something in a Stash") is amber (`--amber: #ffa940`). Cyan now means bags (as in Go-Bag) and secondary actions.
- The STASH panel's button now reads "Move items to or from a Stash →" (amber) and fits the panel; the old label was cut off.
- **Item icons stay** (Lawless: small but good).

## 0.3.7 (2026-12-20) — round 12 follow-ups
- **Bags never refused for a same-name item at the destination:** every bag (empty or not) now moves through Go-Bag, which copies without stacking. Lawless's case: storing a Carryall in a Stash that already held a stack of Carryalls was refused. Ordinary items keep the rule, with a plainer message ("<Stash> already has a <item>. RED would stack them into one, so it wasn't moved…").
- **Equip from a bag:** right-click a packed item → `Equip` (`Draw · Equip` for weapons); Go-Bag takes it out of the bag as it's equipped.
- **Scroll stays put:** right-clicking (or any redraw) no longer jumps the columns back to the top.
- **Each bag folds** in the Bags section (caret on its row); folded bags show how many things are inside. Remembered per character until the page reloads.

## 0.3.6 (2026-12-20) — round 12
- **Owned = Carried:** on a character, RED's Owned now counts as Carried everywhere in the window (Lawless: everything owned is on you). The "Owned · not on you" group, `Carry`, `Carry all` and the right-click Carry are gone. Owned weapons show under Weapons · carried; "Copy what … has on" and SET LOADOUT save them as Carried.
- **Left column order:** Weapons · equipped, Weapons · carried (now folds), Supplies, Bags, Inventory. Folded sections no longer sink to the bottom.
- **Bags section:** every bag on the character with its load / capacity, contents and Take out; clothing shows only when its pockets hold something. Bags are no longer repeated in Inventory. A packed weapon says which bag it's in.
- **"Move items between … and a Stash" works:** Foundry V13 windows treat a button action named `tab` as their own tab switch, so ours never ran. Renamed.
- **Worn gear** uses the same cards as the body slots, three across.
- **Right-click:** `Store in a Stash ▸` and `Put in bag ▸` fold out to the linked Stashes and the character's bags (Go-Bag says what fits and why not). Packed items also get `Move to another bag ▸`; stacks (drugs, ammo) get `Put in bag ▸`. The menu stays inside the window.
- A bag that can't take the item says why on its own small line (Go-Bag's reason).
- Windows opened right after login redraw once Go-Bag has loaded its stock weights, so stock bags (Carryall…) show (listens for `raven-os-go-bag.ready`, plus one redraw 4 s after ready).
- **Item icons** next to weapons, slots, gear, bags and inventory rows. Client setting "Show item icons in the Loadout window" (on by default) turns them off.

## 0.3.5 (2026-12-20) — Go-Bag integration, speed pass
- **Weight from RAVEN//OS Go-Bag** (`raven-os-go-bag` 0.5.x): the LOAD bar and "Load after" use Go-Bag's API. MMuton's `window.WeightSystem` is no longer read. Without Go-Bag the bar stays hidden, as before.
- **Bags move with what's in them.** Gear up, right-click Store / Get, the Stash tab and Equip from… send a bag that holds anything through Go-Bag's `moveBag` (journaled, verified), so its contents travel inside it. Other items still use the native engine; a single packed item arrives loose.
- **Rules (decided 2026-12-20):** a bag's contents ride along with it and aren't listed in the loadout on their own ("Copy what … has on" and SET LOADOUT leave them out); a packed item that isn't in the loadout stays in its bag at gear up; a loadout item packed in a bag that is being stored is taken out first and stays on the character. The preview lists both ("Inside a bag", "Taken out first"). Equipping a packed item unpacks it (Go-Bag's own rule).
- **Inventory panel:** each bag is listed with its load / capacity and contents; packed items are no longer mixed into the other groups. Each packed item has **Take out** (button and right-click): it leaves the bag and stays Carried.
- **Stash tab:** rows say `+N inside` for a bag and `in <bag>` for a packed item. Ticking a bag and something inside it moves the bag once.
- **Speed:** while a gear up or move runs, open sheets of the character and linked Stashes redraw once at the end instead of on every item change (RED's sheet takes ~1.4 s per redraw).
- `module.json` recommends Go-Bag instead of MMuton's module.

## 0.3.4 (2026-12-18) — feedback round 10
- **Quick swap from the token:** hover the token HUD's Loadout (vest) button to list the character's loadouts (the worn one is marked). Clicking one gears up right away with the remembered Keep/Store choices and no preview; a notice says what moved. If something needs a decision (an item not in the loadout with no remembered Keep/Store, something existing twice, or an interrupted transfer), the window opens on that loadout with the GEAR UP preview instead. Clicking the vest itself still opens the window.
- **Equip only removed** (GEAR UP covers it). Footer order: GEAR UP, SET LOADOUT, Edit, Duplicate.

## 0.3.3 (2026-12-18) — feedback round 9
- **SET LOADOUT** (footer): saves what the character has on now, as it is, into the selected loadout (art and supplies kept). Enabled whenever the saved loadout differs from what is on (including carried extras the gear-up notes ignore). Covers "confirm all → Carried" notes and adding items like a carried shield. **Undo** appears in the status line.
- **Owned → Carried:** inventory items in RED's Owned state get a `Carry` button, the Owned group gets `Carry all`, and right-click offers `Carry (on you, not equipped)`. Any inventory row can be right-clicked (stacks get a short menu).
- **Right-click a loadout tab:** Rename…, Duplicate, Delete….
- Weapon and gear rows put notes on their own line, so long names and "On <name>" don't wrap.
- Inventory header no longer says "not shown elsewhere".

## 0.3.2 (2026-12-18) — live view, feedback round 8
- **Live view (decided: "one live view + overlay").** Outside Edit, the window shows what the character has on now: equipping or unequipping on the sheet or by right-click shows at once. The selected loadout is an overlay: yellow `→ … on gear up` notes, and dashed rows for loadout items not on the character yet. The caption says `n changes on gear up` or `Matches what <name> has on`. Edit still shows and edits the saved plan. The SP readout is live outside Edit.
- **Worn gear** shows gear Equipped now; `+ Add from inventory` equips gear (fetching from a Stash if needed). Unequipped gear moves to Inventory.
- **Concealed / Visible chip** changes the real weapon outside Edit; in Edit it sets the plan.
- **Right-click** acts on the live item; new *Use this in <loadout>*; inventory rows (weapons, armor, clothing, single gear) are right-clickable too.
- **Supplies and Inventory** are both collapsible, in the left column.
- **Stash list:** + Link only offers RED containers of type Stash that the character's player owns.
- **Speed:** the module's own bookkeeping writes (transfer and supply journals, loadouts, prefs, item IDs) no longer redraw open sheets. Measured on the V13 copy with Ivars's sheet open: 5 writes went from 6.3 s to 0.4 s.
- Right-click menu text is left-aligned.

## 0.3.1 (2026-12-18) — feedback round 7
- **Right-click** a slot, weapon or gear row. *Now* (moves real gear): Unequip and keep Carried, Equip, Store in a Stash, Get from a Stash and equip, Swap for… / Equip from…. *Loadout* (saved plan only): Change in loadout…, Set Equipped/Carried, Remove from loadout.
- **Worn loadout:** the last loadout geared up gets a green ring on its tab, and the top bar shows `WEARING <name> · n changes`; click it for the list.
- **Tab thumbnails** from each loadout's token (or portrait) art.
- **Gear in loadouts:** a Gear list under Accessories for single gear items (Agent, radio, backpack). The transfer engine now moves single gear items; stacks of gear stay supplies. Gear not in a loadout is never offered for storing.
- **Inventory panel** (collapsible): everything on the character not shown above, grouped Equipped / Carried / Owned.
- **Stash panel** from the STASH button: linked Stashes with ★ default (leftovers and supplies), Open, × unlink, + Link, and the way into the transfer view.
- **Supplies:** × untracks (nothing moves); − stops at 1.
- **Edit mode:** the footer shows only the editing controls; the left column scrolls instead of spilling into the footer.
- **Token right-click (Token HUD):** a Loadout button (world setting, on by default).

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
