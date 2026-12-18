/**
 * CPR Loadout Manager 0.3.3 — the only file that knows RED's data layout,
 * Foundry-version differences and other modules. Porting to V13 / RED 0.93 should touch this file.
 * Field names verified against RED-Core 0.92.4 and 0.93.2 (2026-12-18): the fields used here are identical.
 * The one RED difference that matters (install-tree flag location) is handled in native-transfer.js / supplies.js.
 */
import { supplyKey, SUPPLY_TYPES } from './model.js';
import { roots, uidOf } from './native-transfer.js';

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
export const DialogV2 = () => foundry.applications.api.DialogV2;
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

export const equippedOf = (item) => item?.system?.equipped ?? 'owned';
export const concealableOf = (item) => !!item?.system?.concealable?.concealable;
export const concealedOf = (item) => !!item?.system?.concealable?.isConcealed;

/** Damage and magazine for weapon cards. */
export function weaponStats(item) {
  const s = item?.system ?? {};
  const mag = s.magazine?.max ? `MAG ${s.magazine.value ?? 0}/${s.magazine.max}` : s.isRanged ? '' : 'MELEE';
  return { damage: s.damage || '—', mag };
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
    slot: slotOf(item), st: equippedOf(item), amount: Number(item.system?.amount ?? 1),
    concealable: concealableOf(item), concealed: concealedOf(item), where,
  };
}
export const managedItems = (actor, where) => roots(actor).filter((i) => slotOf(i)).map((i) => normalize(i, where));

/** Physical item types listed in the Inventory panel. Installed items (upgrades in a gun, programs in a deck) are left out. */
export const INVENTORY_TYPES = ['weapon', 'armor', 'clothing', 'gear', 'ammo', 'drug', 'cyberdeck', 'itemUpgrade'];
const installedSomewhere = (actor, item) => !!item.system?.isInstalled || actor.items.some((o) => o.id !== item.id && (o.system?.installedItems?.list ?? []).includes(item.id));
export function inventoryItems(actor) {
  return actor.items
    .filter((i) => INVENTORY_TYPES.includes(i.type) && !installedSomewhere(actor, i))
    .filter((i) => !(i.system?.amount !== undefined && Number(i.system.amount) === 0 && i.type === 'ammo'))
    .map((i) => ({
      id: i.id, name: i.name, type: i.type, img: i.img, uuid: i.uuid, st: i.system?.equipped ?? 'carried', slot: slotOf(i),
      amount: i.system?.amount !== undefined ? Number(i.system.amount) : null,
      key: SUPPLY_TYPES.includes(i.type) ? supplyKey(i.type, i.name) : null,
    }));
}

/** Supply stacks: ammo / gear / drug items with an amount. Includes stacks also loaded in a weapon (amount = loose rounds). */
export function normalizeStack(item, where) {
  return { id: item.id, key: supplyKey(item.type, item.name), type: item.type, name: item.name, amount: Number(item.system?.amount ?? 0), where, img: item.img };
}
export const supplyStacks = (actor, where) => actor.items.filter((i) => SUPPLY_TYPES.includes(i.type) && i.system?.amount !== undefined).map((i) => normalizeStack(i, where));

/** Update fields for a final equip state. */
export function statePatch(item, st, concealed) {
  const patch = { _id: item.id, 'system.equipped': st };
  if (concealableOf(item)) patch['system.concealable.isConcealed'] = st === 'equipped' ? false : !!concealed;
  return patch;
}

/** Character BODY for capacity fallbacks. */
export const bodyOf = (actor) => Number(actor?.system?.stats?.body?.value ?? 0);

/* ---------------- combat ---------------- */

export const inCombat = (actor) => game.combats.some((c) => c.started && c.combatants.some((cb) => cb.actor?.id === actor.id || cb.actorId === actor.id));

/* ---------------- weight (MMuton's Cyberpunk RED Weight System) ---------------- */

export const WEIGHT_MOD = 'mmutons-cyberpunk-red-weight-system';
const WS = () => (game.modules.get(WEIGHT_MOD)?.active ? globalThis.WeightSystem : null);

/** {current, max, percentage, status} straight from the weight module, or null if it isn't active. */
export function actorLoad(actor) {
  try { return WS()?.calculateActorWeightSync?.(actor) ?? null; } catch (e) { console.warn(`[${MOD}] weight module call failed`, e); return null; }
}

/** Carried weight of one item as the weight module counts it (0 if unavailable). */
export function itemLoad(item) {
  try { return Number(WS()?.getItemWeight?.(item) ?? 0); } catch { return 0; }
}

/** Raw weight of one unit, from the weight module's flag. */
export const unitWeight = (item) => Number(item?.getFlag?.(WEIGHT_MOD, 'weight')?.value ?? 0);

/** Equipped weapon / armor factor from the weight module's setting. */
export function equippedFactor() {
  try { return Number(game.settings.get(WEIGHT_MOD, 'equippedWeaponWeight') ?? 1); } catch { return 1; }
}
