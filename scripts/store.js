/**
 * CPR Loadout Manager 0.3.14 — reading and writing actor flags.
 * New keys only; the 0.2.x keys are read for migration and never changed, so rolling back
 * to 0.2.3 still finds its own data.
 */
import { NS, KEYS, managedItems, slotOf } from './adapter.js';
import { migratePreset, SCHEMA } from './model.js';
import { roots, uidOf, setFlagQuiet } from './native-transfer.js';
import { isVehicle } from './gobag.js';

const clone = (x) => foundry.utils.deepClone(x);

/* ---------------- Stashes ---------------- */

/** A Stash: a RED Container Actor, or (0.3.12) a promoted Scene Tools vehicle with Go-Bag cargo. */
export const isStash = (a) => !!(a?.documentName === 'Actor' && (a.type === 'container' || isVehicle(a)) && (a.isOwner || game.user.isGM));

/** Linked Stash ids, seeded once from the 0.2.x single link. */
export function stashIds(actor) {
  const ids = actor.getFlag(NS, KEYS.stashes);
  if (Array.isArray(ids)) return ids;
  const legacy = actor.getFlag(NS, KEYS.legacyStash);
  return legacy ? [legacy] : [];
}
export const linkedStashes = (actor) => stashIds(actor).map((id) => game.actors.get(id)).filter(isStash);
export async function setStashIds(actor, ids) { await setFlagQuiet(actor, KEYS.stashes, [...new Set(ids)]); }
/**
 * Stashes this character can link (0.3.2): RED containers marked as Stash type that the character's own
 * player(s) own. A GM sees the same list a player would. A character with no player owner (GM-run)
 * falls back to Stash-type containers the current user owns.
 */
export const containerType = (a) => a?.flags?.['cyberpunk-red-core']?.['container-type'] ?? null;
export function eligibleStashes(actor) {
  const players = actor ? game.users.filter((u) => !u.isGM && actor.testUserPermission(u, 'OWNER')) : [];
  const canUse = (s) => (players.length ? players.some((u) => s.testUserPermission(u, 'OWNER')) : s.isOwner);
  return game.actors.contents
    .filter((s) => ((s.type === 'container' && containerType(s) === 'stash') || isVehicle(s)) && canUse(s) && (s.isOwner || game.user.isGM))
    .sort((a, b) => (isVehicle(a) - isVehicle(b)) || a.name.localeCompare(b.name));
}

/* ---------------- Loadouts ---------------- */

/** All items a loadout can refer to: the character plus every linked Stash. */
export function itemPool(actor) {
  return [...managedItems(actor, 'char'), ...linkedStashes(actor).flatMap((s) => managedItems(s, s.id))];
}

/** Read loadouts; on first read, migrate 0.2.x presets (in memory, saved on the next write). */
export function getLoadouts(actor) {
  const v5 = actor.getFlag(NS, KEYS.loadouts);
  if (Array.isArray(v5)) return clone(v5);
  const old = actor.getFlag(NS, KEYS.legacyLoadouts);
  if (!Array.isArray(old) || !old.length) return [];
  const pool = itemPool(actor);
  return old.map((p, i) => migratePreset(p, (ref) => pool.find((x) => (ref.uid && x.uid === ref.uid) || (x.id === ref.id && x.name === ref.name)), i));
}
/** Write migrated loadouts once, so later edits work on stable data. The 0.2.x key is left as it was. */
export async function migrateIfNeeded(actor) {
  if (!needsMigration(actor) || !actor.isOwner) return false;
  await saveLoadouts(actor, getLoadouts(actor));
  return true;
}
export const needsMigration = (actor) => !Array.isArray(actor.getFlag(NS, KEYS.loadouts)) && Array.isArray(actor.getFlag(NS, KEYS.legacyLoadouts));

export async function saveLoadouts(actor, loadouts) {
  for (const l of loadouts) { l.version = SCHEMA; l.updated = Date.now(); }
  await setFlagQuiet(actor, KEYS.loadouts, loadouts);
}

/** Give every item a loadout refers to a stable UID, so it can be found after it moves. */
export async function ensureUIDs(actors) {
  const used = new Set(game.actors.contents.flatMap((a) => a.items.contents.map(uidOf).filter(Boolean)));
  for (const actor of actors) {
    const patches = [];
    for (const item of roots(actor)) {
      if (uidOf(item) || !slotOf(item)) continue; // stacks of gear/clothing don't need one
      let uid; do { uid = `cpr-lo-${foundry.utils.randomID()}`; } while (used.has(uid));
      used.add(uid); patches.push({ _id: item.id, [`flags.${NS}.cprLoadoutUID`]: uid });
    }
    if (patches.length && actor.isOwner) await actor.updateEmbeddedDocuments('Item', patches, { render: false });
  }
}

/* ---------------- Per-character preferences ---------------- */

const PREF_DEFAULTS = { worn: null, selected: null, choices: {}, defaultChoice: 'store', leftStash: null, supplyStash: null, restock: true, applyArt: true, hintDone: false };
export const getPrefs = (actor) => ({ ...PREF_DEFAULTS, ...clone(actor.getFlag(NS, KEYS.prefs) ?? {}) });
export async function setPrefs(actor, patch) { await setFlagQuiet(actor, KEYS.prefs, { ...getPrefs(actor), ...patch }); }
