/**
 * CPR Loadout Manager 0.3.10 — journaled supply moves (partial stacks of ammo / gear / drugs).
 *
 * Rules:
 *  - Stacks are never deleted: a loaded weapon can reference the same ammo item, and RED keeps
 *    the loose count in system.amount. A stack can sit at 0.
 *  - We merge stacks ourselves (RED only auto-merges when a character sheet happens to be open).
 *  - Order: grow the destination, then shrink the source, journaling each step on the character.
 *    An interrupted move can be completed or rolled back from Recovery.
 */
import { NS, supplyStacks } from './adapter.js';
import { journal as transferJournal, setFlagQuiet, unsetFlagQuiet } from './native-transfer.js';

export const SUPPLY_TX = 'cprLoadoutSupplyTxV1';
export const supplyJournal = (actor) => actor?.getFlag(NS, SUPPLY_TX) ?? null;
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };
const amountOf = (actor, id) => Number(actor?.items.get(id)?.system?.amount ?? NaN);
const stacksFor = (actor, key) => supplyStacks(actor, '').filter((s) => s.key === key).map((s) => actor.items.get(s.id));

/**
 * Move `n` units of the stack `key` between the character and one Stash.
 * @param {Actor} character
 * @param {Actor} stash
 * @param {{key:string,name:string,n:number,from:string,to:string}} op  from/to are 'char' or the stash id
 */
export async function moveSupply(character, stash, op) {
  assert(character?.isOwner && stash?.isOwner, 'You need Owner permission on both the character and the Stash.');
  assert(!supplyJournal(character) && !transferJournal(character), 'An unfinished transfer is recorded. Open Recovery first.');
  const n = Math.floor(Number(op.n));
  assert(n > 0, 'Nothing to move.');
  const src = op.from === 'char' ? character : stash;
  const dst = op.to === 'char' ? character : stash;
  assert(src.id !== dst.id, 'Source and destination are the same.');

  const srcStacks = stacksFor(src, op.key).sort((a, b) => Number(b.system.amount) - Number(a.system.amount));
  const total = srcStacks.reduce((t, i) => t + Number(i.system.amount || 0), 0);
  assert(total >= n, `${src.name} only has ${total} ${op.name}.`);
  const dstStacks = stacksFor(dst, op.key).sort((a, b) => Number(b.system.amount) - Number(a.system.amount));
  const target = dstStacks[0] ?? null;

  const tx = {
    version: 1, kind: 'supply', phase: 'prepared', characterId: character.id,
    srcActorId: src.id, dstActorId: dst.id, key: op.key, name: op.name, n,
    srcBefore: Object.fromEntries(srcStacks.map((i) => [i.id, Number(i.system.amount)])),
    dstBefore: target ? { id: target.id, amount: Number(target.system.amount) } : null,
    dstIdsBefore: dst.items.map((i) => i.id), createdId: null, started: Date.now(),
  };
  await setFlagQuiet(character, SUPPLY_TX, tx);

  // 1. Grow the destination.
  if (target) {
    await dst.updateEmbeddedDocuments('Item', [{ _id: target.id, 'system.amount': tx.dstBefore.amount + n }]);
  } else {
    const payload = srcStacks[0].toObject();
    delete payload._id;
    if (payload.flags) {
      delete payload.flags.cprInstallTree;                                   // RED 0.92
      if (payload.flags[game.system.id]) delete payload.flags[game.system.id].cprInstallTree; // RED 0.93
      if (payload.flags.world) delete payload.flags.world.cprLoadoutUID;
    }
    payload.system.amount = n;
    if (payload.system.equipped !== undefined) payload.system.equipped = op.to === 'char' ? 'carried' : payload.system.equipped;
    await dst.createEmbeddedDocuments('Item', [payload], { CPRsplitStack: true });
    const created = dst.items.filter((i) => !tx.dstIdsBefore.includes(i.id) && i.name === op.name);
    assert(created.length === 1, `Expected one new ${op.name} stack on ${dst.name}; found ${created.length}. Open Recovery.`);
    tx.createdId = created[0].id;
  }
  const dstId = target?.id ?? tx.createdId;
  assert(amountOf(dst, dstId) === (tx.dstBefore?.amount ?? 0) + n, `${dst.name} didn't receive ${n} ${op.name}. Open Recovery.`);
  tx.phase = 'added';
  await setFlagQuiet(character, SUPPLY_TX, tx);

  // 2. Shrink the source, largest stack first. Never delete.
  let left = n; const updates = [];
  for (const s of srcStacks) {
    if (!left) break;
    const have = Number(s.system.amount); const take = Math.min(have, left);
    if (take > 0) { updates.push({ _id: s.id, 'system.amount': have - take }); left -= take; }
  }
  await src.updateEmbeddedDocuments('Item', updates);
  const after = srcStacks.reduce((t, i) => t + amountOf(src, i.id), 0);
  assert(after === total - n, `${src.name} didn't lose exactly ${n} ${op.name}. Open Recovery.`);
  await unsetFlagQuiet(character, SUPPLY_TX);
  return { moved: n };
}

/** Run several moves in order; stops at the first failure. */
export async function runSupplyOps(character, stash, ops, onStep = () => {}) {
  let i = 0;
  for (const op of ops) {
    onStep(i, op);
    await moveSupply(character, stash, op);
    i += 1;
  }
  return i;
}

/**
 * Inspect or repair an interrupted supply move.
 * perform: null (inspect) | 'complete' (finish shrinking the source) | 'rollback' (undo the destination)
 */
export async function recoverSupply(character, { perform = null } = {}) {
  const tx = supplyJournal(character);
  if (!tx) return { status: 'clean', message: 'No unfinished supply move.' };
  const src = game.actors.get(tx.srcActorId); const dst = game.actors.get(tx.dstActorId);
  if (!src || !dst) return { status: 'manual', message: 'The source or destination actor no longer exists. Check both by hand, then clear.' };
  const srcBeforeTotal = Object.values(tx.srcBefore).reduce((a, b) => a + b, 0);
  const srcNow = Object.keys(tx.srcBefore).reduce((t, id) => t + (amountOf(src, id) || 0), 0);
  const dstId = tx.dstBefore?.id ?? tx.createdId ?? dst.items.find((i) => !tx.dstIdsBefore.includes(i.id) && i.name === tx.name)?.id;
  const dstNow = dstId ? amountOf(dst, dstId) : 0;
  const dstBefore = tx.dstBefore?.amount ?? 0;
  const added = dstNow - dstBefore; const removed = srcBeforeTotal - srcNow;
  const desc = `${tx.name}: ${dst.name} gained ${added}, ${src.name} lost ${removed} (move was ${tx.n}).`;

  if (added === 0 && removed === 0) {
    if (perform) await unsetFlagQuiet(character, SUPPLY_TX);
    return { status: 'clear', message: `${desc} Nothing changed; safe to clear.` };
  }
  if (added === tx.n && removed === tx.n) {
    if (perform) await unsetFlagQuiet(character, SUPPLY_TX);
    return { status: 'complete', message: `${desc} The move finished; only the record is left.` };
  }
  if (added === tx.n && removed === 0) {
    if (perform === 'complete') {
      let left = tx.n; const updates = [];
      for (const [id] of Object.entries(tx.srcBefore).sort((a, b) => b[1] - a[1])) {
        const have = amountOf(src, id); const take = Math.min(have, left);
        if (take > 0) { updates.push({ _id: id, 'system.amount': have - take }); left -= take; }
      }
      assert(left === 0, 'Not enough left in the source to finish; check by hand.');
      await src.updateEmbeddedDocuments('Item', updates);
      await unsetFlagQuiet(character, SUPPLY_TX);
    } else if (perform === 'rollback') {
      await dst.updateEmbeddedDocuments('Item', [{ _id: dstId, 'system.amount': dstBefore }]);
      await unsetFlagQuiet(character, SUPPLY_TX);
    }
    return { status: 'half', message: `${desc} Finish the move (take ${tx.n} from ${src.name}) or roll it back (remove ${tx.n} from ${dst.name}).` };
  }
  return { status: 'manual', message: `${desc} The amounts don't match a clean state. Fix the counts by hand, then clear the record.` };
}

export async function clearSupplyJournal(character) { await unsetFlagQuiet(character, SUPPLY_TX); }
