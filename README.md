# RAVEN//OS — Loadout Manager (`cpr-loadout-manager`)

Paper-doll loadouts and an in-play inventory manager for **Cyberpunk RED** (RED-Core) on **Foundry VTT**. Gear up from native RED Stashes, supplies with restock targets, concealment, loadout art. No Item Piles.

- Foundry V12–V13, RED-Core 0.92.4 / 0.93.2 (built and tested for V13).
- Details: [`docs/README.md`](docs/README.md) · changes: [`docs/CHANGELOG.md`](docs/CHANGELOG.md) · test plan: [`docs/TEST_PLAN.md`](docs/TEST_PLAN.md).

## Works on its own, better with Go-Bag

The Loadout Manager needs only Foundry and RED-Core. It **recommends** [RAVEN//OS — Go-Bag](https://github.com/raven-os-vtt/raven-os-go-bag) (carry weight and bags) and is built to run with it:

| | Loadout Manager alone | With Go-Bag |
|---|---|---|
| Loadouts, gear up from Stashes, supplies, concealment, art, token quick swap | ✓ | ✓ |
| LOAD bar and "load after" in the gear-up preview | – | ✓ |
| Bags section: what's in each bag, Take out, Put in bag, Equip from a bag | – | ✓ |
| Bags move to and from Stashes with everything inside | – | ✓ |

Go-Bag works on its own too (weight and bags on RED's sheets). Our own campaign runs both together.

It also **recommends** [RAVEN//OS — Interface Core](https://github.com/raven-os-vtt/raven-os-interface-core) (0.8.0+): with it, the Loadout window keeps its own look when a player uses Pneuma Visual Tools' window skin, and it takes its colours from the shared RAVEN//OS tokens.

## Install

In Foundry: **Add-on Modules → Install Module**, paste this manifest URL:

```
https://github.com/raven-os-vtt/cpr-loadout-manager/releases/latest/download/module.json
```

Updates then arrive through Foundry's normal **Update** button.

## Releases (for maintainers)

On GitHub: **Releases → Draft a new release**, new tag `v<version>` matching `version` in `module.json` (`v0.3.4` for `0.3.4`), then **Publish**. The Release workflow attaches `module.zip` and `module.json`. Tick **Set as a pre-release** for anything not yet tested: Foundry's Update button ignores pre-releases; a normal release becomes "latest" and reaches every server on Update.

Part of the RAVEN//OS modules by [raven-os-vtt](https://github.com/raven-os-vtt). MIT licensed.
