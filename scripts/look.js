/**
 * 0.4.0: what a character has on right now, read from the character and its items. Shared by the Loadout window
 * and the GM's crew list. Reads only; nothing here changes an item, a loadout or a flag.
 */
import * as M from './model.js';
import * as A from './adapter.js';
import * as S from './store.js';
import * as GB from './gobag.js';

/** Armor SP by place from a set of item documents: { head, body, headName, bodyName }. */
export function spOf(docs) {
  const sp = { head: '—', body: '—', headName: '', bodyName: '' };
  for (const doc of docs) {
    const v = A.armorSP(doc); if (!v) continue;
    if (v.head != null) Object.assign(sp, { head: v.head, headName: doc.name });
    if (v.body != null) Object.assign(sp, { body: v.body, bodyName: doc.name });
  }
  return sp;
}

/** The loadout last put on, and how what's on now differs from it. Null when none was put on yet. */
export function wornState(loadouts, id, pool, stashName) {
  const l = loadouts.find((x) => x.id === id); if (!l) return null;
  const d = M.wornDiff(l, pool, stashName);
  return { id: l.id, name: l.name, count: d.count, ok: !d.count, missing: d.missing > 0, changes: d.changes,
    text: [d.different ? `${d.different} different` : '', d.missing ? `${d.missing} not found` : ''].filter(Boolean).join(', ') };
}

/** RED's two spellings that differ from its own translation keys (config.js, clothingVarieties). */
const STYLE_KEY = { businesswear: 'businessWear', leisurewear: 'leisureWear' };
export function styleName(style) {
  if (!style) return '';
  const key = `CPR.global.clothing.style.${STYLE_KEY[style] ?? style}`;
  return game.i18n.has(key) ? game.i18n.localize(key) : style;
}

/** Clothing by style: "Bohemian: Jacket, Top". A name that starts with its style doesn't say it twice. */
export function byStyle(clothes) {
  const out = new Map();
  for (const { name, style } of clothes) {
    const short = style && name.toLowerCase().startsWith(`${style.toLowerCase()} `) ? name.slice(style.length + 1) : name;
    if (!out.has(style)) out.set(style, { style: style || 'No style', items: [] });
    out.get(style).items.push({ name, short });
  }
  return [...out.values()];
}

/** Your own hands are never hidden or on show. */
const BARE = ['unarmed', 'martialArts'];

/** One character in the GM's Player Gear list: the slim line, and what unfolds under it. */
export function gearLook(actor) {
  const live = A.managedItems(actor, 'char'); const on = live.filter((i) => i.st === 'equipped'); const doc = (i) => actor.items.get(i.id);
  const worn = wornState(S.getLoadouts(actor), S.getPrefs(actor).worn?.id, S.itemPool(actor), (id) => game.actors.get(id)?.name ?? 'a Stash that is gone');
  const arms = live.filter((i) => i.slot === 'weapon' || i.slot === 'shield'); const carried = arms.filter((i) => i.st !== 'equipped'); const hidden = carried.filter((i) => i.concealed);
  const load = A.actorLoad(actor);
  const sp = spOf(on.map(doc));
  // The slim line leaves out what is always "in hand": fists, martial arts and RED's stand-in for thrown weapons.
  const drawnNames = arms.filter((i) => i.st === 'equipped' && ![...BARE, 'thrownWeapon'].includes(doc(i)?.system?.weaponType));
  const styles = byStyle(on.filter((i) => i.type === 'clothing').map((i) => ({ name: i.name, style: styleName(doc(i)?.system?.style) }))).sort((a, b) => b.items.length - a.items.length);
  return {
    id: actor.id, name: actor.name, img: actor.img, worn, sp, noArmor: sp.head === '—' && sp.body === '—', noHead: sp.head === '—', noBody: sp.body === '—',
    handText: drawnNames.map((i) => i.name).join(', '), handTip: [...arms.filter((i) => i.st === 'equipped').map((i) => `${i.name}: in hand`), ...carried.map((i) => `${i.name}: carried${i.concealed ? ', concealed' : ''}`)].join('\n'),
    carriedList: carried.map((i) => ({ name: i.name, concealed: !!i.concealed })),
    styleText: styles.map((s) => s.style).join(', '),
    drawn: arms.filter((i) => i.st === 'equipped').map((i) => ({ name: i.name, how: BARE.includes(doc(i)?.system?.weaponType) ? '' : i.concealed ? 'concealed' : 'visible', concealed: !!i.concealed })),
    carried: carried.length, carriedText: `${carried.length} carried${hidden.length ? `, ${hidden.length} concealed` : ''}`, carriedNames: carried.map((i) => `${i.name}${i.concealed ? ' (concealed)' : ''}`).join('\n'),
    load: load ? { text: `${load.current} / ${load.max}`, over: load.status === 'overweight', pct: Math.min(100, load.percentage) } : null,
    bags: GB.bagList(actor).filter((b) => b.type !== 'clothing' || b.contents.length).map((b) => ({ name: b.name, tip: `${b.capacity ? `${b.load} of ${b.capacity} full` : `Load ${b.load}`}, ${b.contents.length} inside` })),
    clothes: styles,
  };
}
