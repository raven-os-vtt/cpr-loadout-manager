# RAVEN//OS — Loadout Manager

Paper-doll loadouts and an in-play inventory manager for **Cyberpunk RED** (RED-Core) on **Foundry VTT**. Save a loadout, press **GEAR UP**, and the module pulls that gear out of your Stashes and puts it on the right way: Equipped, Carried or Concealed. No Item Piles.

![The Loadout window: weapons and supplies on the left, loadout art in the middle, worn gear on the right](.github/images/loadout-manager.png)

## What it does

- **Loadouts as tabs**, each with a readiness dot (ready, in a Stash, or not found). Build one by clicking slots, dragging gear from the sheet, or "SAVE WHAT'S ON".
- **Gear up with a preview:** what comes from a Stash, what changes, what can't be found, and a Keep / Store choice for anything not in the loadout.
- **Several Stashes per character** (apartment, car trunk, locker). Gear up finds each item wherever it is. Uses RED's own container actors.
- **Concealment:** carried weapons can be Concealed or Visible, and gear up applies it.
- **Supplies:** track ammo, grenades and meds against a target count, then Restock or Put back in one click.
- **Loadout art:** a portrait and token per loadout, swapped on gear up. Double-click the picture to change it. Players can upload their own: through a GM who is online, or without one if they have Foundry's "Upload New Files" permission. Image links always work.
- **Right-click everything:** equip, store in a Stash, fetch from a Stash, and (with Go-Bag) put in a bag.
- **Safe transfers:** moves are journaled, so an interrupted transfer pauses with a Review banner instead of losing gear. The window locks during combat.

Open it from a character sheet's header menu (⋮) → **Loadout**.

## Requirements

- Foundry VTT **V13** (built and tested on 13.351) with Cyberpunk RED-Core **0.93.x** (tested on 0.93.2).
- It also loads on Foundry V12 with RED-Core 0.92.4, but V12 is no longer tested.
- Nothing else is required.

## Works on its own, better with Go-Bag

It **recommends** [RAVEN//OS — Go-Bag](https://github.com/raven-os-vtt/raven-os-go-bag) (carry weight and bags) and is built to run with it:

| | Loadout Manager alone | With Go-Bag |
|---|---|---|
| Loadouts, gear up from Stashes, supplies, concealment, art, token quick swap | ✓ | ✓ |
| LOAD bar and "load after" in the gear-up preview | – | ✓ |
| Bags section: what's in each bag, Take out, Put in bag, Equip from a bag | – | ✓ |
| Bags move to and from Stashes with everything inside | – | ✓ |
| A player's vehicle linked like a Stash (Go-Bag 0.7.0+, Pneuma Scene Tools vehicles) | – | ✓ |

It also **recommends** [RAVEN//OS — Interface Core](https://github.com/raven-os-vtt/raven-os-interface-core) (0.8.0+): with it, the Loadout window keeps its own look when a player uses Pneuma Visual Tools' window skin.

## Install

In Foundry: **Add-on Modules → Install Module**, paste this manifest URL, then enable the module in your world:

```
https://github.com/raven-os-vtt/cpr-loadout-manager/releases/latest/download/module.json
```

Updates arrive through Foundry's normal **Update** button.

## More

- Details, data and API notes: [`docs/README.md`](docs/README.md)
- Changes: [`docs/CHANGELOG.md`](docs/CHANGELOG.md)
- Found a bug or have an idea? [Open an issue](https://github.com/raven-os-vtt/cpr-loadout-manager/issues).

## For maintainers

Releases are made on GitHub: **Releases → Draft a new release**, new tag `v<version>` matching `version` in `module.json`, then **Publish**. The Release workflow attaches `module.zip` and `module.json`. Anything not yet tested goes out as a **pre-release**, which Foundry's Update button ignores. Test plan: [`docs/TEST_PLAN.md`](docs/TEST_PLAN.md).

---

Part of the [RAVEN//OS modules](https://github.com/raven-os-vtt). MIT licensed.
Unofficial fan-made module. Not affiliated with or endorsed by R. Talsorian Games, the Cyberpunk RED-Core system team, or Foundry VTT.
