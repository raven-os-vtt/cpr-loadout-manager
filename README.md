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

Push a tag that matches `version` in `module.json` (`v0.3.4` for `0.3.4`). The Release workflow builds `module.zip` and attaches it with `module.json`. Tags with a hyphen (`v0.3.5-test.1`) become pre-releases, which Foundry's Update button ignores; only tag a plain version after it passed testing.

Part of the RAVEN//OS modules by [raven-os-vtt](https://github.com/raven-os-vtt). MIT licensed.
