/**
 * CPR Loadout Manager 0.3.15 — the only file that knows RED's data layout,
 * Foundry-version differences and other modules. Porting to V13 / RED 0.93 should touch this file.
 * Field names verified against RED-Core 0.92.4 and 0.93.2 (2026-12-18): the fields used here are identical.
 * The one RED difference that matters (install-tree flag location) is handled in native-transfer.js / supplies.js.
 */
import { supplyKey, SUPPLY_TYPES, damageRange } from './model.js';
import { roots, uidOf } from './native-transfer.js';
import { packedIn, isBag, isVehicle, isCargo } from './gobag.js';

import { dressedDialogs } from './deck.js';
export const MOD = 'cpr-loadout-manager';
export const NS = 'world';
export const KEYS = {
  loadouts: 'cprLoadoutsV5',       // schema 5 (0.3.0)
  legacyLoadouts: 'cprLoadoutsV1', // 0.2.x presets; read once for migration, never written
  stashes: 'cprLoadoutStashIds',
  legacyStash: 'cprLoadoutStashId',
  prefs: 'cprLoadoutPrefs',
};

/* ---------------- versions ---------------- */

export const SUPPORTED = { foundry: [12, 13], red: ['0.92.4', '0.93.2'] };
const redVersion = () => String(game.system?.version ?? '').replace(/^v/i, '');
export function supportProblem() {
  const gen = game.release?.generation;
  if (game.system?.id !== 'cyberpunk-red-core') return 'This module needs the Cyberpunk RED-Core system.';
  if (gen < SUPPORTED.foundry[0] || gen > SUPPORTED.foundry[1]) return `Foundry ${gen} is not verified yet (verified: ${SUPPORTED.foundry.join('–')}).`;
  if (!SUPPORTED.red.includes(redVersion())) return `RED-Core ${redVersion()} is not verified yet (verified: ${SUPPORTED.red.join(', ')}).`;
  return null;
}
export const isSupportedSystem = () => !supportProblem();

/* ---------------- Foundry API shims (V12 ↔ V13) ---------------- */

export const FilePickerImpl = () => foundry.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
export const DialogV2 = () => dressedDialogs(foundry.applications.api.DialogV2);
export const fromUuidAny = (uuid) => (foundry.utils.fromUuid ?? globalThis.fromUuid)(uuid);
export const dragData = (event) => (foundry.applications?.ux?.TextEditor?.implementation ?? globalThis.TextEditor).getDragEventData(event);

/* ---------------- items ---------------- */

const CLOTHING_SLOT = { hats: 'hat', glasses: 'eyewear', mirrorshades: 'eyewear', contactLenses: 'lenses', jacket: 'jacket', top: 'top', bottoms: 'bottoms', footwear: 'footwear', jewelry: 'jewelry' };

export function slotOf(item) {
  const s = item?.system ?? {};
  if (item?.type === 'weapon') return 'weapon';
  if (item?.type === 'armor') return s.isShield ? 'shield' : s.isHeadLocation && !s.isBodyLocation ? 'armorHead' : 'armorBody';
  if (item?.type === 'clothing') return CLOTHING_SLOT[s.type] ?? 'jacket';
  // Single gear items (Agent, radio, backpack) can be in a loadout; stacks of gear stay supplies.
  if (item?.type === 'gear') return Number(s.amount ?? 1) <= 1 ? 'gear' : null;
  return null;
}

/** 0.4.1: goods a Fixer holds for a deal (RAVEN//OS Fixer marks them and adds "(for <buyer>)" to the name). They are
 * somebody else's, so they stay out of loadouts and supplies, and GEAR UP never moves them. */
export const heldOf = (item) => !!item?.flags?.['raven-os-fixer']?.hold;

export const equippedOf = (item) => item?.system?.equipped ?? 'owned';
export const concealableOf = (item) => !!item?.system?.concealable?.concealable;
export const concealedOf = (item) => !!item?.system?.concealable?.isConcealed;

/**
 * 0.3.13: the damage RED would roll, not the number printed on the item. Follows RED 0.93.2's
 * `_createDamageRoll` (cpr-attackable.js): getWeaponDamage() works out unarmed / martial arts from BODY and applies
 * loaded ammo; then an upgrade's override; then flat modifiers from upgrades, roles and active effects.
 * We don't call `_createDamageRoll` itself: it fires a hook and can warn about targets.
 */
export function weaponDamage(item, actor = null) {
  const base = item?.system?.damage || '';
  let formula = base; let bonus = 0;
  const on = (m) => !m.isSituational || m.onByDefault;
  const add = (mods) => { for (const m of mods) bonus += Number.parseInt(m.value, 10) || 0; };
  try {
    // RED shows a warning when a loaded ammo's "modify" value has no number in it; don't trigger that on every redraw.
    const o = item._getLoadedAmmoProp?.('overrides')?.damage;
    if (!(o?.mode === 'modify' && !/\d/.test(o.value ?? ''))) formula = item.getWeaponDamage?.() || base;
  } catch { formula = base; } // e.g. an unarmed "weapon" lying in a Stash: no BODY to work with
  try {
    const mods = (item.getAllUpgradeMods?.('damage') ?? []).filter(on);
    const over = mods.find((m) => m.type === 'override');
    if (over?.value) formula = `${over.value}`;
    add(mods.filter((m) => m.type !== 'override'));
  } catch { /* no upgrades */ }
  if (actor) {
    try { for (const r of actor.itemTypes?.role ?? []) add(r.getRoleMods('damage', true).filter(on)); } catch { /* no role bonus */ }
    try {
      for (const e of actor.allApplicableEffects?.() ?? []) {
        if (e.disabled || e.isSuppressed || e.system?.isSuppressed) continue;
        const sit = e.flags?.[game.system.id]?.changes?.situational;
        e.changes.forEach((c, i) => { if (c.key === 'bonuses.universalDamage' && (!sit?.[i]?.isSituational || sit[i].onByDefault)) add([c]); });
      }
    } catch { /* no effects */ }
  }
  const range = damageRange(formula, bonus);
  // "3d6+1" with a +1 bonus reads 3d6+2, not 3d6+1+1.
  const plain = /^(\d+d\d+)([+-]\d+)?$/i.exec(String(formula).replace(/\s+/g, ''));
  const flat = bonus + (plain ? Number(plain[2] ?? 0) : 0); const dice = plain ? plain[1] : formula;
  return { text: dice ? `${dice}${flat ? (flat > 0 ? `+${flat}` : flat) : ''}` : '', range };
}

/** Damage and magazine for weapon cards. */
export function weaponStats(item, actor = null) {
  const s = item?.system ?? {};
  const d = weaponDamage(item, actor);
  const mag = s.magazine?.max ? `MAG ${s.magazine.value ?? 0}/${s.magazine.max}` : s.isRanged ? '' : 'MELEE';
  return { damage: d.text || '—', range: d.range ? `${d.range.min}–${d.range.max}` : '', mag };
}

export function armorSP(item) {
  const s = item?.system ?? {};
  if (item?.type !== 'armor') return null;
  return { head: s.isHeadLocation ? (s.headLocation?.sp ?? 0) - (s.headLocation?.ablation ?? 0) : null, body: s.isBodyLocation ? (s.bodyLocation?.sp ?? 0) - (s.bodyLocation?.ablation ?? 0) : null };
}

/** Normalized item for model.js. Only root weapons / armor / clothing / single gear (not installed in anything). */
export function normalize(item, where) {
  return {
    id: item.id, uid: uidOf(item), name: item.name, type: item.type, img: item.img,
    // 0.3.6: on a character, RED's Owned means Carried (Lawless, 2026-12-20: everything owned is on you).
    slot: slotOf(item), st: onChar(item) && equippedOf(item) === 'owned' ? 'carried' : equippedOf(item), amount: Number(item.system?.amount ?? 1),
    concealable: concealableOf(item), concealed: concealedOf(item), where,
    packedIn: packedIn(item), bag: isBag(item), held: heldOf(item),
  };
}
/** 0.3.12: on a vehicle, only its cargo (no compartments, chassis or mounted weapons). */
const cargoOnly = (actor) => (isVehicle(actor) ? (i) => isCargo(i) : () => true);
export const managedItems = (actor, where) => roots(actor).filter((i) => slotOf(i)).filter(cargoOnly(actor)).map((i) => normalize(i, where));

/** Physical item types listed in the Inventory panel. Installed items (upgrades in a gun, programs in a deck) are left out. */
export const INVENTORY_TYPES = ['weapon', 'armor', 'clothing', 'gear', 'ammo', 'drug', 'cyberdeck', 'itemUpgrade'];
const installedSomewhere = (actor, item) => !!item.system?.isInstalled || actor.items.some((o) => o.id !== item.id && (o.system?.installedItems?.list ?? []).includes(item.id));
/** True when the item sits on a character (not a container such as a Stash). */
const onChar = (item) => item?.parent?.type === 'character';

export function inventoryItems(actor) {
  return actor.items
    .filter((i) => INVENTORY_TYPES.includes(i.type) && !installedSomewhere(actor, i))
    .filter(cargoOnly(actor))
    .filter((i) => !(i.system?.amount !== undefined && Number(i.system.amount) === 0 && i.type === 'ammo'))
    .map((i) => ({
      id: i.id, name: i.name, type: i.type, img: i.img, uuid: i.uuid, st: i.system?.equipped === 'equipped' ? 'equipped' : 'carried', slot: slotOf(i), bag: isBag(i),
      amount: i.system?.amount !== undefined ? Number(i.system.amount) : null,
      key: SUPPLY_TYPES.includes(i.type) ? supplyKey(i.type, i.name) : null,
      packedIn: packedIn(i),
    }));
}

/** Supply stacks: ammo / gear / drug items with an amount. Includes stacks also loaded in a weapon (amount = loose rounds). */
export function normalizeStack(item, where) {
  return { id: item.id, key: supplyKey(item.type, item.name), type: item.type, name: item.name, amount: Number(item.system?.amount ?? 0), where, img: item.img };
}
export const supplyStacks = (actor, where) => actor.items.filter((i) => SUPPLY_TYPES.includes(i.type) && i.system?.amount !== undefined && !heldOf(i)).map((i) => normalizeStack(i, where));

/** Update fields for a final equip state. */
export function statePatch(item, st, concealed) {
  const patch = { _id: item.id, 'system.equipped': st };
  if (concealableOf(item)) patch['system.concealable.isConcealed'] = st === 'equipped' ? false : !!concealed;
  return patch;
}

/** Character BODY for capacity fallbacks. */
export const bodyOf = (actor) => Number(actor?.system?.stats?.body?.value ?? 0);

/* ---------------- weight (MMuton's Cyberpunk RED Weight System) ---------------- */

/* ---------------- speed (0.3.5) ---------------- */

/**
 * While a batch of moves runs, open sheets of these actors don't redraw on every item change (RED's
 * character sheet takes ~1.4 s per redraw, measured 2026-12-18). Each held sheet redraws once at the end.
 * Returns release(). Only sheets already open are held; nothing else about them changes.
 */
export function holdSheets(actors) {
  const uuids = new Set(actors.filter(Boolean).map((a) => a.uuid));
  const pool = new Set([...(foundry.applications?.instances?.values?.() ?? []), ...Object.values(ui.windows ?? {})]);
  const held = [];
  for (const app of pool) {
    const doc = app.document ?? app.object ?? app.actor;
    if (doc?.documentName !== 'Actor' || !uuids.has(doc.uuid) || !app.rendered || app.constructor?.name === 'LoadoutApp') continue;
    const own = Object.prototype.hasOwnProperty.call(app, 'render'); const orig = app.render;
    const h = { app, own, orig, wanted: false };
    app.render = function () { h.wanted = true; return Promise.resolve(this); };
    held.push(h);
  }
  return () => {
    for (const h of held) {
      if (h.own) h.app.render = h.orig; else delete h.app.render;
      if (h.wanted) { try { h.app.render(); } catch (e) { console.warn(`[${MOD}] sheet redraw`, e); } }
    }
  };
}

/* Weight and bags come from RAVEN//OS Go-Bag (0.3.5); see gobag.js. MMuton's window.WeightSystem is gone. */
export { actorLoad, itemLoad, movingLoad, looseLoad, equippedFactor } from './gobag.js';
