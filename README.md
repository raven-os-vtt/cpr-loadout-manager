# RAVEN//OS — Loadout Manager (`cpr-loadout-manager`)

Paper-doll loadouts and an in-play inventory manager for **Cyberpunk RED** (RED-Core) on **Foundry VTT**. Gear up from native RED Stashes, supplies with restock targets, concealment, loadout art. No Item Piles.

- Foundry V12–V13, RED-Core 0.92.4 / 0.93.2 (built and tested for V13).
- Details: [`docs/README.md`](docs/README.md) · changes: [`docs/CHANGELOG.md`](docs/CHANGELOG.md) · test plan: [`docs/TEST_PLAN.md`](docs/TEST_PLAN.md).

## Install

In Foundry: **Add-on Modules → Install Module**, paste this manifest URL:

```
https://github.com/raven-os-vtt/cpr-loadout-manager/releases/latest/download/module.json
```

Updates then arrive through Foundry's normal **Update** button.

## Releases (for maintainers)

On GitHub: **Releases → Draft a new release**, new tag `v<version>` matching `version` in `module.json` (`v0.3.4` for `0.3.4`), then **Publish**. The Release workflow attaches `module.zip` and `module.json`. Tick **Set as a pre-release** for anything not yet tested: Foundry's Update button ignores pre-releases; a normal release becomes "latest" and reaches every server on Update.

Part of the RAVEN//OS modules by [raven-os-vtt](https://github.com/raven-os-vtt). MIT licensed.
