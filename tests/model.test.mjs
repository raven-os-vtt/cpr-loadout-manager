// Run: node --test tests/   (Node 18+). Pure-logic tests; no Foundry needed.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../scripts/model.js';

const I = (id, slot, where, st = 'carried', extra = {}) => ({ id, uid: `u-${id}`, name: id, type: slot === 'weapon' ? 'weapon' : slot.startsWith('armor') ? 'armor' : 'clothing', slot, st, where, concealable: false, concealed: false, amount: 1, ...extra });
const S = (id, type, name, amount, where) => ({ id, key: M.supplyKey(type, name), type, name, amount, where });

const pool = [
  I('smg', 'weapon', 'apt'), I('pistol', 'weapon', 'char', 'equipped', { concealable: true }), I('knife', 'weapon', 'char', 'carried', { concealable: true }),
  I('shotgun', 'weapon', 'char'), I('helmet', 'armorHead', 'apt'), I('vest', 'armorBody', 'char', 'equipped'),
  I('tee', 'top', 'char', 'equipped'), I('socks', 'footwear', 'char', 'equipped', { amount: 3 }),
];
const street = { ...M.blankLoadout('Street'), entries: [
  M.entryFromItem(pool[0], 'equipped'), M.entryFromItem(pool[1], 'equipped'), { ...M.entryFromItem(pool[2], 'carried'), concealed: true },
  M.entryFromItem(pool[4], 'equipped'), M.entryFromItem(pool[5], 'equipped'),
  { uid: 'u-gone', id: 'gone', name: 'Smart Glasses', type: 'clothing', slot: 'eyewear', st: 'equipped', concealed: false },
] };

test('readiness counts stash and missing', () => {
  const r = M.readiness(street, pool);
  assert.equal(r.inStash, 2); assert.equal(r.missing, 1); assert.equal(r.text, '2 in a Stash · 1 not found'); assert.equal(r.level, 'bad');
});

test('gear up plan: retrieve, leftovers, stacked clothing kept, concealment', () => {
  const p = M.planGearUp({ loadout: street, pool, mode: 'stash', leftStash: 'apt', choices: { 'u-tee': 'keep' } });
  assert.deepEqual(p.retrieve.map((r) => r.item.id), ['smg', 'helmet']);
  assert.deepEqual(p.missing.map((e) => e.name), ['Smart Glasses']);
  assert.deepEqual(p.store.map((s) => s.item.id), ['shotgun']);
  const socks = p.leftovers.find((l) => l.item.id === 'socks');
  assert.equal(socks.decision, 'keep'); assert.equal(socks.forced, 'stacked');
  const tee = p.patches.find((x) => x.sourceId === 'tee');
  assert.equal(tee.st, 'carried', 'kept equipped leftover drops to carried');
  const knife = p.patches.find((x) => x.sourceId === 'knife');
  assert.equal(knife.concealed, true);
  const pistol = p.patches.find((x) => x.sourceId === 'pistol');
  assert.equal(pistol.concealed, false, 'equipped = in hand = not concealed');
});

test('equip only never moves anything', () => {
  const p = M.planGearUp({ loadout: street, pool, mode: 'equip', leftStash: 'apt' });
  assert.equal(p.retrieve.length, 0); assert.equal(p.store.length, 0);
  assert.deepEqual(p.skipped.map((e) => e.name), ['smg', 'helmet']);
  assert.ok(p.leftovers.every((l) => l.decision === 'keep'));
});

test('duplicate UIDs block the gear up', () => {
  const dupPool = [...pool, { ...pool[0], id: 'smg2', where: 'char' }];
  const p = M.planGearUp({ loadout: street, pool: dupPool, mode: 'stash', leftStash: 'apt' });
  assert.equal(p.blocked, true); assert.equal(p.duplicate.length, 1);
});

test('slot editing: replace, second jewelry slot, clear, weapons append', () => {
  let l = M.blankLoadout('X');
  const ring = I('ring', 'jewelry', 'char'); const chain = I('chain', 'jewelry', 'char'); const watch = I('watch', 'jewelry', 'apt');
  l = M.setSlot(l, 'jewelry', 0, ring); l = M.setSlot(l, 'jewelry', 1, chain);
  assert.deepEqual(M.entriesInSlot(l, 'jewelry').map((e) => e.name), ['ring', 'chain']);
  l = M.setSlot(l, 'jewelry', 1, watch);
  assert.deepEqual(M.entriesInSlot(l, 'jewelry').map((e) => e.name), ['ring', 'watch']);
  l = M.clearSlot(l, 'jewelry', 0);
  assert.deepEqual(M.entriesInSlot(l, 'jewelry').map((e) => e.name), ['watch']);
  l = M.setSlot(l, 'weapon', 0, pool[1]); l = M.setSlot(l, 'weapon', 0, pool[2]);
  assert.equal(M.entriesInSlot(l, 'weapon').length, 2);
  l = M.setEntryState(l, { uid: 'u-knife' }, 'equipped');
  l = M.toggleConcealed(l, { uid: 'u-knife' });
  assert.equal(l.entries.find((e) => e.uid === 'u-knife').concealed, false, 'cannot conceal an equipped weapon');
});

test('migration from 0.2.x presets keeps items and art, drops scope', () => {
  const old = { name: 'Casual', scope: 'fashion', version: 4, art: { token: 't.webp', portrait: 'p.webp' },
    items: [{ id: 'tee', uid: 'u-tee', name: 'tee', type: 'clothing', category: 'fashion', equippedState: 'equipped' }, { id: 'x', uid: null, name: 'Old Hat', type: 'clothing', equippedState: 'owned' }] };
  const l = M.migratePreset(old, (ref) => pool.find((i) => i.id === ref.id));
  assert.equal(l.version, 5); assert.equal(l.art.portrait, 'p.webp'); assert.equal(l.entries[0].slot, 'top');
  assert.equal(l.entries[1].slot, 'jacket'); assert.equal(l.entries[1].st, 'carried');
});

test('supplies: restock fills what it can, reports shortfall', () => {
  const stacks = [S('a', 'ammo', 'HP Basic', 9, 'char'), S('b', 'ammo', 'HP Basic', 60, 'apt'), S('c', 'ammo', 'Frag', 1, 'char'), S('d', 'ammo', 'Frag', 1, 'apt')];
  const { ops, short } = M.planSupplies({ targets: { 'ammo|HP Basic': 16, 'ammo|Frag': 5 }, stacks, stashId: 'apt', kind: 'restock' });
  assert.deepEqual(ops.map((o) => [o.name, o.n]), [['HP Basic', 7], ['Frag', 1]]);
  assert.deepEqual(short.map((s) => [s.name, s.short]), [['Frag', 3]]);
});

test('supplies: unload sends surplus and untracked ammo, never untracked gear', () => {
  const stacks = [S('a', 'ammo', 'HP Basic', 20, 'char'), S('s', 'ammo', 'Shells', 12, 'char'), S('g', 'gear', 'Agent', 1, 'char'), S('m', 'drug', 'Airhypo', 2, 'char')];
  const { ops } = M.planSupplies({ targets: { 'ammo|HP Basic': 16 }, stacks, stashId: 'apt', kind: 'unload' });
  assert.deepEqual(ops.map((o) => [o.name, o.n]).sort(), [['HP Basic', 4], ['Shells', 12]]);
});

test('supply rows and addable list', () => {
  const stacks = [S('a', 'ammo', 'HP Basic', 9, 'char'), S('s', 'ammo', 'Shells', 12, 'char'), S('k', 'gear', 'Smoke', 4, 'apt')];
  const rows = M.supplyRows({ 'ammo|HP Basic': 16 }, stacks);
  assert.deepEqual(rows.map((r) => [r.name, r.level]), [['HP Basic', 'short'], ['Shells', 'extra']]);
  const add = M.addableSupplies({ 'ammo|HP Basic': 16 }, stacks, { apt: 'Apartment' });
  assert.deepEqual(add.map((a) => [a.name, a.where]), [['Smoke', '4 in Apartment']]);
  let l = M.setTarget(M.blankLoadout('X'), 'gear|Smoke', 2); l = M.setTarget(l, 'gear|Smoke', 0);
  assert.deepEqual(l.supplies, {});
});

test('duplicate names', () => {
  const l = M.duplicateLoadout(street, ['Street', 'Street (copy)']);
  assert.equal(l.name, 'Street (copy 2)'); assert.notEqual(l.id, street.id); assert.equal(l.entries.length, street.entries.length);
});

test('gear-up supplies never sweep untracked ammo', () => {
  const stacks = [S('a', 'ammo', 'HP Basic', 20, 'char'), S('s', 'ammo', 'Shells', 12, 'char')];
  const { ops } = M.planSupplies({ targets: { 'ammo|HP Basic': 16 }, stacks, stashId: 'apt', kind: 'both', untracked: false });
  assert.deepEqual(ops.map((o) => [o.name, o.n]), [['HP Basic', 4]]);
});

/* ---------------- 0.3.1 ---------------- */

const G = (id, where, st = 'equipped') => ({ id, uid: `u-${id}`, name: id, type: 'gear', slot: 'gear', st, where, concealable: false, concealed: false, amount: 1 });

test('gear is a list slot and never a leftover', () => {
  let l = M.blankLoadout('Net run');
  l = M.setSlot(l, 'gear', 0, G('Agent', 'char'));
  l = M.setSlot(l, 'gear', 0, G('Radio', 'stash1', 'owned'), 'equipped');
  assert.deepEqual(l.entries.map((e) => e.name), ['Agent', 'Radio']);
  const pool = [G('Agent', 'char'), G('Radio', 'stash1', 'owned'), G('Flashlight', 'char', 'carried'), I('tee', 'top', 'char', 'equipped')];
  const plan = M.planGearUp({ loadout: l, pool, mode: 'stash', leftStash: 'stash1' });
  assert.deepEqual(plan.retrieve.map((r) => r.item.name), ['Radio']);
  assert.deepEqual(plan.leftovers.map((x) => x.item.name), ['tee'], 'flashlight not offered');
});

test('copy what I have on takes Equipped gear only', () => {
  const l = M.fromCurrent(M.blankLoadout('x'), [G('Agent', 'char', 'equipped'), G('Flashlight', 'char', 'carried'), I('knife', 'weapon', 'char', 'carried')]);
  assert.deepEqual(l.entries.map((e) => e.name).sort(), ['Agent', 'knife']);
});

test('wornDiff counts what changed since gear up', () => {
  let l = M.blankLoadout('Street');
  l = M.setSlot(l, 'weapon', 0, I('pistol', 'weapon', 'char', 'equipped'));
  l = M.setSlot(l, 'hat', 0, I('helm', 'hat', 'char', 'equipped'));
  l = M.setSlot(l, 'weapon', 0, I('knife', 'weapon', 'char', 'carried', { concealable: true }), 'carried');
  l = M.toggleConcealed(l, { uid: 'u-knife' });
  const same = [I('pistol', 'weapon', 'char', 'equipped'), I('helm', 'hat', 'char', 'equipped'), I('knife', 'weapon', 'char', 'carried', { concealable: true, concealed: true }), G('Agent', 'char')];
  assert.equal(M.wornDiff(l, same).count, 0, 'gear not in loadout ignored');
  const changed = [I('pistol', 'weapon', 'char', 'carried'), I('helm', 'hat', 'stash1', 'owned'), I('knife', 'weapon', 'char', 'carried', { concealable: true, concealed: false }), I('shades', 'eyewear', 'char', 'equipped')];
  const d = M.wornDiff(l, changed, (id) => `[${id}]`);
  assert.equal(d.count, 4);
  assert.deepEqual(d.changes.map((c) => `${c.name}: ${c.text}`), ['pistol: Carried, loadout says Equipped', 'helm: in [stash1]', 'knife: visible, loadout says concealed', 'shades: Equipped, not in this loadout']);
});

test('stepTarget never goes below 1; setTarget(null) untracks', () => {
  let l = M.setTarget(M.blankLoadout('s'), 'ammo|A', 2);
  l = M.stepTarget(l, 'ammo|A', -1); assert.equal(l.supplies['ammo|A'], 1);
  l = M.stepTarget(l, 'ammo|A', -1); assert.equal(l.supplies['ammo|A'], 1);
  l = M.setTarget(l, 'ammo|A', null); assert.equal(l.supplies['ammo|A'], undefined);
  assert.equal(M.stepTarget(l, 'ammo|A', 1), l, 'untracked key unchanged');
});

test('inventoryGroups hides shown items and tracked supplies', () => {
  const items = [
    { id: 'a', name: 'Agent', type: 'gear', st: 'equipped', key: 'gear|Agent' },
    { id: 'b', name: 'Flashlight', type: 'gear', st: 'carried', key: 'gear|Flashlight' },
    { id: 'c', name: 'HP Ammo', type: 'ammo', st: 'carried', key: 'ammo|HP Ammo' },
    { id: 'd', name: 'Spare Jacket', type: 'clothing', st: 'owned', key: null },
  ];
  const g = M.inventoryGroups(items, new Set(['a']), new Set(['ammo|HP Ammo']));
  // 0.3.6: no Owned group; Owned counts as Carried
  assert.deepEqual(g.map((x) => [x.st, x.items.map((i) => i.name)]), [['carried', ['Flashlight', 'Spare Jacket']]]);
});

test('addableSupplies can exclude gear used as loadout items', () => {
  const stacks = [S('s1', 'gear', 'Agent', 1, 'char'), S('s2', 'gear', 'Flare', 4, 'char')];
  assert.deepEqual(M.addableSupplies({}, stacks, {}, new Set(['gear|Agent'])).map((a) => a.name), ['Flare']);
});

test('planDiffersFromCurrent counts carried extras and state changes', () => {
  const pistol = I('pistol', 'weapon', 'char', 'equipped'); const shield = I('shield', 'shield', 'char', 'carried');
  const l = M.fromCurrent(M.blankLoadout('x'), [pistol]);
  assert.equal(M.planDiffersFromCurrent(l, [pistol]), false);
  assert.equal(M.planDiffersFromCurrent(l, [pistol, shield]), true, 'carried shield not in plan');
  assert.equal(M.planDiffersFromCurrent(l, [{ ...pistol, st: 'carried' }]), true, 'state changed');
  assert.equal(M.planDiffersFromCurrent(l, [pistol, I('cap', 'hat', 'char', 'owned')]), true, '0.3.6: an Owned item counts as Carried');
  assert.equal(M.fromCurrent(M.blankLoadout('y'), [I('cap', 'hat', 'char', 'owned')]).entries[0].st, 'carried', 'copied as Carried');
});

/* 0.3.5 Go-Bag: contents ride along with their bag; packed extras stay in the bag; loadout items come out first. */
test('go-bag: item packed in a retrieved bag rides along instead of moving alone', () => {
  const bp = { ...I('pack', 'weapon', 'apt'), type: 'gear', slot: 'gear', bag: true };
  const gun = I('holdout', 'weapon', 'apt', 'carried', { packedIn: 'pack' });
  const p0 = [bp, gun, I('vest', 'armorBody', 'char', 'equipped')];
  const l = { ...M.blankLoadout('Run'), entries: [M.entryFromItem(bp, 'carried'), M.entryFromItem(gun, 'carried'), M.entryFromItem(p0[2], 'equipped')] };
  const p = M.planGearUp({ loadout: l, pool: p0, mode: 'stash', leftStash: 'apt' });
  assert.deepEqual(p.retrieve.map((r) => r.item.id), ['pack']);
  assert.deepEqual(p.ridesAlong.map((r) => [r.item.id, r.bag]), [['holdout', 'pack']]);
  assert.ok(p.patches.some((x) => x.sourceId === 'holdout'), 'ride-along still gets its loadout state');
});

test('go-bag: packed extra is not a leftover; a stored bag gives back loadout items first', () => {
  const jacket = I('jacket', 'jacket', 'char', 'equipped', { bag: true });
  const spare = I('spare', 'weapon', 'char', 'carried', { packedIn: 'jacket' });
  const keepGun = I('keep', 'weapon', 'char', 'carried', { packedIn: 'jacket' });
  const p0 = [jacket, spare, keepGun];
  const l = { ...M.blankLoadout('Formal'), entries: [M.entryFromItem(keepGun, 'carried')] };
  const p = M.planGearUp({ loadout: l, pool: p0, mode: 'stash', leftStash: 'apt', defaultChoice: 'store' });
  assert.deepEqual(p.leftovers.map((x) => x.item.id), ['jacket']);
  assert.deepEqual(p.store.map((s) => s.item.id), ['jacket']);
  assert.deepEqual(p.unpackFirst.map((u) => [u.item.id, u.bag]), [['keep', 'jacket']]);
});

test('go-bag: without bags the plan is unchanged', () => {
  const p = M.planGearUp({ loadout: street, pool, mode: 'stash', leftStash: 'apt', choices: { 'u-tee': 'keep' } });
  assert.deepEqual(p.ridesAlong, []); assert.deepEqual(p.unpackFirst, []);
});

test('go-bag: copying what you have on leaves packed items to their bag', () => {
  const pack = { ...I('pack', 'weapon', 'char', 'equipped'), type: 'gear', slot: 'gear', bag: true };
  const knife = I('knife', 'weapon', 'char', 'carried', { packedIn: 'pack' });
  const l = M.fromCurrent(M.blankLoadout('x'), [pack, knife, I('bat', 'weapon', 'char')]);
  assert.deepEqual(l.entries.map((e) => e.name), ['pack', 'bat']);
});

test('damage range: plain dice, flat bonuses, not-plain formulas', () => {
  assert.deepEqual(M.damageRange('3d6'), { min: 3, max: 18 });
  assert.deepEqual(M.damageRange('2d6 +4'), { min: 6, max: 16 });
  assert.deepEqual(M.damageRange('4d6', 2), { min: 6, max: 26 });
  assert.deepEqual(M.damageRange('1d6-2'), { min: 0, max: 4 });
  assert.equal(M.damageRange('2d6 + @stats.body'), null);
  assert.equal(M.damageRange(''), null); assert.equal(M.damageRange('5'), null);
});

/* ---------------- 0.3.16: clearer words ---------------- */

test('0.3.16 wornDiff keeps missing items apart from real differences', () => {
  const d = M.wornDiff(street, pool);
  assert.equal(d.missing, 1); assert.equal(d.different, d.count - 1);
  assert.equal(d.changes.find((c) => c.name === 'Smart Glasses').text, 'could not locate on you or in a linked Stash');
  // Kieran's screenshot: three items missing, everything else on. Nothing differs.
  const l = { ...M.blankLoadout('x'), entries: ['a', 'b', 'c'].map((n) => ({ uid: `u-${n}-gone`, id: n, name: n, type: 'clothing', slot: 'jacket', st: 'equipped' })) };
  const e = M.wornDiff(l, []); assert.equal(e.count, 3); assert.equal(e.different, 0); assert.equal(e.missing, 3);
});

test('0.3.16 stateChanges lists only what gear up really changes', () => {
  const eddies = I('Miss Eddies', 'weapon', 'char', 'equipped', { concealable: true });
  const hat = I('Hat', 'hat', 'char', 'carried'); const tee = I('Tee', 'top', 'char', 'equipped'); const smg = I('SMG', 'weapon', 'apt'); const chain = I('Chain', 'jewelry', 'char', 'equipped');
  const knife = I('Knife', 'weapon', 'char', 'carried', { concealable: true, concealed: true });
  const p = [eddies, hat, tee, smg, chain, knife];
  const l = { ...M.blankLoadout('x'), entries: [{ ...M.entryFromItem(eddies, 'carried'), concealed: true }, M.entryFromItem(hat, 'equipped'), M.entryFromItem(tee, 'equipped'), M.entryFromItem(smg, 'equipped'), { ...M.entryFromItem(knife, 'carried'), concealed: false }] };
  const plan = M.planGearUp({ loadout: l, pool: p, mode: 'stash', leftStash: 'apt', choices: { 'u-Chain': 'keep' } });
  assert.deepEqual(M.stateChanges(plan, p), [{ head: 'Draw', names: ['SMG'] }, { head: 'Put on', names: ['Hat'] }, { head: 'Put away', names: ['Miss Eddies (concealed)'] }, { head: 'Take off', names: ['Chain'] }, { head: 'Make visible', names: ['Knife'] }]);
  const same = M.fromCurrent(M.blankLoadout('y'), p.filter((i) => i.where === 'char'));
  assert.deepEqual(M.stateChanges(M.planGearUp({ loadout: same, pool: p, mode: 'stash', leftStash: 'apt' }), p), []);
});

test('0.3.16 gearUpLine says what gear up will do', () => {
  assert.equal(M.gearUpLine({ missing: 3 }), 'Nothing to change. 3 not found.');
  assert.equal(M.gearUpLine({ different: 1, missing: 3 }), 'GEAR UP changes 1, skips 3 not found');
  assert.equal(M.gearUpLine({ different: 3, inStash: 2 }), 'GEAR UP changes 3 (2 from a Stash)');
  assert.equal(M.gearUpLine({ different: 2, inStash: 2 }), 'GEAR UP changes 2 (from a Stash)');
  assert.equal(M.gearUpLine({ different: 3, asks: 1, missing: 2 }), 'GEAR UP changes 3, asks about 1, skips 2 not found');
  assert.equal(M.gearUpLine({ art: true }), 'GEAR UP changes only the picture');
  assert.equal(M.gearUpLine({ name: 'Ivars' }), 'Nothing to change, Ivars has this on');
  assert.equal(M.gearUpLine({ duplicate: 1, different: 4 }), '1 item exists twice: fix that first');
});

test('0.4.1: goods held for a deal stay out of loadouts and are never asked about', () => {
  const mine = I('pistol', 'weapon', 'char', 'equipped'), held = I('rifle', 'weapon', 'char', 'carried', { held: true }), worn = I('coat', 'jacket', 'char', 'equipped', { held: true });
  const saved = M.fromCurrent(M.blankLoadout('A'), [mine, held, worn]);
  assert.deepEqual(saved.entries.map((e) => e.name), ['pistol']);
  const p = M.planGearUp({ loadout: saved, pool: [mine, held, worn], mode: 'stash', leftStash: 'apt' });
  assert.deepEqual(p.leftovers, []); assert.deepEqual(p.store, []);
  assert.equal(p.patches.some((x) => x.sourceId === 'coat' || x.sourceId === 'rifle'), false);
  assert.equal(M.wornDiff(saved, [mine, held, worn]).count, 0);
  assert.equal(M.planDiffersFromCurrent(saved, [mine, held, worn]), false);
});

