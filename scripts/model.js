/**
 * CPR Loadout Manager 0.3.15 — pure loadout logic.
 * No Foundry globals in this file, so it can be tested in node (tests/model.test.mjs).
 *
 * A "normalized item" (built by adapter.normalize) looks like:
 *   { id, uid, name, type, slot, st, concealable, concealed, amount, where, img }
 * where `where` is 'char' or a linked Stash actor id, and `st` is 'equipped' | 'carried' | 'owned'.
 * A "stack" (adapter.normalizeStack) looks like: { id, key, type, name, amount, where, img }.
 */
export const SCHEMA = 5;

export const SLOT_LABEL = {
  weapon: 'Weapon', shield: 'Shield',
  armorHead: 'Armor · Head', hat: 'Headwear',
  eyewear: 'Eyewear', lenses: 'Lenses',
  armorBody: 'Armor · Body', jacket: 'Jacket', top: 'Top',
  bottoms: 'Bottoms', footwear: 'Footwear',
  jewelry: 'Jewelry',
  gear: 'Gear',
};

/** Paper-doll layout: [slot, position]. Jewelry has two positions; weapons are listed separately. */
export const GROUPS = [
  { label: 'Head', slots: [['armorHead', 0], ['hat', 0]] },
  { label: 'Face', slots: [['eyewear', 0], ['lenses', 0]] },
  { label: 'Upper body', slots: [['armorBody', 0], ['jacket', 0], ['top', 0]] },
  { label: 'Lower body', slots: [['bottoms', 0], ['footwear', 0]] },
  { label: 'Accessories', slots: [['jewelry', 0], ['jewelry', 1]] },
];

/** Slots that hold a list (appended) rather than fixed positions. */
export const LIST_SLOTS = ['weapon', 'gear'];
export const SLOT_CAPACITY = { weapon: Infinity, gear: Infinity, jewelry: 2 };
export const capacityOf = (slot) => SLOT_CAPACITY[slot] ?? 1;

/** Stackable item types that can be tracked as Supplies. Clothing stacks are not supplies. */
export const SUPPLY_TYPES = ['ammo', 'gear', 'drug'];
export const supplyKey = (type, name) => `${type}|${name}`;
export const splitKey = (key) => { const i = key.indexOf('|'); return { type: key.slice(0, i), name: key.slice(i + 1) }; };

const rid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

/** Fallback slot when only the item type is known (migrated entry whose item is gone). */
export const fallbackSlot = (type) => ({ weapon: 'weapon', armor: 'armorBody', clothing: 'jacket', gear: 'gear' })[type] ?? 'jacket';

/* ------------------------------------------------------------------ */
/* Schema                                                              */
/* ------------------------------------------------------------------ */

export function blankLoadout(name, entries = []) {
  return { id: rid(), name, version: SCHEMA, art: { portrait: null, token: null, apply: true }, entries, supplies: {} };
}

export function entryFromItem(item, st = item.st) {
  return {
    uid: item.uid ?? null, id: item.id, name: item.name, type: item.type, slot: item.slot,
    st: st === 'equipped' ? 'equipped' : 'carried',
    concealed: !!(item.concealable && item.concealed && st !== 'equipped'),
  };
}

/**
 * Convert a 0.2.x preset (`cprLoadoutsV1`, version 4) to schema 5.
 * `resolve(ref)` may return the live normalized item so the entry gets its real slot.
 * The 0.2.x "scope" (full / combat / fashion) is dropped: a loadout is now exactly its entries.
 */
export function migratePreset(preset, resolve = () => null, index = 0) {
  const entries = (preset?.items ?? []).map((ref) => {
    const live = resolve(ref);
    return {
      uid: ref.uid ?? null, id: ref.id ?? null, name: ref.name ?? '(unnamed)', type: ref.type ?? 'clothing',
      slot: live?.slot ?? fallbackSlot(ref.type),
      st: ref.equippedState === 'equipped' ? 'equipped' : 'carried',
      concealed: false,
    };
  });
  return {
    // Deterministic id, so reading the old data twice gives the same loadout.
    id: `v4-${index}-${String(preset?.name ?? 'loadout').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}`,
    name: String(preset?.name ?? 'Loadout'), version: SCHEMA,
    art: { portrait: preset?.art?.portrait || null, token: preset?.art?.token || null, apply: true },
    entries, supplies: {}, migratedFrom: preset?.version ?? 4,
  };
}

/* ------------------------------------------------------------------ */
/* Resolving entries                                                   */
/* ------------------------------------------------------------------ */

/** Find the live item an entry refers to, by UID first, then by the 0.2.x id+name+type fallback. */
export function resolveEntry(entry, pool) {
  if (entry.uid) {
    const hits = pool.filter((i) => i.uid === entry.uid);
    if (hits.length === 1) return { item: hits[0], status: 'ok' };
    if (hits.length > 1) return { item: null, status: 'duplicate', hits };
  }
  const hits = pool.filter((i) => i.id && i.id === entry.id && i.name === entry.name && i.type === entry.type);
  if (hits.length === 1) return { item: hits[0], status: 'ok' };
  return { item: null, status: hits.length > 1 ? 'duplicate' : 'missing', hits };
}

export function resolveAll(loadout, pool) {
  return (loadout?.entries ?? []).map((entry) => ({ entry, ...resolveEntry(entry, pool) }));
}

export function readiness(loadout, pool) {
  const res = resolveAll(loadout, pool);
  const inStash = res.filter((r) => r.item && r.item.where !== 'char').length;
  const missing = res.filter((r) => r.status === 'missing').length;
  const duplicate = res.filter((r) => r.status === 'duplicate').length;
  const parts = [];
  if (inStash) parts.push(`${inStash} in a Stash`);
  if (missing) parts.push(`${missing} not found`);
  if (duplicate) parts.push(`${duplicate} exist${duplicate === 1 ? 's' : ''} twice`);
  return { inStash, missing, duplicate, text: parts.join(' · ') || 'Ready', level: duplicate || missing ? 'bad' : inStash ? 'stash' : 'ok' };
}

/** Entries of one slot in order; index = slot position. */
export const entriesInSlot = (loadout, slot) => (loadout?.entries ?? []).filter((e) => e.slot === slot);

/* ------------------------------------------------------------------ */
/* Editing (each returns a new loadout)                                */
/* ------------------------------------------------------------------ */

const clone = (x) => JSON.parse(JSON.stringify(x));

/** Put `item` in `slot` at `pos`; replaces whatever was there. Weapons are appended. */
export function setSlot(loadout, slot, pos, item, st = 'equipped') {
  const next = clone(loadout);
  const without = next.entries.filter((e) => !(e.uid && e.uid === item.uid) && !(e.id === item.id && e.name === item.name && e.type === item.type));
  if (LIST_SLOTS.includes(slot)) { next.entries = [...without, entryFromItem(item, item.st === 'equipped' ? 'equipped' : st)]; return next; }
  const old = without.filter((e) => e.slot === slot)[pos];
  const entry = { ...entryFromItem(item, st), slot };
  if (old) next.entries = without.map((e) => (e === old ? entry : e));
  else next.entries = [...without, entry];
  return next;
}

export function clearSlot(loadout, slot, pos) {
  const next = clone(loadout);
  const old = next.entries.filter((e) => e.slot === slot)[pos];
  if (old) next.entries = next.entries.filter((e) => e !== old);
  return next;
}

const sameEntry = (a, key) => (key.uid ? a.uid === key.uid : a.id === key.id && a.name === key.name);

export function removeEntry(loadout, key) {
  const next = clone(loadout);
  next.entries = next.entries.filter((e) => !sameEntry(e, key));
  return next;
}

/** Equipped means in hand, so it can't stay concealed. */
export function setEntryState(loadout, key, st) {
  const next = clone(loadout);
  next.entries = next.entries.map((e) => (sameEntry(e, key) ? { ...e, st, concealed: st === 'equipped' ? false : e.concealed } : e));
  return next;
}

export function toggleConcealed(loadout, key) {
  const next = clone(loadout);
  next.entries = next.entries.map((e) => (sameEntry(e, key) && e.st !== 'equipped' ? { ...e, concealed: !e.concealed } : e));
  return next;
}

/**
 * "Copy what I'm wearing": every managed item on the character, keeping art and supplies.
 * Gear counts only when Equipped (an Agent, a backpack); carried gear like a flashlight stays out.
 */
export function fromCurrent(loadout, charItems) {
  const next = clone(loadout);
  // 0.3.5: packed items belong to their bag and travel with it, so they aren't listed on their own.
  // 0.4.1: goods held for a Fixer's deal are somebody else's and are never saved.
  next.entries = charItems.filter((i) => i.slot && !i.packedIn && !i.held && (i.slot !== 'gear' || i.st === 'equipped')).map((i) => entryFromItem(i, i.st === 'equipped' ? 'equipped' : 'carried'));
  return next;
}

/** 0.3.13: lowest and highest total a damage formula can roll ("3d6+2" → 5–20), or null when it isn't plain dice. */
export function damageRange(formula, bonus = 0) {
  const s = String(formula ?? '').replace(/\s+/g, '');
  if (!/^[+-]?(\d*d\d+|\d+)([+-](\d*d\d+|\d+))*$/i.test(s) || !/d/i.test(s)) return null;
  let min = Number(bonus) || 0; let max = min;
  for (const [, sign, n, die, flat] of s.matchAll(/([+-]?)(?:(\d*)d(\d+)|(\d+))/gi)) {
    const k = sign === '-' ? -1 : 1;
    if (die === undefined) { min += k * Number(flat); max += k * Number(flat); continue; }
    const dice = n === '' ? 1 : Number(n); const lo = dice; const hi = dice * Number(die);
    min += k > 0 ? lo : -hi; max += k > 0 ? hi : -lo;
  }
  return { min: Math.max(0, min), max: Math.max(0, max) };
}

export function duplicateLoadout(loadout, names) {
  const next = clone(loadout);
  next.id = rid();
  let name = `${loadout.name} (copy)`; let n = 2;
  while (names.includes(name)) name = `${loadout.name} (copy ${n++})`;
  next.name = name;
  return next;
}

export function setTarget(loadout, key, value) {
  const next = clone(loadout);
  next.supplies ??= {};
  if (value === null || value <= 0) delete next.supplies[key];
  else next.supplies[key] = Math.max(1, Math.floor(value));
  return next;
}

/** − / + on a tracked row: never below 1 (untracking is its own × button). */
export function stepTarget(loadout, key, step) {
  const now = loadout?.supplies?.[key];
  if (now === undefined) return loadout;
  return setTarget(loadout, key, Math.max(1, now + Number(step || 0)));
}

/* ------------------------------------------------------------------ */
/* Gear up planning                                                    */
/* ------------------------------------------------------------------ */

/**
 * Plan a gear up. Nothing here touches Foundry; the executor carries it out.
 * @param {object} o
 * @param {object} o.loadout
 * @param {Array}  o.pool       normalized items on the character and every linked Stash
 * @param {'stash'|'equip'} o.mode
 * @param {object} o.choices    per-item 'keep' | 'store', keyed by uid or id
 * @param {string|null} o.leftStash  Stash id leftovers go to
 * @param {'keep'|'store'} [o.defaultChoice]
 */
export function planGearUp({ loadout, pool, mode, choices = {}, leftStash = null, defaultChoice = 'store' }) {
  const res = resolveAll(loadout, pool);
  const ok = res.filter((r) => r.status === 'ok');
  const missing = res.filter((r) => r.status === 'missing').map((r) => r.entry);
  const duplicate = res.filter((r) => r.status === 'duplicate').map((r) => r.entry);
  const offChar = ok.filter((r) => r.item.where !== 'char');
  // 0.3.5 (Go-Bag): an item packed in a bag that is moving too travels inside it (contents ride along).
  const inMoving = (item, movingIds) => {
    const byId = new Map(pool.filter((i) => i.where === item.where).map((i) => [i.id, i]));
    let bag = item.packedIn; const seen = new Set();
    while (bag && !seen.has(bag)) { if (movingIds.has(bag)) return bag; seen.add(bag); bag = byId.get(bag)?.packedIn ?? null; }
    return null;
  };
  const offIds = new Set(offChar.map((r) => r.item.id));
  const ridesIn = mode === 'stash' ? offChar.filter((r) => inMoving(r.item, offIds)) : [];
  const retrieve = mode === 'stash' ? offChar.filter((r) => !ridesIn.includes(r)).map((r) => ({ item: r.item, entry: r.entry })) : [];
  const ridesAlong = ridesIn.map((r) => ({ item: r.item, entry: r.entry, bag: inMoving(r.item, offIds) }));
  const skipped = mode === 'equip' ? offChar.map((r) => r.entry) : [];
  const usedIds = new Set(ok.map((r) => r.item.id));

  const leftovers = pool
    // Gear outside the loadout is never offered for storing: only what the loadout lists is touched.
    // 0.3.5: a packed item is stowed, not worn: it stays in its bag (Lawless, 2026-12-20).
    // 0.4.1: goods held for a Fixer's deal aren't asked about, stored or put away.
    .filter((i) => i.where === 'char' && i.slot && i.slot !== 'gear' && !usedIds.has(i.id) && !i.packedIn && !i.held)
    .map((item) => {
      const stack = Number(item.amount ?? 1) > 1;
      // Choices may be keyed by UID or (before a UID was assigned) by item id.
      let decision = mode === 'equip' || !leftStash ? 'keep' : ((item.uid && choices[item.uid]) || choices[item.id] || defaultChoice);
      if (stack) decision = 'keep';
      return { item, decision, forced: stack ? 'stacked' : mode === 'equip' ? 'equip-only' : !leftStash ? 'no-stash' : null };
    });

  const store = leftovers.filter((l) => l.decision === 'store').map((l) => ({ item: l.item, to: leftStash }));
  // A bag being stored takes its contents along, except loadout items packed in it: those come out first and stay.
  const storeIds = new Set(store.map((s) => s.item.id));
  const unpackFirst = pool.filter((i) => i.where === 'char' && usedIds.has(i.id) && inMoving(i, storeIds)).map((i) => ({ item: i, bag: inMoving(i, storeIds) }));

  // Final states, applied after the moves. `sourceId` lets the executor map retrieved copies.
  const patches = ok
    .filter((r) => mode === 'stash' || r.item.where === 'char')
    .map((r) => ({
      sourceId: r.item.id, uid: r.item.uid, name: r.item.name, st: r.entry.st,
      concealed: r.entry.st === 'equipped' ? false : !!(r.item.concealable && r.entry.concealed),
      concealable: !!r.item.concealable,
    }));
  for (const l of leftovers) {
    if (l.decision === 'keep' && l.item.st === 'equipped') {
      patches.push({ sourceId: l.item.id, uid: l.item.uid, name: l.item.name, st: 'carried', concealed: !!l.item.concealed, concealable: !!l.item.concealable });
    }
  }
  return { retrieve, ridesAlong, skipped, missing, duplicate, leftovers, store, unpackFirst, patches, blocked: duplicate.length > 0 };
}

/* ------------------------------------------------------------------ */
/* Supplies                                                            */
/* ------------------------------------------------------------------ */

const sum = (xs) => xs.reduce((a, b) => a + Number(b.amount || 0), 0);

/** Per-key totals: { key: { type, name, char, [stashId]: n } } */
export function supplyTotals(stacks) {
  const t = {};
  for (const s of stacks) {
    t[s.key] ??= { key: s.key, type: s.type, name: s.name, char: 0, img: s.img };
    t[s.key][s.where] = (t[s.key][s.where] ?? 0) + Number(s.amount || 0);
  }
  return t;
}

/**
 * Plan supply moves. kind: 'restock' | 'unload' | 'both'.
 * Restock fills each tracked stack up to its target from `stashId`, moving what's there if short.
 * Unload returns surplus over target, plus untracked AMMO only (picked-up rounds); never untracked gear or drugs.
 * Gear up passes untracked:false so it never sweeps ammo a loadout doesn't track; only the explicit Unload button does.
 */
export function planSupplies({ targets = {}, stacks, stashId, kind = 'both', untracked = true }) {
  const totals = supplyTotals(stacks);
  const ops = []; const short = [];
  if (!stashId) return { ops, short };
  if (kind !== 'unload') {
    for (const [key, target] of Object.entries(targets)) {
      const have = totals[key]?.char ?? 0; const avail = totals[key]?.[stashId] ?? 0;
      const need = target - have;
      if (need <= 0) continue;
      const n = Math.min(need, avail);
      const { name } = splitKey(key);
      if (n > 0) ops.push({ key, name, n, from: stashId, to: 'char' });
      if (n < need) short.push({ key, name, short: need - n });
    }
  }
  if (kind !== 'restock') {
    for (const t of Object.values(totals)) {
      if (!t.char) continue;
      const target = targets[t.key];
      const extra = target !== undefined ? t.char - target : (untracked && t.type === 'ammo' ? t.char : 0);
      if (extra > 0) ops.push({ key: t.key, name: t.name, n: extra, from: 'char', to: stashId });
    }
  }
  return { ops, short };
}

/** Rows for the Supplies panel: tracked first, then untracked ammo on the character as "extra". */
export function supplyRows(targets = {}, stacks) {
  const totals = supplyTotals(stacks);
  const rows = Object.entries(targets).map(([key, target]) => {
    const t = totals[key]; const { type, name } = splitKey(key);
    const have = t?.char ?? 0;
    return { key, type, name, have, target, tracked: true, level: have < target ? 'short' : have > target ? 'over' : 'full' };
  });
  for (const t of Object.values(totals)) {
    if (targets[t.key] !== undefined || !t.char || t.type !== 'ammo') continue;
    rows.push({ key: t.key, type: t.type, name: t.name, have: t.char, target: null, tracked: false, level: 'extra' });
  }
  return rows;
}

/** Untracked supply stacks anywhere (character or Stashes), for "+ Add supply". */
export function addableSupplies(targets = {}, stacks, stashNames = {}, excludeKeys = new Set()) {
  const totals = supplyTotals(stacks);
  return Object.values(totals)
    .filter((t) => targets[t.key] === undefined && !excludeKeys.has(t.key) && !(t.type === 'ammo' && t.char))
    .map((t) => ({
      key: t.key, name: t.name, type: t.type,
      where: [t.char ? `${t.char} on you` : null, ...Object.entries(stashNames).filter(([id]) => t[id]).map(([id, n]) => `${t[id]} in ${n}`)].filter(Boolean).join(', ') || 'none left',
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/* ------------------------------------------------------------------ */
/* Worn loadout: what changed since it was geared up                   */
/* ------------------------------------------------------------------ */

const ST_LABEL = { equipped: 'Equipped', carried: 'Carried', owned: 'Owned' };

/**
 * Compare a loadout with what the character actually has on.
 * Returns { changes: [{ name, text }], count }. Pure; `stashName(id)` formats Stash names.
 * Counted: loadout items not on the character, a different Equipped/Carried state, a different
 * concealment, and weapons/armor/clothing Equipped on the character that the loadout doesn't list.
 * Gear the loadout doesn't list is ignored (characters carry lots of it).
 */
export function wornDiff(loadout, pool, stashName = (id) => id) {
  const changes = []; let missing = 0;
  const res = resolveAll(loadout, pool);
  for (const r of res) {
    const e = r.entry;
    if (r.status === 'missing') { missing += 1; changes.push({ name: e.name, text: 'could not locate on you or in a linked Stash', missing: true }); continue; }
    if (r.status === 'duplicate') { changes.push({ name: e.name, text: 'exists twice, fix that first' }); continue; }
    const it = r.item;
    if (it.where !== 'char') { changes.push({ name: e.name, text: `in ${stashName(it.where)}` }); continue; }
    const want = e.st === 'equipped' ? 'equipped' : 'carried';
    if (it.st !== want) { changes.push({ name: e.name, text: `${ST_LABEL[it.st] ?? it.st}, loadout says ${ST_LABEL[want]}` }); continue; }
    if (it.concealable && want === 'carried' && !!it.concealed !== !!e.concealed) changes.push({ name: e.name, text: e.concealed ? 'visible, loadout says concealed' : 'concealed, loadout says visible' });
  }
  const used = new Set(res.filter((r) => r.item).map((r) => r.item.id));
  for (const i of pool) {
    if (i.where !== 'char' || !i.slot || i.slot === 'gear' || used.has(i.id) || i.st !== 'equipped' || i.held) continue;
    changes.push({ name: i.name, text: 'Equipped, not in this loadout' });
  }
  return { changes, count: changes.length, missing, different: changes.length - missing };
}

/**
 * 0.3.16: what gear up will really do to the character's gear, for the preview. `plan` comes from planGearUp.
 * Returns [{ head, names }]: Draw / Put on / Put away / Take off / Conceal / Make visible. Items that are
 * already as saved aren't listed.
 */
export function stateChanges(plan, pool) {
  const out = { draw: [], wear: [], away: [], off: [], hide: [], show: [] };
  const byId = new Map(pool.map((i) => [i.id, i]));
  for (const p of plan.patches) {
    const it = byId.get(p.sourceId); if (!it) continue;
    const hand = it.slot === 'weapon' || it.slot === 'shield'; const on = it.where === 'char' && it.st === 'equipped';
    if (p.st === 'equipped') { if (!on) (hand ? out.draw : out.wear).push(p.name); continue; }
    if (on) { (hand ? out.away : out.off).push(p.concealable && p.concealed ? `${p.name} (concealed)` : p.name); continue; }
    if (p.concealable && !!it.concealed !== !!p.concealed) (p.concealed ? out.hide : out.show).push(p.name);
  }
  return [['Draw', out.draw], ['Put on', out.wear], ['Put away', out.away], ['Take off', out.off], ['Conceal', out.hide], ['Make visible', out.show]]
    .filter(([, names]) => names.length).map(([head, names]) => ({ head, names }));
}

/**
 * 0.3.16: the line under the picture. different = gear that changes, asks = carried extras gear up asks about,
 * inStash = how many come from a Stash, missing = not found, duplicate = exists twice, art = a new picture to put on.
 */
export function gearUpLine({ different = 0, asks = 0, inStash = 0, missing = 0, duplicate = 0, art = false, name = '' }) {
  if (duplicate) return `${duplicate} item${duplicate === 1 ? ' exists' : 's exist'} twice: fix that first`;
  const did = [];
  if (different) did.push(`changes ${different}${!inStash ? '' : inStash === different ? ' (from a Stash)' : ` (${inStash} from a Stash)`}`);
  if (asks) did.push(`asks about ${asks}`);
  if (!did.length && art) did.push('changes only the picture');
  if (did.length) return `GEAR UP ${[...did, ...(missing ? [`skips ${missing} not found`] : [])].join(', ')}`;
  return missing ? `Nothing to change. ${missing} not found.` : `Nothing to change, ${name} has this on`;
}

/**
 * True when "SET LOADOUT" would change the saved loadout: its items, Equipped/Carried states or
 * concealment differ from what's on the character now (carried extras like a shield count too).
 */
export function planDiffersFromCurrent(loadout, charItems) {
  const sig = (es) => es.map((e) => `${e.uid || e.id}|${e.st}|${e.concealed ? 1 : 0}`).sort().join('\n');
  return sig(loadout?.entries ?? []) !== sig(fromCurrent(loadout ?? { entries: [] }, charItems).entries);
}

/* ------------------------------------------------------------------ */
/* Inventory panel                                                     */
/* ------------------------------------------------------------------ */

/**
 * Group what's on the character that the window doesn't already show.
 * items: [{ id, name, type, st, amount, key }]; shownIds: item ids shown in slots/weapons/gear;
 * trackedKeys: supply keys shown in Supplies.
 */
export function inventoryGroups(items, shownIds = new Set(), trackedKeys = new Set()) {
  // 0.3.6: no Owned group; on a character Owned counts as Carried (Lawless, 2026-12-20).
  const order = ['equipped', 'carried'];
  const label = { equipped: 'Equipped', carried: 'Carried' };
  const groups = Object.fromEntries(order.map((k) => [k, []]));
  for (const i of items) {
    if (shownIds.has(i.id) || (i.key && trackedKeys.has(i.key))) continue;
    groups[i.st === 'equipped' ? 'equipped' : 'carried'].push(i);
  }
  return order.filter((k) => groups[k].length).map((k) => ({ st: k, label: label[k], items: groups[k].sort((a, b) => a.name.localeCompare(b.name)) }));
}

export const _test = { sum };
