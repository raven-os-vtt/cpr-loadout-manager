/**
 * CPR Loadout Manager 0.3.13 — the only file that talks to RAVEN//OS Go-Bag (raven-os-go-bag 0.5.x).
 * Everything here works without Go-Bag: no weight, no bags, and every move goes through the native engine.
 *
 * Go-Bag rules this follows (GO_BAG_DESIGN.md, Go-Bag 0.5.3 source, 2026-12-20):
 * - A packed item has flags['raven-os-go-bag'].containedIn = the bag's item id (on the same Actor).
 * - A packed item is never Equipped. Equipping one unpacks it (Go-Bag's preUpdateItem hook does that).
 * - Go-Bag only handles drops on sheets. A bag with things in it that our engine moved alone would arrive
 *   empty and leave its contents behind, so such a bag goes through api.moveBag (journaled, verified).
 * - A single packed item moved by our engine arrives loose (Go-Bag's preCreateItem clears the tag).
 *
 * Decisions (Lawless, 2026-12-20): a bag's contents ride along with it; a packed item that isn't in the
 * loadout stays in its bag at gear up; a packed item gets one action here: Take out (Carried).
 */
import { transferRoot, checkTransfer, journal, uidOf, UID_KEY } from './native-transfer.js';

export const GOBAG = 'raven-os-go-bag';
const NS = 'world';

/** Go-Bag's API, or null when the module isn't active (or its API isn't up yet). */
export function api() {
  const m = game.modules.get(GOBAG);
  return m?.active && m.api ? m.api : null;
}
export const active = () => !!api();

/* 0.3.12: a player's car as a Stash. Go-Bag 0.7.0 turns promoted Scene Tools vehicles (RED mook Actors)
 * into cargo holders: compartments (Trunk, Glovebox) are gear items flagged `compartment`; anything created
 * on the vehicle is put away by Go-Bag and kept Carried. Equipped items on a vehicle are mounted parts. */
export const isVehicle = (actor) => { try { return !!api()?.isVehicle?.(actor); } catch { return false; } };
/** An item on a vehicle the Loadout Manager may list and move: not a compartment, not the chassis, not mounted. */
export function isCargo(item) {
  const f = item?.flags ?? {};
  if (f[GOBAG]?.compartment === true) return false;
  if (f['pneuma-scenetools']?.armoredChassis) return false;
  if (item?.system?.equipped === 'equipped' && !packedIn(item)) return false;
  return true;
}

/** The bag this item is packed in on its own Actor, or null. A tag pointing at a missing bag doesn't count. */
export function packedIn(item) {
  const id = item?.flags?.[GOBAG]?.containedIn;
  if (!id) return null;
  const bag = item.parent?.items?.get(id);
  return bag && isBag(bag) ? id : null;
}
/** Go-Bag decides (stock bags such as the Carryall are bags without a flag of their own). */
export function isBag(item) { try { return !!api()?.isBag(item); } catch { return false; } }

/* ---------------- weight ---------------- */

/** {current, max, percentage, status}, or null without Go-Bag. */
export function actorLoad(actor) {
  try { return api()?.weight(actor) ?? null; } catch (e) { console.warn('[cpr-loadout-manager] Go-Bag weight failed', e); return null; }
}

/** What this item adds to its owner's load right now (a bag's contents not included). */
export function itemLoad(item) {
  try { return Number(api()?.itemWeight(item) ?? 0); } catch { return 0; }
}

/** What this item would weigh loose on its owner (out of any bag): one unit × amount. */
export function looseLoad(item) {
  try { return Number(api()?.unitWeight(item) ?? 0) * Math.max(0, Number(item?.system?.amount ?? 1)); } catch { return 0; }
}

/** Ids of everything packed in this bag, to any depth. */
export function contentsDeep(actor, bagId) {
  const out = []; const walk = (id) => { for (const i of actor.items) if (i.flags?.[GOBAG]?.containedIn === id && !out.includes(i.id)) { out.push(i.id); walk(i.id); } };
  walk(bagId);
  return out;
}

/** Load an item moves with it: itself plus, for a bag, everything in it (as weighed where it is now). */
export function movingLoad(item) {
  const actor = item?.parent; if (!actor) return 0;
  return [item.id, ...(isBag(item) ? contentsDeep(actor, item.id) : [])].reduce((n, id) => n + itemLoad(actor.items.get(id)), 0);
}

/** Go-Bag's equipped weapon/armor multiplier (setting stored as a string). */
export function equippedFactor() {
  try { const v = Number(game.settings.get(GOBAG, 'equippedMultiplier')); return Number.isFinite(v) ? v : 1; } catch { return 1; }
}

/* ---------------- bags for the Inventory panel ---------------- */

/** [{id, name, load, capacity, contents:[{id, name, qty, weight, uuid}]}] for this actor, or [] without Go-Bag. */
export function bagList(actor) {
  let list = [];
  try { list = api()?.bags(actor) ?? []; } catch (e) { console.warn('[cpr-loadout-manager] Go-Bag bags failed', e); }
  return list.map((b) => ({
    id: b.id, name: b.name, load: b.load, capacity: b.data?.capacity ?? null,
    img: actor.items.get(b.id)?.img ?? null, uuid: actor.items.get(b.id)?.uuid ?? null, type: actor.items.get(b.id)?.type ?? null,
    contents: b.contents.map((c) => ({ ...c, uuid: actor.items.get(c.id)?.uuid ?? null, img: actor.items.get(c.id)?.img ?? null })),
  }));
}

/** Take one item out of its bag; it stays on the character as Carried (Go-Bag keeps Owned/Carried as it was). */
export async function takeOut(item) {
  const g = api(); if (!g) throw new Error('Go-Bag is not active.');
  if (!packedIn(item)) return false;
  await g.unpack(item);
  if (item.system?.equipped === 'owned') await item.update({ 'system.equipped': 'carried' });
  return true;
}

/**
 * 0.3.6 "Put in bag ▸": the bags on this item's owner it could go into, with Go-Bag's own verdict.
 * [{id, name, ok, reason}]; the item itself and the bag it's already in are left out.
 */
export function packOptions(item) {
  const g = api(); const actor = item?.parent; if (!g || !actor) return [];
  const here = packedIn(item);
  return bagList(actor).filter((b) => b.id !== item.id && b.id !== here).map((b) => {
    let v = { ok: false, reason: '' };
    try { v = g.canPack(item, b.id) ?? v; } catch (e) { v = { ok: false, reason: e.message }; }
    return { id: b.id, name: b.name, ok: !!v.ok, reason: v.reason ?? '' };
  });
}

/** Pack an item into a bag on the same character. Go-Bag makes an Equipped item Carried. */
export async function packInto(item, bagId) {
  const g = api(); if (!g) throw new Error('Go-Bag is not active.');
  const res = await g.pack(item, bagId);
  if (!res?.ok) throw new Error(res?.reason || "It doesn't fit.");
  return true;
}

/* ---------------- moves ---------------- */

/** Does this item hold anything (so it must move with Go-Bag's moveBag)? */
export function holdsThings(actor, item) {
  return !!api() && isBag(item) && actor.items.some((i) => i.flags?.[GOBAG]?.containedIn === item.id);
}

/** 0.3.7: every bag (empty or not) moves through Go-Bag, which never stacks it into a same-name item. */
export const movesAsBag = (item) => !!api() && isBag(item);

/**
 * Move one item between the character and a linked Stash. Same call shape as transferRoot.
 * A bag with things in it goes through Go-Bag's moveBag, contents and all. Everything else: the native engine.
 * Resolves to the item on the destination.
 */
export async function moveItem(character, stash, { from, itemId }) {
  const source = from === 'character' ? character : stash; const dest = source === character ? stash : character;
  const item = source.items.get(itemId);
  if (!item || !movesAsBag(item)) return transferRoot(character, stash, { from, itemId });

  checkTransfer(character, stash);
  if (journal(character)) throw new Error('Unfinished native transfer detected. Open Recovery before further transfers.');
  // No same-name check here: Go-Bag copies with CPRsplitStack, so a bag never merges into a stack (0.3.7, Lawless's HQ Lockers Carryall).
  const g = api();
  const can = g.canMoveBag(source, itemId, dest);
  if (!can.ok) throw new Error(can.reason);
  let uid = uidOf(item);
  if (!uid) { uid = `cpr-lo-${foundry.utils.randomID()}`; await source.updateEmbeddedDocuments('Item', [{ _id: item.id, [`flags.${NS}.${UID_KEY}`]: uid }], { render: false }); }
  await g.moveBag(source, itemId, dest);
  const moved = dest.items.find((x) => uidOf(x) === uid);
  if (!moved) throw new Error(`${item.name} moved, but can't be found on ${dest.name}. Check both sheets.`);
  // 0.3.9: nothing is worn inside a Stash (same rule as the native engine).
  if (dest.type !== 'character' && moved.system?.equipped === 'equipped') await moved.update({ 'system.equipped': 'carried' }, { render: false });
  return moved;
}

/** Find an item on an actor by its loadout UID (used after a bag brought it along). */
export const byUid = (actor, uid) => (uid ? actor.items.find((x) => uidOf(x) === uid) ?? null : null);

