// 0.4.0: which documents leave when a loaded gun moves. Two guns may be loaded from the same stack of rounds.
import test from 'node:test';
import assert from 'node:assert/strict';
import { leavingIds } from '../scripts/native-transfer.js';

const item = (id, type, list = [], amount) => ({ id, name: id, type, system: { installedItems: { list }, amount } });
const owner = (...items) => ({ items });

test('rounds left in the stack stay behind', () => {
  const gun = item('gun', 'weapon', ['ammo', 'scope']), ammo = item('ammo', 'ammo', [], 40), scope = item('scope', 'itemUpgrade');
  assert.deepEqual(leavingIds(gun, [ammo, scope], owner(gun, ammo, scope)), ['gun', 'scope']);
});
test('an empty stack only this gun uses goes with it', () => {
  const gun = item('gun', 'weapon', ['ammo']), ammo = item('ammo', 'ammo', [], 0);
  assert.deepEqual(leavingIds(gun, [ammo], owner(gun, ammo)), ['gun', 'ammo']);
});
test('an empty stack another gun is loaded from stays', () => {
  const gun = item('gun', 'weapon', ['ammo']), other = item('other', 'weapon', ['ammo']), ammo = item('ammo', 'ammo', [], 0);
  assert.deepEqual(leavingIds(gun, [ammo], owner(gun, other, ammo)), ['gun']);
});
test('a stack only an attachment of the same gun uses goes too', () => {
  const gun = item('gun', 'weapon', ['tube']), tube = item('tube', 'itemUpgrade', ['ammo']), ammo = item('ammo', 'ammo', [], 0);
  assert.deepEqual(leavingIds(gun, [tube, ammo], owner(gun, tube, ammo)), ['gun', 'tube', 'ammo']);
});
