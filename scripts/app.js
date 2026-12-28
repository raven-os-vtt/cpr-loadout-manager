/**
 * CPR Loadout Manager 0.3.16 — the Loadout window (ApplicationV2 + Handlebars).
 * Re-renders in place; refreshes live from item / actor / combat hooks (see main.js).
 */
import { deckOn, deckStyle } from './deck.js';
import * as M from './model.js';
import * as A from './adapter.js';
import * as S from './store.js';
import { journal, recoverNative, inspectNative } from './native-transfer.js';
import * as GB from './gobag.js';
import { moveSupply, supplyJournal, recoverSupply, clearSupplyJournal } from './supplies.js';
import { applyArt, uploadArt, cleanImageLink } from './art.js';
import { spOf, wornState } from './look.js';

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const esc = (s) => foundry.utils.escapeHTML?.(String(s ?? '')) ?? String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const OPEN = new Map();
const NOT_FOUND = 'Could not locate on you or in a linked Stash';
/** "Not enough X (8 short), Y (1 short)." */
const shortText = (list) => (list.length ? `Not enough ${list.map((s) => `${s.name} (${s.short} short)`).join(', ')}.` : '');

/** 0.4.0: hover text for the lines in the ⋮ menus (% = the character's name). */
const MENU_TIP = {
  openItem: "Open the item's own sheet", ctxKeep: 'It stays on %, not worn or in hand', ctxEquip: 'Put it on, or in hand, now', ctxStore: 'Move it off % and into this Stash, now', ctxRetrieve: 'Take it out of the Stash and put it on, now',
  ctxSub: 'Choose which one', ctxSwap: 'Choose another item to equip in its place, now', takeOut: 'It stays on %, outside the bag', equipPacked: 'Take it out of the bag and equip it, now', ctxPack: 'Put it in this bag, now',
  ctxPlanUse: 'The loadout remembers this item here. Nothing moves.', ctxPlanState: 'Changes how GEAR UP leaves it. Nothing moves now.', ctxPlanChange: 'Choose what the loadout remembers here. Nothing moves.', ctxPlanRemove: 'The loadout forgets it. The item stays where it is.',
  tabRename: 'Give this loadout another name', tabDuplicate: 'Make a second loadout that starts the same', tabDelete: 'Delete this loadout. No gear moves.',
  uploadArt: 'Choose a picture from your computer', linkArt: 'Use a picture from a web link or a Foundry path', browseArt: "Choose a picture that's already on the server", currentLook: 'Save the picture % has now in this loadout', clearArt: 'Take it out of the loadout. The file stays.',
};

export function openLoadout(actor) {
  if (!actor || actor.type !== 'character' || !(actor.isOwner || game.user.isGM)) return ui.notifications.warn('Select a Cyberpunk RED character you own.');
  const problem = A.supportProblem();
  if (problem) return ui.notifications.error(`Loadout Manager: ${problem}`);
  const app = OPEN.get(actor.id) ?? new LoadoutApp({ id: `cprlm-${actor.id}`, actor });
  OPEN.set(actor.id, app);
  return S.migrateIfNeeded(actor)
    .then((did) => { if (did) app.ui.status = 'Your 0.2.x loadouts were copied to the new format. The old data is kept for rollback.'; })
    .catch((e) => console.error(`[${A.MOD}] migration`, e))
    .then(() => app.render({ force: true }));
}

/**
 * 0.3.4 quick swap from the token HUD: gear up `loadoutId` right away with the remembered Keep/Store
 * choices and no preview. If something needs a decision, the window opens on that loadout with the
 * GEAR UP preview ready instead.
 */
export async function quickGearUp(actor, loadoutId) {
  if (!actor || actor.type !== 'character' || !(actor.isOwner || game.user.isGM)) return;
  const problem = A.supportProblem(); if (problem) return ui.notifications.error(`Loadout Manager: ${problem}`);
  await S.migrateIfNeeded(actor);
  const app = OPEN.get(actor.id) ?? new LoadoutApp({ id: `cprlm-${actor.id}`, actor });
  await S.setPrefs(actor, { selected: loadoutId });
  Object.assign(app.ui, { tab: 'doll', editing: false, picker: null, swap: null, ctx: null, preview: null, undo: null });
  const pv = { mode: 'stash', choices: {}, leftStash: null, restock: app.prefs.restock };
  const why = app.quickCheck(loadoutId);
  if (why) {
    OPEN.set(actor.id, app);
    app.ui.preview = pv;
    ui.notifications.info(`${actor.name}: check the gear up first. ${why}`);
    return app.render({ force: true });
  }
  await app.runGearUp(pv);
}

/** Re-render any open window that shows this actor (character or one of its Stashes). */
export function refreshFor(actorId) {
  for (const app of OPEN.values()) {
    if (app.actor.id === actorId || S.stashIds(app.actor).includes(actorId)) app.queueRender();
  }
}
/** 0.3.7: which bags are folded in the Bags section, per character, for this session. */
const BAG_FOLDS = new Map();
const bagFolds = (actorId) => { if (!BAG_FOLDS.has(actorId)) BAG_FOLDS.set(actorId, new Set()); return BAG_FOLDS.get(actorId); };

export const refreshAll = () => { for (const app of OPEN.values()) app.queueRender(); };

export class LoadoutApp extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor(options = {}) {
    super(options);
    this.actor = options.actor;
    this.ui = { tab: 'doll', editing: false, picker: null, swap: null, ctx: null, preview: null, confirmDelete: false, progress: null, addSupply: false, picked: new Set(), stashView: null, stashPanel: false, showChanges: false, invOpen: false, wcOpen: true, bagsOpen: true, status: '' };
    this._busy = false;
  }

  static DEFAULT_OPTIONS = {
    classes: ['cprlm3', 'ros-shield'], // ros-shield: RAVEN//OS Interface Core keeps Pneuma's window skin off this window (0.3.11)
    tag: 'div',
    window: { title: 'Loadout', icon: 'fas fa-vest', resizable: true },
    position: { width: 1140, height: 830 },
    actions: {
      help: LoadoutApp._help, jump: LoadoutApp._jump, ctxOpen: LoadoutApp._ctxOpen, hintClose: LoadoutApp._hintClose, selectLoadout: LoadoutApp._selectLoadout, newLoadout: LoadoutApp._newLoadout, duplicate: LoadoutApp._duplicate,
      toggleEdit: LoadoutApp._toggleEdit, deleteAsk: LoadoutApp._deleteAsk, deleteConfirm: LoadoutApp._deleteConfirm, deleteCancel: LoadoutApp._deleteCancel,
      openItem: LoadoutApp._openItem, slotClick: LoadoutApp._slotClick, pickItem: LoadoutApp._pickItem, clearSlot: LoadoutApp._clearSlot, closePicker: LoadoutApp._closePicker,
      addWeapon: LoadoutApp._addWeapon, setEquipped: LoadoutApp._setEquipped, setCarried: LoadoutApp._setCarried, removeEntry: LoadoutApp._removeEntry,
      toggleConceal: LoadoutApp._toggleConceal,
      uploadArt: LoadoutApp._uploadArt, linkArt: LoadoutApp._linkArt, browseArt: LoadoutApp._browseArt, currentLook: LoadoutApp._currentLook, clearArt: LoadoutApp._clearArt,
      gearUp: LoadoutApp._gearUp, choice: LoadoutApp._choice, choiceAll: LoadoutApp._choiceAll,
      confirmGearUp: LoadoutApp._confirmGearUp, cancelPreview: LoadoutApp._cancelPreview,
      restock: LoadoutApp._restock, unload: LoadoutApp._unload, targetStep: LoadoutApp._targetStep, track: LoadoutApp._track, untrack: LoadoutApp._untrack, toggleAddSupply: LoadoutApp._toggleAddSupply,
      addGear: LoadoutApp._addGear, toggleStashPanel: LoadoutApp._toggleStashPanel, defaultStashSet: LoadoutApp._defaultStashSet, toggleChanges: LoadoutApp._toggleChanges, toggleInventory: LoadoutApp._toggleInventory,
      ctxClose: LoadoutApp._ctxClose, ctxKeep: LoadoutApp._ctxKeep, ctxEquip: LoadoutApp._ctxEquip, ctxStore: LoadoutApp._ctxStore, ctxRetrieve: LoadoutApp._ctxRetrieve, ctxSwap: LoadoutApp._ctxSwap, ctxPlanChange: LoadoutApp._ctxPlanChange, ctxPlanUse: LoadoutApp._ctxPlanUse, wornAdd: LoadoutApp._wornAdd, toggleConcealLive: LoadoutApp._toggleConcealLive, toggleSupplies: LoadoutApp._toggleSupplies, takeOut: LoadoutApp._takeOut, ctxSub: LoadoutApp._ctxSub, ctxPack: LoadoutApp._ctxPack, equipPacked: LoadoutApp._equipPacked, toggleBag: LoadoutApp._toggleBag,
      toggleWeaponsCarried: LoadoutApp._toggleWeaponsCarried, toggleBags: LoadoutApp._toggleBags, setLoadout: LoadoutApp._setLoadout, undoSet: LoadoutApp._undoSet, tabRename: LoadoutApp._tabRename, tabDuplicate: LoadoutApp._tabDuplicate, tabDelete: LoadoutApp._tabDelete, ctxPlanRemove: LoadoutApp._ctxPlanRemove, ctxPlanState: LoadoutApp._ctxPlanState, swapPick: LoadoutApp._swapPick, closeSwap: LoadoutApp._closeSwap,
      switchView: LoadoutApp._tab, linkStash: LoadoutApp._linkStash, unlinkStash: LoadoutApp._unlinkStash, openStash: LoadoutApp._openStash,
      storePicked: LoadoutApp._storePicked, retrievePicked: LoadoutApp._retrievePicked, recovery: LoadoutApp._recovery,
    },
  };

  // 0.3.7: scrollable keeps scroll positions when the window redraws (right-click used to jump to the top).
  static PARTS = { main: { template: `modules/${A.MOD}/templates/loadout.hbs`, scrollable: ['.cprlm-col.left', '.cprlm-col.right', '.cprlm-scroll'] } };

  get title() { return `Loadout — ${this.actor.name}`; }

  queueRender() {
    clearTimeout(this._renderTimer);
    this._renderTimer = setTimeout(() => { if (this.rendered) this.render(); }, 80);
  }

  async close(options) { OPEN.delete(this.actor.id); return super.close(options); }

  /* ================================================================ */
  /* Data                                                              */
  /* ================================================================ */

  get loadouts() { return S.getLoadouts(this.actor); }
  get prefs() { return S.getPrefs(this.actor); }
  current(loadouts = this.loadouts) {
    const sel = this.prefs.selected;
    return loadouts.find((l) => l.id === sel) ?? loadouts[0] ?? null;
  }
  async saveCurrent(next) {
    const all = this.loadouts;
    const i = all.findIndex((l) => l.id === next.id);
    if (i >= 0) all[i] = next; else all.push(next);
    await S.saveLoadouts(this.actor, all);
  }
  stashName(id) { return id === 'char' ? this.actor.name : game.actors.get(id)?.name ?? '(missing Stash)'; }
  defaultStash(stashes) {
    const p = this.prefs; const ids = stashes.map((s) => s.id);
    return ids.includes(p.leftStash) ? p.leftStash : ids[0] ?? null;
  }
  supplyStash(stashes) {
    const p = this.prefs; const ids = stashes.map((s) => s.id);
    return ids.includes(p.supplyStash) ? p.supplyStash : this.defaultStash(stashes);
  }
  /** 0.3.9: where supply stacks will be once the planned bags have moved (a stack packed in a moving bag goes with it). */
  stacksAfterMoves(stacks, plan, leftStash) {
    const moving = new Map(); // bag id → where it ends up
    for (const r of plan.retrieve) moving.set(`${r.item.where}:${r.item.id}`, 'char');
    for (const st of plan.store) moving.set(`char:${st.item.id}`, st.to ?? leftStash);
    if (!moving.size) return stacks;
    return stacks.map((s) => {
      const owner = s.where === 'char' ? this.actor : game.actors.get(s.where); let doc = owner?.items.get(s.id); const seen = new Set();
      while (doc && !seen.has(doc.id)) { seen.add(doc.id); const bag = GB.packedIn(doc); if (!bag) break; const to = moving.get(`${s.where}:${bag}`); if (to) return { ...s, where: to }; doc = owner.items.get(bag); }
      return s;
    });
  }
  allStacks(stashes) { return [...A.supplyStacks(this.actor, 'char'), ...stashes.flatMap((s) => A.supplyStacks(s, s.id))]; }
  docFor(n) { return (n.where === 'char' ? this.actor : game.actors.get(n.where))?.items.get(n.id) ?? null; }
  status(msg) { this.ui.status = msg; this.queueRender(); }

  async _prepareContext() {
    const actor = this.actor; const ui = this.ui;
    const stashes = S.linkedStashes(actor);
    const loadouts = this.loadouts; const cur = this.current(loadouts);
    const pool = S.itemPool(actor);
    const tx = journal(actor); const stx = supplyJournal(actor);
    const busy = !!ui.progress;
    const ed = ui.editing && !!cur;
    const whereCls = (it) => (!it ? 'missing' : it.where === 'char' ? 'on' : 'stash');
    const whereTxt = (it, status) => (status === 'duplicate' ? 'Exists twice' : !it ? 'Not found' : it.where === 'char' ? `On ${actor.name}` : this.stashName(it.where));
    const res = cur ? M.resolveAll(cur, pool) : [];
    const key = (e) => JSON.stringify(e.uid ? { uid: e.uid } : { id: e.id, name: e.name });

    // 0.3.2: outside Edit the window shows the LIVE character, with the selected loadout as an overlay
    // (yellow "Will …" notes = what gear up will do, 0.3.16). Edit mode shows the saved plan, as before.
    const live = A.managedItems(actor, 'char');
    // 0.3.16: carried extras gear up will ask Keep / Store about (packed items, stacks and "no Stash" are never asked).
    const asked = new Set(cur ? M.planGearUp({ loadout: cur, pool, mode: 'stash', leftStash: this.defaultStash(stashes) }).leftovers.filter((l) => !l.forced).map((l) => l.item.id) : []);
    const liveView = this.liveView({ actor, cur, res, live, pool, key, busy, whereTxt, whereCls, asked });

    // Weapons (and a shield, if any): plan view, used in Edit
    const planWeapons = res.filter((r) => r.entry.slot === 'weapon' || r.entry.slot === 'shield').map((r) => {
      const doc = r.item ? this.docFor(r.item) : null;
      const stats = doc ? A.weaponStats(doc, actor) : { damage: '—', range: '', mag: '' };
      const canConceal = !!r.item?.concealable; const drawn = r.entry.st === 'equipped';
      return {
        key: key(r.entry), name: r.entry.name, img: r.item?.img, uuid: doc?.uuid ?? '', where: whereTxt(r.item, r.status), whereCls: whereCls(r.item),
        damage: r.entry.slot === 'shield' ? 'SHLD' : stats.damage, range: r.entry.slot === 'shield' ? '' : stats.range, mag: stats.mag, equipped: drawn,
        concealLabel: !canConceal ? "Can't conceal" : drawn ? 'In hand' : r.entry.concealed ? 'Concealed' : 'Visible',
        concealCls: canConceal && !drawn && r.entry.concealed ? 'on' : '', concealDisabled: !canConceal || drawn || busy,
      };
    });

    // Gear (Agent, radio, backpack…): a list, like weapons — plan view
    const planGear = res.filter((r) => r.entry.slot === 'gear').map((r) => {
      const doc = r.item ? this.docFor(r.item) : null;
      return { key: key(r.entry), name: r.entry.name, img: r.item?.img, uuid: doc?.uuid ?? '', where: whereTxt(r.item, r.status), whereCls: whereCls(r.item), equipped: r.entry.st === 'equipped', state: r.entry.st === 'equipped' ? 'Equipped' : 'Carried' };
    });

    // Paper-doll slots — plan view
    const planGroups = M.GROUPS.map((g) => ({
      label: g.label,
      slots: g.slots.map(([slot, pos]) => {
        const r = res.filter((x) => x.entry.slot === slot)[pos];
        const label = slot === 'jewelry' ? `Jewelry ${pos + 1}` : M.SLOT_LABEL[slot];
        if (!r) return { slot, pos, label, empty: true, hint: ed ? 'Click to choose' : '' };
        const doc = r.item ? this.docFor(r.item) : null;
        return { slot, pos, label, name: r.entry.name, img: r.item?.img, uuid: doc?.uuid ?? '', where: whereTxt(r.item, r.status), whereCls: whereCls(r.item), state: r.entry.st === 'equipped' ? '' : 'Carried' };
      }),
    }));

    const weapons = ed ? planWeapons : liveView.weapons;
    const gear = ed ? planGear : liveView.gear;
    const groups = ed ? planGroups : liveView.groups;

    // Picker
    let picker = null;
    if ((ed || ui.picker?.plan) && ui.picker) {
      const used = new Set(res.filter((r) => r.item).map((r) => r.item.id));
      const options = pool.filter((i) => i.slot === ui.picker.slot && !used.has(i.id) && !i.held)
        .map((i) => ({ id: i.id, where: i.where, name: i.name, img: i.img, whereTxt: whereTxt(i), whereCls: whereCls(i) }));
      picker = { ...ui.picker, label: ui.picker.slot === 'jewelry' ? `Jewelry ${ui.picker.pos + 1}` : M.SLOT_LABEL[ui.picker.slot], options, empty: !options.length, clearable: !M.LIST_SLOTS.includes(ui.picker.slot), action: 'pickItem', close: 'closePicker', note: `Gear on ${actor.name} and in every linked Stash. Saved to the loadout only.` };
    } else if (!ed && ui.swap) {
      const options = pool.filter((i) => i.slot === ui.swap.slot && i.id !== ui.swap.replaceId && !(M.LIST_SLOTS.includes(i.slot) && i.slot !== 'weapon' && i.where === 'char' && i.st === 'equipped'))
        .map((i) => ({ id: i.id, where: i.where, name: i.name, img: i.img, whereTxt: whereTxt(i) + (i.where === 'char' && i.st === 'equipped' ? ' · Equipped' : ''), whereCls: whereCls(i) }));
      picker = { ...ui.swap, label: ui.swap.label, options, empty: !options.length, clearable: false, action: 'swapPick', close: 'closeSwap', now: true,
        note: `Equips the one you pick on ${actor.name} now${ui.swap.replaceName ? `; ${ui.swap.replaceName} becomes Carried` : ''}. Something in a Stash is taken out first. The saved loadout doesn't change.` };
    }

    // Armor SP from the loadout's armor
    const sp = spOf((ed ? res.map((r) => r.item).filter(Boolean) : live.filter((i) => i.st === 'equipped')).map((it) => this.docFor(it)));

    // Supplies
    const stacks = this.allStacks(stashes);
    const targets = cur?.supplies ?? {};
    const supStash = this.supplyStash(stashes);
    const supplies = M.supplyRows(targets, stacks).map((r) => ({ ...r, count: r.tracked ? `${r.have} / ${r.target}` : `${r.have} · no target`, atMin: r.tracked && r.target <= 1 }));
    const restockPlan = M.planSupplies({ targets, stacks, stashId: supStash, kind: 'restock' });
    const unloadPlan = M.planSupplies({ targets, stacks, stashId: supStash, kind: 'unload' });
    const stashNames = Object.fromEntries(stashes.map((s) => [s.id, s.name]));
    const gearKeys = new Set((cur?.entries ?? []).filter((e) => e.slot === 'gear').map((e) => M.supplyKey('gear', e.name)));
    const addable = ui.addSupply ? M.addableSupplies(targets, stacks, stashNames, gearKeys) : [];

    // Worn loadout (option C): ring on its tab + "WEARING x · n different, n not found" in the top bar
    const prefs = this.prefs;
    const worn = wornState(loadouts, prefs.worn?.id, pool, (id) => this.stashName(id));
    if (worn) worn.open = ui.showChanges && !worn.ok;

    // Inventory: everything on the character that isn't shown above
    const shownIds = ed ? new Set(res.filter((r) => r.item?.where === 'char').map((r) => r.item.id)) : liveView.shownIds;
    // 0.3.6 Bags section: every bag on the character; clothing only when its pockets hold something (Lawless, 2026-12-20).
    const bags = GB.bagList(actor).filter((b) => b.type !== 'clothing' || b.contents.length).map((b) => ({ ...b, loadTxt: b.capacity ? `${b.load} / ${b.capacity}` : `${b.load}`,
      contents: b.contents.map((c) => ({ ...c, qtyTxt: c.qty !== 1 ? `×${c.qty}` : '' })) }));
    const folded = bagFolds(actor.id); for (const b of bags) b.folded = folded.has(b.id);
    const bagRowIds = new Set(bags.map((b) => b.id));
    const invGroups = M.inventoryGroups(A.inventoryItems(actor).filter((i) => !i.packedIn && !bagRowIds.has(i.id)), shownIds, new Set(Object.keys(targets)))
      .map((g) => ({ ...g, items: g.items.map((i) => ({ ...i, amountTxt: i.amount !== null && (i.amount !== 1 || ['ammo', 'drug'].includes(i.type)) ? `×${i.amount}` : '', typeTxt: i.type === 'itemUpgrade' ? 'upgrade' : i.type })) }));
    const invCount = invGroups.reduce((n, g) => n + g.items.length, 0);

    const ctxMenu = this.ctxMenu(res, pool, stashes, busy || !!tx || !!stx);

    // Weight (Go-Bag)
    const loadNow = A.actorLoad(actor);
    const load = loadNow ? { text: `${loadNow.current} / ${loadNow.max}`, pct: Math.min(100, loadNow.percentage), over: loadNow.status === 'overweight' } : null;

    // Gear-up preview
    let preview = null;
    if (ui.preview && cur) {
      const leftStash = ui.preview.leftStash ?? this.defaultStash(stashes);
      const choices = { ...this.prefs.choices, ...ui.preview.choices };
      const plan = M.planGearUp({ loadout: cur, pool, mode: ui.preview.mode, choices, leftStash, defaultChoice: this.prefs.defaultChoice });
      const sup = ui.preview.mode === 'stash' && ui.preview.restock ? M.planSupplies({ targets, stacks: this.stacksAfterMoves(stacks, plan, leftStash), stashId: leftStash, kind: 'both', untracked: false }) : { ops: [], short: [] };
      const lines = [];
      if (plan.retrieve.length) lines.push({ head: `Get from a Stash (${plan.retrieve.length}):`, body: plan.retrieve.map((r) => `${r.item.name} from ${this.stashName(r.item.where)}`).join(', ') });
      if (plan.skipped.length) lines.push({ head: `Skipped, in a Stash (${plan.skipped.length}):`, body: plan.skipped.map((e) => e.name).join(', ') });
      const bagName = (id, where) => (where === 'char' ? actor : game.actors.get(where))?.items.get(id)?.name ?? 'its bag';
      if (plan.ridesAlong.length) lines.push({ head: `Comes along in a bag (${plan.ridesAlong.length}):`, body: plan.ridesAlong.map((r) => `${r.item.name} in ${bagName(r.bag, r.item.where)}`).join(', ') });
      if (plan.unpackFirst.length) lines.push({ head: `Taken out of a bag first (${plan.unpackFirst.length}):`, body: plan.unpackFirst.map((u) => `${u.item.name} from ${bagName(u.bag, 'char')}, stays on you`).join(', ') });
      // 0.3.16: say what really changes on the character, not "wear the loadout as saved".
      const changes = M.stateChanges(plan, pool);
      for (const c of changes) lines.push({ head: `${c.head} (${c.names.length}):`, body: c.names.join(', ') });
      if (!plan.retrieve.length && !plan.ridesAlong.length && !changes.length && !plan.leftovers.some((l) => l.decision === 'store') && !plan.blocked) lines.push({ head: 'Nothing to change.', body: plan.missing.length ? 'Everything that could be found is already on.' : `${actor.name} already has this on.` });
      if (plan.missing.length) lines.push({ bad: true, head: `Not found, skipped (${plan.missing.length}):`, body: plan.missing.map((e) => e.name).join(', ') });
      if (plan.duplicate.length) lines.push({ head: 'Fix this first:', body: `${plan.duplicate.map((e) => e.name).join(', ')} exists twice. Sort that out on the sheets.`, bad: true });
      const weightLine = this.loadAfter(plan, loadNow);
      if (weightLine) lines.push(weightLine);
      preview = {
        mode: ui.preview.mode, title: `${ui.preview.mode === 'stash' ? 'Gear up' : 'Equip only'}: ${cur.name}`, lines,
        leftovers: plan.leftovers.map((l) => ({
          key: l.item.uid ?? l.item.id, name: l.item.name, note: l.item.slot === 'weapon' ? 'weapon' : (M.SLOT_LABEL[l.item.slot] ?? '').toLowerCase(),
          keep: l.decision === 'keep', store: l.decision === 'store', locked: !!l.forced, why: l.forced === 'stacked' ? 'a stack, stays on you' : '',
        })),
        hasLeftovers: plan.leftovers.length > 0, canStore: ui.preview.mode === 'stash' && !!leftStash,
        stashOptions: stashes.map((s) => ({ id: s.id, name: s.name, selected: s.id === leftStash })),
        restock: !!ui.preview.restock, supText: sup.ops.length ? sup.ops.map((o) => `${o.name} ${o.to === 'char' ? '+' : '−'}${o.n}`).join(', ') : 'nothing to do',
        supShort: shortText(sup.short), artText: this.artState(cur).preview, blocked: plan.blocked,
      };
    }

    let ready = cur ? M.readiness(cur, pool) : null; let legend = false;
    const art = this.artState(cur);
    if (cur && !ed) {
      const { different } = M.wornDiff(cur, pool); const { missing, duplicate, inStash } = ready;
      const asks = live.filter((i) => asked.has(i.id) && i.st !== 'equipped').length;
      legend = different - duplicate + asks > 0;
      ready = { level: duplicate || missing ? 'bad' : different || asks || art.pending ? 'stash' : 'ok', text: M.gearUpLine({ different, asks, inStash, missing, duplicate, art: art.pending, name: actor.name }) };
    }
    this.hoverText({ weapons, gear, groups, ed, menu: ctxMenu });
    return {
      deck: deckOn(), actorName: actor.name, isGM: game.user.isGM, canBrowse: game.user.can?.('FILES_BROWSE') ?? game.user.isGM,
      busy, recovery: !!(tx || stx), recoveryText: tx ? `Transfer interrupted: ${tx.rootName} (${tx.phase}).` : stx ? `Supply move interrupted: ${stx.name}.` : '',
      tabDoll: ui.tab === 'doll', tabStash: ui.tab === 'stash',
      loadouts: loadouts.map((l) => { const r = M.readiness(l, pool); return { id: l.id, name: l.name, active: cur?.id === l.id && ui.tab === 'doll', level: r.level, tip: `${l.id === worn?.id ? 'Geared up in this one. ' : ''}${{ ok: 'Everything in it is on you.', stash: 'Some of it is in a Stash.', bad: r.duplicate ? 'Something in it exists twice.' : "Something in it wasn't found." }[r.level]}`, worn: l.id === worn?.id, thumb: l.art?.token || l.art?.portrait || null, initials: l.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() }; }),
      noSet: busy || ed || !!tx || !!stx || !cur || !M.planDiffersFromCurrent(cur, live), undo: !!(ui.undo && ui.undo.id === cur?.id),
      hint: loadouts.length === 1 && !ed && ui.tab === 'doll' && !prefs.hintDone,
      help: deckOn() && !!ui.help, firstTime: deckOn() && !loadouts.length && ui.tab === 'doll',
      worn, gear, invGroups, invCount, invOpen: ui.invOpen, supOpen: ui.supOpen !== false, ctxMenu, stashPanel: ui.stashPanel, liveMode: !ed,
      cur: cur ? { id: cur.id, name: cur.name, ready: ready.text, level: ready.level, legend, artNote: art.note, artPending: art.pending, portrait: cur.art?.portrait || null, token: cur.art?.token || null, initials: cur.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase(), applyArt: cur.art?.apply ?? true } : null,
      editing: ed, confirmDelete: ui.confirmDelete, picker,
      weaponsEquipped: weapons.filter((w) => w.equipped), weaponsCarried: weapons.filter((w) => !w.equipped),
      groups, sp, load,
      supplies, addable, addSupply: ui.addSupply, addEmpty: ui.addSupply && !addable.length,
      supplyStashOptions: stashes.map((s) => ({ id: s.id, name: s.name, selected: s.id === supStash })),
      noRestock: busy || !!tx || !!stx || !restockPlan.ops.length, noUnload: busy || !!tx || !!stx || !unloadPlan.ops.length,
      bags, hasBags: bags.length > 0, gobag: GB.active(), bagsOpen: ui.bagsOpen !== false, wcOpen: ui.wcOpen !== false,
      icons: (() => { try { return game.settings.get(A.MOD, 'showIcons'); } catch { return true; } })(),
      preview, progress: ui.progress, status: ui.status,
      blockGear: busy || ed || !!tx || !!stx || !cur,
      stashes: stashes.map((s) => ({ id: s.id, name: s.name, car: GB.isVehicle(s), count: A.managedItems(s, s.id).length, countTxt: ((n) => `${n} item${n === 1 ? '' : 's'}`)(A.managedItems(s, s.id).length), isDefault: s.id === this.defaultStash(stashes) })),
      stashCount: stashes.length, noStash: !stashes.length,
      ...this.stashTabContext(stashes, busy || !!tx || !!stx),
    };
  }

  /** 0.4.0: what a row, a note, a chip or a menu line says when you hover over it. */
  hoverText({ weapons, gear, groups, ed, menu }) {
    const who = this.actor.name;
    const tip = (t = '') => (/GEAR UP asks/.test(t) ? `${who} has this, but it isn't part of this loadout. When you press GEAR UP you choose: keep it on ${who}, or store it in a Stash. It never moves by itself.`
      : /^Held for a deal/.test(t) ? `A Fixer is holding this for a deal, so it isn't ${who}'s own. It is never saved into a loadout, and GEAR UP doesn't move it.`
      : /^Not in this loadout/.test(t) ? `${who} has this, but it isn't part of this loadout. GEAR UP leaves it alone.`
        : t.startsWith(NOT_FOUND) || t.startsWith('Not found') ? `It isn't on ${who} or in a linked Stash. GEAR UP skips it and does the rest.`
          : /^(Fix this|Exists twice)/.test(t) ? "Two items count as this one, so GEAR UP can't tell which you mean. Remove one of them on the sheets."
            : /^Will /.test(t) ? `${t} when you press GEAR UP. Nothing moves before that.` : t);
    const chip = { "Can't conceal": "This can't be concealed.", 'In hand': 'Drawn, so everyone can see it.', Concealed: 'Hidden. Click to make it visible.', Visible: 'Everyone can see it. Click to conceal it.' };
    for (const w of [...weapons, ...gear]) Object.assign(w, { overTip: tip(w.over), noteTip: tip(w.note), concealTip: chip[w.concealLabel] ?? '' });
    for (const s of groups.flatMap((g) => g.slots)) Object.assign(s, { overTip: s.tip || tip(s.over), noteTip: tip(s.note), tip: ed ? `${s.label}: choose what this loadout has here` : s.empty ? `${s.label}: choose something to equip` : `${s.name}: open its sheet` });
    for (const i of menu?.items ?? []) if (i.action) i.tip ??= MENU_TIP[i.action]?.replaceAll('%', who) ?? '';
  }

  /**
   * Live rows: what the character has on now, each with an overlay saying what gear up to the selected
   * loadout would change. Plan items that aren't on the character yet appear as dashed "ghost" rows.
   */
  liveView({ actor, cur, res, live, key, busy, whereTxt, whereCls, asked = new Set() }) {
    const planOf = (it) => res.find((r) => r.item?.where === 'char' && r.item.id === it.id) ?? null;
    // 0.3.16 wording: a yellow note starts with "Will"; what gear up can't do is light red ("Not found", "Exists twice").
    const WILL = { equipped: 'Will be equipped', carried: 'Will be put away' };
    const ASKS = 'Not in this loadout. GEAR UP asks.'; const HELD = 'Held for a deal. GEAR UP leaves it.';
    const ghost = (r) => (r.status === 'missing' ? { over: `${NOT_FOUND}. GEAR UP skips it.`, overBad: true } : r.status === 'duplicate' ? { over: 'Fix this before GEAR UP', overBad: true }
      : { over: r.item.where !== 'char' ? `Will come from ${this.stashName(r.item.where)}` : WILL[r.entry.st] });
    const shownIds = new Set();

    // Weapons
    const weaponRow = (it) => {
      shownIds.add(it.id);
      const doc = actor.items.get(it.id); const stats = A.weaponStats(doc, actor); const r = planOf(it);
      const drawn = it.st === 'equipped'; const can = !!it.concealable;
      let over = ''; let note = '';
      if (cur) {
        if (!r) { if (it.held) note = HELD; else if (drawn) over = asked.has(it.id) ? ASKS : WILL.carried; else note = asked.has(it.id) ? ASKS : 'Not in this loadout'; }
        else if (r.entry.st !== it.st) over = WILL[r.entry.st];
        else if (can && !drawn && !!r.entry.concealed !== !!it.concealed) over = `Will be ${r.entry.concealed ? 'concealed' : 'visible'}`;
      }
      return {
        itemId: it.id, key: r ? key(r.entry) : '', name: it.name, img: it.img, uuid: doc?.uuid ?? '',
        // 0.3.10: a carried row only says where when it's in a bag ("On <character>" cut the names short).
        where: it.packedIn ? `In ${actor.items.get(it.packedIn)?.name ?? 'a bag'}` : drawn ? `On ${actor.name}` : '', whereCls: it.packedIn ? 'bag' : 'on',
        damage: it.slot === 'shield' ? 'SHLD' : stats.damage, range: it.slot === 'shield' ? '' : stats.range, mag: stats.mag, equipped: drawn, over, note, live: true,
        concealLabel: !can ? "Can't conceal" : drawn ? 'In hand' : it.concealed ? 'Concealed' : 'Visible',
        concealCls: can && !drawn && it.concealed ? 'on' : '', concealDisabled: !can || drawn || busy,
      };
    };
    const weapons = live.filter((i) => (i.slot === 'weapon' || i.slot === 'shield') && i.st !== 'owned').map(weaponRow);
    for (const r of res.filter((x) => (x.entry.slot === 'weapon' || x.entry.slot === 'shield') && !(x.item?.where === 'char' && x.item.st !== 'owned'))) {
      if (r.item?.where === 'char') shownIds.add(r.item.id);
      weapons.push({ ghost: true, key: key(r.entry), name: r.entry.name, img: r.item ? this.docFor(r.item)?.img ?? '' : '', uuid: r.item ? this.docFor(r.item)?.uuid ?? '' : '', where: whereTxt(r.item, r.status), whereCls: whereCls(r.item),
        equipped: r.entry.st === 'equipped', ...ghost(r), concealLabel: '', concealDisabled: true });
    }

    // Paper-doll slots
    const groups = M.GROUPS.map((g) => ({
      label: g.label,
      slots: g.slots.map(([slot, pos]) => {
        const li = live.filter((i) => i.slot === slot && i.st === 'equipped')[pos] ?? null;
        const r = res.filter((x) => x.entry.slot === slot)[pos] ?? null;
        const label = slot === 'jewelry' ? `Jewelry ${pos + 1}` : M.SLOT_LABEL[slot];
        let over = ''; let note = ''; let tip = ''; let overBad = false;
        const carriedAsPlanned = r && !li && r.entry.st === 'carried' && r.item?.where === 'char' && r.item.st === 'carried';
        if (carriedAsPlanned) note = `${r.entry.name} · Carried`;
        else if (cur) {
          if (r && li && r.item?.where === 'char' && r.item.id === li.id) over = r.entry.st === 'equipped' ? '' : 'Will come off';
          else if (r && !r.item) { overBad = true; over = `${r.status === 'missing' ? 'Not found' : 'Exists twice'}: ${r.entry.name}`; tip = r.status === 'missing' ? `${r.entry.name}: ${NOT_FOUND[0].toLowerCase()}${NOT_FOUND.slice(1)}. GEAR UP skips it.` : `${r.entry.name} exists twice. Fix this before GEAR UP.`; }
          else if (r) { over = `Will ${r.entry.st === 'carried' ? 'carry' : 'wear'} ${r.entry.name}`; if (r.item.where !== 'char') tip = `${r.entry.name} comes from ${this.stashName(r.item.where)}.`; }
          else if (li && !planOf(li)) { if (li.held) note = HELD; else over = 'Will come off'; }
        }
        if (li) shownIds.add(li.id);
        const base = { slot, pos, label, over, note, tip, overBad, itemId: li?.id ?? '', key: r ? key(r.entry) : '' };
        if (!li) return { ...base, empty: true, hint: '' };
        const doc = actor.items.get(li.id);
        return { ...base, name: li.name, img: li.img, uuid: doc?.uuid ?? '', where: `On ${actor.name}`, whereCls: 'on', state: '' };
      }),
    }));

    // Worn gear: gear Equipped on the character now, plus loadout gear still to put on
    const gear = live.filter((i) => i.slot === 'gear' && i.st === 'equipped').map((it) => {
      shownIds.add(it.id);
      const r = planOf(it); const doc = actor.items.get(it.id);
      return { itemId: it.id, key: r ? key(r.entry) : '', name: it.name, img: it.img, uuid: doc?.uuid ?? '', where: `On ${actor.name}`, whereCls: 'on', equipped: true, state: 'Equipped',
        over: cur && r && r.entry.st !== 'equipped' ? WILL.carried : '', live: true };
    });
    for (const r of res.filter((x) => x.entry.slot === 'gear' && x.entry.st === 'equipped' && !(x.item?.where === 'char' && x.item.st === 'equipped'))) {
      if (r.item?.where === 'char') shownIds.add(r.item.id);
      gear.push({ ghost: true, key: key(r.entry), name: r.entry.name, img: r.item ? this.docFor(r.item)?.img ?? '' : '', uuid: r.item ? this.docFor(r.item)?.uuid ?? '' : '', where: whereTxt(r.item, r.status), whereCls: whereCls(r.item), state: '', ...ghost(r) });
    }
    return { weapons, groups, gear, shownIds };
  }

  /* ---------------- right-click menu ("now" actions on real gear) ---------------- */

  /**
   * Find what a right-click points at.
   * Returns { live, r, it, slot, pos, label }: `live` = the real item on the character shown there,
   * `r` = the selected loadout's entry for that place, `it` = the item "Now" actions act on.
   */
  ctxTarget(res = M.resolveAll(this.current(), S.itemPool(this.actor))) {
    const c = this.ui.ctx; if (!c) return null;
    const key = (e) => JSON.stringify(e.uid ? { uid: e.uid } : { id: e.id, name: e.name });
    const liveAll = A.managedItems(this.actor, 'char');
    const fixed = c.slot && !M.LIST_SLOTS.includes(c.slot);
    const pos = Number(c.pos ?? 0);
    let live = c.itemId ? liveAll.find((i) => i.id === c.itemId) ?? null : (fixed ? liveAll.filter((i) => i.slot === c.slot && i.st === 'equipped')[pos] ?? null : null);
    let r = c.key ? res.find((x) => key(x.entry) === c.key) ?? null : (fixed ? res.filter((x) => x.entry.slot === c.slot)[pos] ?? null : null);
    if (!r && live) r = res.find((x) => x.item?.where === 'char' && x.item.id === live.id) ?? null;
    if (!live && !fixed && r?.item?.where === 'char') live = r.item;
    const it = live ?? r?.item ?? null;
    if (!it && !r && c.itemId) {
      // Inventory row that isn't a loadout item (drugs, gear stacks, upgrades…): simple menu.
      const raw = this.actor.items.get(c.itemId);
      return raw ? { raw, slot: null, pos: 0, label: raw.name, fixed: false } : null;
    }
    if (!it && !r && !fixed) return null;
    const slot = live?.slot ?? r?.entry.slot ?? c.slot;
    const label = slot === 'jewelry' ? `Jewelry ${pos + 1}` : M.SLOT_LABEL[slot] ?? slot;
    return { live, r, it, slot, pos, label, fixed: !M.LIST_SLOTS.includes(slot) };
  }

  ctxMenu(res, pool, stashes, blocked) {
    const c = this.ui.ctx; if (!c) return null;
    if (c.tab) {
      const l = this.loadouts.find((x) => x.id === c.tab); if (!l) return null;
      return { x: c.x, y: c.y, title: l.name, note: 'Loadouts only; no gear moves.', items: [
        { action: 'tabRename', label: 'Rename…' }, { action: 'tabDuplicate', label: 'Duplicate' }, { action: 'tabDelete', label: 'Delete…', bad: true }] };
    }
    // 0.3.5: a row in a bag's contents (Inventory panel) gets one action, Take out (Lawless, 2026-12-20).
    if (c.packed) {
      const raw = this.actor.items.get(c.itemId); const bagId = GB.packedIn(raw); if (!raw) return null;
      const items = [{ action: 'openItem', label: 'Open item sheet', uuid: raw.uuid }];
      // 0.3.7: Equip straight from the bag (Lawless); Go-Bag takes an item out of its bag when it's equipped.
      const canEquip = !!A.slotOf(raw) && raw.system?.equipped !== undefined;
      if (bagId) items.push({ heading: 'Do it now' },
        ...(canEquip ? [{ action: 'equipPacked', label: raw.type === 'weapon' ? 'Draw (Equipped)' : 'Equip', id: raw.id, disabled: blocked }] : []),
        { action: 'takeOut', label: `Take out of ${this.actor.items.get(bagId)?.name ?? 'the bag'}`, id: raw.id, disabled: blocked, cyan: true }, ...this.bagSub(raw, 'Move to another bag', blocked));
      return { x: c.x, y: c.y, title: raw.name, items, note: 'Packed items stay in their bag until you take them out.' };
    }
    // 0.3.16: the loadout's pictures, from the main view.
    if (c.art) {
      // 0.4.0: the camera button shows both; a right-click on one of the pictures shows just that one.
      const cur = this.current(); if (!cur) return null; const both = c.art === 'both';
      const lines = (k) => [...(both ? [{ heading: k === 'token' ? 'Token' : 'Portrait' }] : []),
        { action: 'uploadArt', label: 'Upload a picture…', id: k }, { action: 'linkArt', label: 'Use a link…', id: k },
        ...((game.user.can?.('FILES_BROWSE') ?? game.user.isGM) ? [{ action: 'browseArt', label: 'Browse the server…', id: k }] : []),
        { action: 'currentLook', label: `Use ${this.actor.name}'s current ${k}`, id: k },
        ...(cur.art?.[k] ? [{ action: 'clearArt', label: 'Remove this picture', id: k, bad: true }] : [])];
      return { x: c.x, y: c.y, title: both ? 'Pictures' : c.art === 'token' ? 'Token picture' : 'Portrait', note: `Saved in ${cur.name}. ${this.actor.name} only changes at GEAR UP.`, items: both ? [...lines('portrait'), ...lines('token')] : lines(c.art) };
    }
    const t = this.ctxTarget(res); if (!t) return null;
    if (t.raw) {
      const items = [{ action: 'openItem', label: 'Open item sheet', uuid: t.raw.uuid }];
      const bagLines = this.bagSub(t.raw, 'Put in bag', blocked);
      if (bagLines.length) items.push({ heading: 'Do it now' }, ...bagLines);
      return { x: c.x, y: c.y, title: t.raw.name, items, note: 'Stacks (drugs, ammo, gear) go to a Stash with Supplies.' };
    }
    const { it, r, live } = t;
    const doc = it ? this.docFor(it) : null; const items = [];
    const off = blocked; const cur = this.current(); const W = t.slot === 'weapon';
    if (doc) items.push({ action: 'openItem', label: 'Open item sheet', uuid: doc.uuid });
    items.push({ heading: 'Do it now' });
    if (it?.where === 'char') {
      if (it.st === 'equipped') items.push({ action: 'ctxKeep', label: W ? 'Put away (Carried)' : 'Take off (Carried)', disabled: off });
      else items.push({ action: 'ctxEquip', label: W ? 'Draw (Equipped)' : 'Equip', disabled: off });
      const bagged = GB.packedIn(doc);
      if (bagged) items.push({ action: 'takeOut', label: `Take out of ${this.actor.items.get(bagged)?.name ?? 'its bag'}`, id: doc.id, disabled: off, cyan: true });
      // 0.3.6: one line per destination kind; it folds out to the linked Stashes / the bags on the character.
      items.push({ action: 'ctxSub', sub: 'stash', label: 'Store in a Stash', fold: true, open: c.sub === 'stash', stash: true, disabled: off || !stashes.length });
      if (c.sub === 'stash') for (const s of stashes) items.push({ action: 'ctxStore', label: s.name, id: s.id, disabled: off, stash: true, subitem: true });
      if (doc) items.push(...this.bagSub(doc, bagged ? 'Move to another bag' : 'Put in bag', off));
    } else if (it) {
      items.push({ action: 'ctxRetrieve', label: `Get from ${this.stashName(it.where)} and equip`, disabled: off, stash: true });
    } else if (r) {
      items.push({ label: r.status === 'duplicate' ? 'Exists twice: fix that on the sheets first' : NOT_FOUND, disabled: true });
    }
    items.push({ action: 'ctxSwap', label: it?.where === 'char' && it.st === 'equipped' ? 'Swap for…' : !it && !r ? 'Choose something to equip…' : W && it ? 'Equip a different weapon…' : 'Equip something else…', disabled: off });
    // Loadout section: edits the saved plan only, nothing moves.
    if (cur) {
      items.push({ heading: `Change the saved loadout · ${cur.name}`, saved: true });
      if (live && !live.held && (!r || r.item?.id !== live.id)) items.push({ action: 'ctxPlanUse', label: `Use this in ${cur.name}`, purple: true });
      if (r?.item && !t.fixed) items.push({ action: 'ctxPlanState', label: r.entry.st === 'equipped' ? 'Save as Carried' : 'Save as Equipped', purple: true });
      if (t.fixed) items.push({ action: 'ctxPlanChange', label: r ? 'Choose another for the loadout…' : 'Choose for the loadout…', purple: true });
      if (r) items.push({ action: 'ctxPlanRemove', label: `Remove${live && r.item?.id !== live.id ? ` ${r.entry.name}` : ''} from ${cur.name}`, purple: true });
    }
    return {
      x: c.x, y: c.y, title: live?.name ?? r?.entry.name ?? `${t.label} (empty)`, items,
      note: cur ? `The top part moves the real item. The bottom part only changes what ${cur.name} remembers.` : '',
    };
  }

  /** 0.3.6: a fold-out "Put in bag ▸" line plus, when open, one line per bag (Go-Bag decides what fits). */
  bagSub(doc, label, off) {
    const opts = GB.packOptions(doc); if (!opts.length) return [];
    const open = this.ui.ctx?.sub === 'bag';
    const out = [{ action: 'ctxSub', sub: 'bag', label, fold: true, open, disabled: off, cyan: true }];
    if (open) for (const o of opts) out.push({ action: 'ctxPack', label: o.name, why: o.ok ? '' : (o.reason || "Won't fit."), id: o.id, disabled: off || !o.ok, subitem: true, cyan: true });
    return out;
  }

  /** Equip one item on the character now; in a one-item slot, whatever else is Equipped there becomes Carried. */
  async equipNow(itemId, slot, alsoCarry = []) {
    const actor = this.actor; const it = actor.items.get(itemId); if (!it) throw new Error('That item is no longer on the character.');
    const others = M.capacityOf(slot) === 1 ? A.managedItems(actor, 'char').filter((i) => i.slot === slot && i.st === 'equipped' && i.id !== itemId).map((i) => i.id) : [];
    const carry = [...new Set([...others, ...alsoCarry])].filter((id) => id !== itemId && actor.items.get(id)?.system?.equipped === 'equipped');
    const updates = [A.statePatch(it, 'equipped', false), ...carry.map((id) => { const o = actor.items.get(id); return A.statePatch(o, 'carried', A.concealedOf(o)); })];
    await actor.updateEmbeddedDocuments('Item', updates);
    return carry.map((id) => actor.items.get(id)?.name).filter(Boolean);
  }

  /** Estimate load after a gear up with Go-Bag's per-item numbers. A moving bag counts with its contents. */
  loadAfter(plan, loadNow) {
    if (!loadNow) return null;
    let delta = 0;
    for (const r of plan.retrieve) {
      const doc = this.docFor(r.item); if (!doc) continue;
      let w = A.movingLoad(doc);
      if (r.entry.st === 'equipped' && ['weapon', 'armor'].includes(doc.type)) w *= A.equippedFactor();
      if (r.entry.st === 'equipped' && doc.type === 'clothing') w -= A.itemLoad(doc); // worn clothing weighs nothing; its pockets still count
      delta += w;
    }
    for (const s of plan.store) { const doc = this.docFor(s.item); if (doc) delta -= A.movingLoad(doc); }
    for (const u of plan.unpackFirst) { const doc = this.docFor(u.item); if (doc) delta += A.looseLoad(doc); }
    const after = Math.round((loadNow.current + delta) * 10) / 10;
    return { head: 'Load after:', body: `≈ ${after} / ${loadNow.max}${after > loadNow.max ? ' · OVER CAPACITY (GEAR UP still works)' : ''}${Number(after) === Number(loadNow.current) ? ', no change' : ` (now ${loadNow.current})`}`, bad: after > loadNow.max };
  }

  stashTabContext(stashes, blocked) {
    const ui = this.ui;
    if (!stashes.some((s) => s.id === ui.stashView)) ui.stashView = stashes[0]?.id ?? null;
    const view = stashes.find((s) => s.id === ui.stashView);
    const inside = (i, owner) => { if (i.packedIn) return ` · in ${owner.items.get(i.packedIn)?.name ?? 'a bag'}`; const n = i.bag ? GB.contentsDeep(owner, i.id).length : 0; return n ? ` · +${n} inside` : ''; };
    const row = (i, owner) => ({ bagTxt: `${inside(i, owner)}${i.held ? ' · held for a deal' : ''}`, id: i.id, name: i.name, img: i.img, slot: M.SLOT_LABEL[i.slot] ?? i.type, st: i.st === 'equipped' ? 'Equipped' : 'Carried', on: ui.picked.has(i.id), uuid: this.docFor(i)?.uuid ?? '' });
    const onList = A.managedItems(this.actor, 'char').map((i) => row(i, this.actor));
    const inList = view ? A.managedItems(view, view.id).map((i) => row(i, view)) : [];
    const linked = new Set(stashes.map((s) => s.id));
    return {
      stashView: ui.stashView, stashViewName: view?.name ?? '',
      stashViewOptions: stashes.map((s) => ({ id: s.id, name: s.name, selected: s.id === ui.stashView })),
      linkOptions: S.eligibleStashes(this.actor).filter((s) => !linked.has(s.id)).map((s) => ({ id: s.id, name: GB.isVehicle(s) ? `${s.name} (vehicle)` : s.name })),
      onList, inList, inEmpty: !inList.length,
      noStore: blocked || !view || !onList.some((r) => r.on), noRetrieve: blocked || !view || !inList.some((r) => r.on),
    };
  }

  /* ================================================================ */
  /* Rendering hooks                                                   */
  /* ================================================================ */

  _onRender(context, options) {
    super._onRender?.(context, options); deckStyle(this.element?.ownerDocument);
    const el = this.element;
    // 0.3.6: a menu with a folded-out list can run past the window's bottom edge; lift it back inside.
    const menu = el.querySelector('.cprlm-ctx');
    if (menu) { const box = el.getBoundingClientRect(); const m = menu.getBoundingClientRect(); const over = m.bottom - (box.bottom - 6); if (over > 0) menu.style.top = `${Math.max(4, menu.offsetTop - over)}px`; }
    el.querySelector('[name="loadoutName"]')?.addEventListener('change', (ev) => this.rename(ev.target.value));
    el.querySelector('[name="leftStash"]')?.addEventListener('change', (ev) => { this.ui.preview.leftStash = ev.target.value; this.render(); });
    el.querySelector('[name="restock"]')?.addEventListener('change', (ev) => { this.ui.preview.restock = ev.target.checked; this.render(); });
    el.querySelector('[name="applyArt"]')?.addEventListener('change', (ev) => this.setApplyArt(ev.target.checked));
    el.querySelector('[name="supplyStash"]')?.addEventListener('change', (ev) => S.setPrefs(this.actor, { supplyStash: ev.target.value }));
    el.querySelector('[name="stashView"]')?.addEventListener('change', (ev) => { this.ui.stashView = ev.target.value; this.ui.picked.clear(); this.render(); });
    el.querySelectorAll('[name="picked"]').forEach((box) => box.addEventListener('change', (ev) => { if (ev.target.checked) this.ui.picked.add(ev.target.value); else this.ui.picked.delete(ev.target.value); this.render(); }));
    // 0.3.16: double-click the big picture or the round one to choose a new file.
    el.querySelectorAll('[data-ctx-art]').forEach((node) => node.addEventListener('dblclick', (ev) => { if (ev.target.closest('.cprlm-dots, input')) return; ev.preventDefault(); ev.stopPropagation(); this.pickArt(node.dataset.ctxArt); }));
    // Dragging any item row out works like dragging it from a sheet.
    el.querySelectorAll('[data-uuid]').forEach((row) => {
      if (!row.dataset.uuid) return;
      row.setAttribute('draggable', 'true');
      row.addEventListener('dragstart', (ev) => ev.dataTransfer.setData('text/plain', JSON.stringify({ type: 'Item', uuid: row.dataset.uuid })));
    });
    // Right-click on a slot, weapon or gear row: act on the real item now.
    const root = el.querySelector('.cprlm-root');
    el.querySelectorAll('[data-ctx-slot], [data-ctx-key], [data-ctx-item], [data-ctx-tab], [data-ctx-art]').forEach((node) => node.addEventListener('contextmenu', (ev) => {
      ev.preventDefault(); ev.stopPropagation();
      this.openCtx(node, ev.clientX, ev.clientY);
    }));
    if (this.ui.ctx || this.ui.stashPanel || this.ui.showChanges) {
      root?.addEventListener('pointerdown', (ev) => {
        if (ev.target.closest('.cprlm-ctx, .cprlm-dots, .cprlm-slot.empty, .cprlm-stashpanel, .cprlm-changes, [data-action="toggleStashPanel"], [data-action="toggleChanges"]')) return;
        Object.assign(this.ui, { ctx: null, stashPanel: false, showChanges: false }); this.render();
      }, { once: true });
    }
    // Drops: onto the doll in Edit mode = add to loadout; onto a Stash-tab column = move.
    el.querySelectorAll('[data-drop]').forEach((zone) => {
      zone.addEventListener('dragover', (ev) => { ev.preventDefault(); zone.classList.add('drag'); }); // `drag`: Deck shows where it would land
      zone.addEventListener('dragleave', (ev) => { if (!zone.contains(ev.relatedTarget)) zone.classList.remove('drag'); });
      zone.addEventListener('drop', (ev) => { zone.classList.remove('drag'); return this.onDrop(ev, zone.dataset.drop); });
    });
  }

  /** Open the item (or loadout tab) menu for a row. Right-click and the ⋮ button both land here (0.3.13). */
  openCtx(node, clientX, clientY) {
    if (!node || this.ui.preview || this.ui.progress) return;
    const d = node.dataset; const box = this.element.querySelector('.cprlm-root').getBoundingClientRect();
    const x = Math.max(4, Math.min(clientX - box.left, box.width - 260));
    if (d.ctxTab) this.ui.ctx = { tab: d.ctxTab, x, y: Math.max(4, clientY - box.top) };
    else if (d.ctxArt) this.ui.ctx = { art: d.ctxArt, x, y: Math.max(4, Math.min(clientY - box.top, box.height - 200)) };
    else {
      if (this.ui.editing || this.ui.tab !== 'doll') return;
      this.ui.ctx = { itemId: d.ctxItem || null, packed: d.ctxPacked === '1', key: d.ctxKey || null, slot: d.ctxSlot || null, pos: Number(d.ctxPos ?? 0), x, y: Math.max(4, Math.min(clientY - box.top, box.height - 240)) };
    }
    Object.assign(this.ui, { stashPanel: false, showChanges: false });
    this.render();
  }
  static _ctxOpen(ev, el) {
    const sel = '[data-ctx-slot], [data-ctx-key], [data-ctx-item], [data-ctx-tab], [data-ctx-art]';
    const node = el.closest(sel) ?? el.parentElement.querySelector(sel); const r = el.getBoundingClientRect();
    this.openCtx(node, r.left, r.bottom + 2);
  }
  /** Deck: the tip has its place under Help, so a narrow window keeps its room for the gear. */
  static _help() { this.ui.help = !this.ui.help; this.render(); }
  /** Deck, narrow: from the weapons to the outfit below them, and back. Only the list moves: `scrollIntoView` would push the window's own bar out of sight too. */
  static _jump(ev, el) { const box = this.element.querySelector('.cprlm-body'), to = this.element.querySelector(el.dataset.to); if (box && to) box.scrollTop += to.getBoundingClientRect().top - box.getBoundingClientRect().top; }
  /** Something was saved: said briefly on Deck, and gone after a while. An Undo beside it stays. */
  saved(long, short) { const text = deckOn() ? short : long; this.ui.status = text; if (deckOn()) setTimeout(() => { if (this.rendered && this.ui.status === text && !this.ui.undo) this.status(''); }, 6000); }
  static async _hintClose() { await S.setPrefs(this.actor, { hintDone: true }); this.render(); }

  async onDrop(event, zone) {
    event.preventDefault();
    const data = A.dragData(event);
    if (data?.type !== 'Item' || !data.uuid) return;
    const item = await A.fromUuidAny(data.uuid);
    if (!item?.parent) return;
    const cur = this.current();
    try {
      if (zone === 'doll') {
        if (!this.ui.editing || !cur) return this.status('Press EDIT MODE first, then drop gear onto the picture to add it.');
        const n = S.itemPool(this.actor).find((i) => i.id === item.id && (i.where === 'char' ? item.parent.id === this.actor.id : i.where === item.parent.id));
        if (!n?.slot) throw new Error('Only weapons, armor, clothing and single gear items on this character or a linked Stash can go in a loadout.');
        const taken = M.entriesInSlot(cur, n.slot).length;
        const pos = M.LIST_SLOTS.includes(n.slot) ? 0 : Math.min(taken, M.capacityOf(n.slot) - 1);
        await this.saveCurrent(M.setSlot(cur, n.slot, pos, n, n.st === 'carried' ? 'carried' : 'equipped'));
        this.status(`${n.name} added to ${cur.name}.`);
      } else if (zone === 'stashCol' && item.parent.id === this.actor.id) {
        this.ui.picked = new Set([item.id]); await LoadoutApp._storePicked.call(this);
      } else if (zone === 'charCol' && item.parent.id === this.ui.stashView) {
        this.ui.picked = new Set([item.id]); await LoadoutApp._retrievePicked.call(this);
      }
    } catch (e) { ui.notifications.warn(e.message); }
  }

  /* ================================================================ */
  /* Guards and progress                                               */
  /* ================================================================ */

  async guarded(fn) {
    if (this._busy) return;
    this._busy = true;
    const release = A.holdSheets([this.actor, ...S.linkedStashes(this.actor)]);
    try { await fn(); } catch (e) { console.error(`[${A.MOD}]`, e); ui.notifications.error(`Loadout stopped: ${e.message}`); this.ui.status = `Stopped: ${e.message}`; }
    finally { release(); this._busy = false; this.ui.progress = null; this.redraw(); }
  }
  /** Re-render only if the window is open (quick swap from the token runs without opening it). */
  redraw() { if (this.rendered) this.render(); }
  step(i, n, label) {
    this.ui.progress = { i: i + 1, n, label, pct: Math.round((100 * i) / n) };
    this.ui.status = `Moving ${i + 1}/${n}: ${label}`;
    this.redraw();
  }

  /* ================================================================ */
  /* Loadout list and editing                                          */
  /* ================================================================ */

  static async _selectLoadout(ev, el) { if (this.ui.progress) return; await S.setPrefs(this.actor, { selected: el.dataset.id }); Object.assign(this.ui, { tab: 'doll', editing: false, picker: null, swap: null, ctx: null, preview: null, confirmDelete: false, undo: null }); this.render(); }
  static async _newLoadout() {
    // 0.3.13 (play test 2026-12-23): ask for a name and a starting point instead of dropping people into Edit.
    if (this._busy) return;
    const names = this.loadouts.map((l) => l.name); const cur = this.current(); const who = esc(this.actor.name);
    const free = (base) => { let name = base; let n = 2; while (names.includes(name)) name = `${base} ${n++}`; return name; };
    const opt = (v, title, sub, on) => `<label style="display:flex;gap:8px;align-items:flex-start;margin:6px 0;cursor:pointer"><input type="radio" name="from" value="${v}" ${on ? 'checked' : ''} style="flex:none;margin-top:3px"><span><b>${title}</b><br><small>${sub}</small></span></label>`;
    const ans = await A.DialogV2().prompt({
      window: { title: 'New loadout' },
      content: `<label>Name <input type="text" name="name" value="${esc(free('New loadout'))}" maxlength="80" style="width:100%" autofocus></label>
        <p style="margin:10px 0 0"><b>Start from</b></p>
        ${opt('on', `What ${who} has on now`, 'Saved as it is. The quickest way: dress first, then save.', true)}
        ${cur ? opt('copy', `A copy of ${esc(cur.name)}`, 'Then change the pieces that are different.', false) : ''}
        ${opt('empty', 'Nothing', 'Pick every piece yourself, also from your Stashes.', false)}
        <p><small>No gear moves until you press GEAR UP.</small></p>`,
      ok: { label: 'Create', callback: (event, button) => ({ name: button.form.elements.name.value, from: button.form.elements.from.value }) },
      rejectClose: false,
    });
    if (!ans) return;
    await this.guarded(async () => {
      const name = free(String(ans.name ?? '').trim().slice(0, 80) || 'New loadout');
      await S.ensureUIDs([this.actor, ...S.linkedStashes(this.actor)]);
      const l = ans.from === 'copy' && cur ? { ...M.duplicateLoadout(cur, names), name } : ans.from === 'empty' ? M.blankLoadout(name) : M.fromCurrent(M.blankLoadout(name), A.managedItems(this.actor, 'char'));
      const on = ans.from !== 'copy' && ans.from !== 'empty';
      await this.saveCurrent(l); await S.setPrefs(this.actor, { selected: l.id, ...(on ? { worn: { id: l.id, at: Date.now() } } : {}) });
      Object.assign(this.ui, { tab: 'doll', editing: !on, picker: null, swap: null, ctx: null, preview: null, confirmDelete: false, undo: null,
        status: `${name} created. Click a slot to choose its gear, then press DONE EDITING.` });
      if (on) this.saved(`${name} saved from what ${this.actor.name} has on.`, `${name} saved.`);
    });
  }
  static async _duplicate() {
    const cur = this.current(); if (!cur) return;
    const l = M.duplicateLoadout(cur, this.loadouts.map((x) => x.name));
    await this.saveCurrent(l); await S.setPrefs(this.actor, { selected: l.id });
    Object.assign(this.ui, { editing: true, preview: null, status: `${l.name} is a copy of ${cur.name}. Change what you need, then press DONE EDITING.` }); this.render();
  }
  static async _toggleEdit() {
    if (!this.ui.editing) await S.ensureUIDs([this.actor, ...S.linkedStashes(this.actor)]);
    Object.assign(this.ui, { editing: !this.ui.editing, picker: null, swap: null, ctx: null, confirmDelete: false, preview: null }); this.render();
  }
  async rename(value) { const cur = this.current(); if (cur) await this.renameLoadout(cur.id, value); }
  async renameLoadout(id, value) {
    const l = this.loadouts.find((x) => x.id === id); const name = String(value ?? '').trim().slice(0, 80);
    if (!l || !name || name === l.name) return;
    if (this.loadouts.some((x) => x.id !== id && x.name.toLowerCase() === name.toLowerCase())) return ui.notifications.warn('Another loadout already has that name.');
    await this.saveCurrent({ ...l, name });
    this.status(`Renamed to ${name}.`);
  }
  static _deleteAsk() { this.ui.confirmDelete = true; this.render(); }
  static _deleteCancel() { this.ui.confirmDelete = false; this.render(); }
  static async _deleteConfirm() {
    const cur = this.current(); if (!cur) return;
    const rest = this.loadouts.filter((l) => l.id !== cur.id);
    await S.saveLoadouts(this.actor, rest); await S.setPrefs(this.actor, { selected: rest[0]?.id ?? null });
    Object.assign(this.ui, { confirmDelete: false, editing: false, status: `Deleted ${cur.name}. No gear was touched.` }); this.render();
  }

  static async _openItem(ev, el) { const doc = el.dataset.uuid ? await A.fromUuidAny(el.dataset.uuid) : null; if (doc) doc.sheet.render(true); }
  static _slotClick(ev, el) {
    const { slot, pos, uuid } = el.dataset;
    if (this.ui.editing) { this.ui.picker = { slot, pos: Number(pos) }; return this.render(); }
    if (uuid) return LoadoutApp._openItem.call(this, ev, el);
    const r = el.getBoundingClientRect(); this.openCtx(el, r.left + 12, r.top + 24); // 0.3.13: an empty slot opens its menu (Equip from…)
  }
  static _addWeapon() { this.ui.picker = { slot: 'weapon', pos: 0 }; this.render(); }
  static _addGear() { this.ui.picker = { slot: 'gear', pos: 0 }; this.render(); }
  static _closePicker() { this.ui.picker = null; this.render(); }
  static async _pickItem(ev, el) {
    const cur = this.current(); const p = this.ui.picker; if (!cur || !p) return;
    const n = S.itemPool(this.actor).find((i) => i.id === el.dataset.id && i.where === el.dataset.where);
    if (!n) return;
    if (!n.uid) { await S.ensureUIDs([n.where === 'char' ? this.actor : game.actors.get(n.where)]); }
    const fresh = S.itemPool(this.actor).find((i) => i.id === n.id && i.where === n.where) ?? n;
    await this.saveCurrent(M.setSlot(cur, p.slot, p.pos, fresh, p.slot === 'weapon' ? 'carried' : 'equipped'));
    if (p.slot === 'gear') this.ui.status = `${fresh.name} added to ${cur.name}. Gear on you that isn't in the loadout is never moved.`;
    this.ui.picker = null; this.render();
  }
  static async _clearSlot() { const cur = this.current(); const p = this.ui.picker; if (!cur || !p) return; await this.saveCurrent(M.clearSlot(cur, p.slot, p.pos)); this.ui.picker = null; this.render(); }
  static async _setEquipped(ev, el) { const cur = this.current(); if (cur) await this.saveCurrent(M.setEntryState(cur, JSON.parse(el.dataset.key), 'equipped')); }
  static async _setCarried(ev, el) { const cur = this.current(); if (cur) await this.saveCurrent(M.setEntryState(cur, JSON.parse(el.dataset.key), 'carried')); }
  static async _removeEntry(ev, el) { const cur = this.current(); if (cur) await this.saveCurrent(M.removeEntry(cur, JSON.parse(el.dataset.key))); }
  static async _toggleConceal(ev, el) { const cur = this.current(); if (cur) { await this.saveCurrent(M.toggleConcealed(cur, JSON.parse(el.dataset.key))); this.status('Saved. GEAR UP conceals it or makes it visible.'); } }

  /* ---------------- art ---------------- */

  async setArt(patch, msg) { const cur = this.current(); if (!cur) return; await this.saveCurrent({ ...cur, art: { ...(cur.art ?? {}), ...patch } }); if (msg) this.status(msg); }
  async setApplyArt(on) { await this.setArt({ apply: !!on }); }
  /** 0.3.16: does this loadout have a picture gear up would still put on, and what to say about it. */
  artState(cur) {
    const a = cur?.art ?? {}; const who = this.actor.name;
    if (!a.portrait && !a.token) return { pending: false, note: 'No picture in this loadout. Double-click here to add one.', preview: '' };
    const news = [a.portrait && a.portrait !== this.actor.img ? 'portrait' : '', a.token && a.token !== this.actor.prototypeToken?.texture?.src ? 'token' : ''].filter(Boolean).join(' and ');
    if (!(a.apply ?? true)) return { pending: false, note: `GEAR UP leaves ${who}'s portrait and token alone (switched off in Edit mode).`, preview: news ? "Portrait and token stay as they are (switched off in this loadout's Edit mode)." : '' };
    return news ? { pending: true, note: `GEAR UP changes ${who}'s ${news} to this look.`, preview: `The ${news} will change.` } : { pending: false, note: `${who} has this look on.`, preview: '' };
  }
  artKind(el) { return (el?.dataset?.kind ?? el?.dataset?.id) === 'token' ? 'token' : 'portrait'; }
  async saveArt(kind, path) {
    await this.setArt({ [kind]: path });
    this.status(!path ? `The ${kind} picture is out of the loadout.` : !(this.current()?.art?.apply ?? true) ? 'Picture saved. GEAR UP leaves it alone: "Swap art on GEAR UP" is off in Edit mode.' : this.artState(this.current()).pending ? 'Picture saved. GEAR UP puts it on.' : 'Picture saved.');
  }
  /** Ask for an image file. The field lives outside the window, so a redraw while the file dialog is open can't lose it. */
  pickArt(kind) {
    this.ui.ctx = null;
    const input = this.element.ownerDocument.createElement('input');
    Object.assign(input, { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/avif,image/gif' });
    input.addEventListener('change', () => { const file = input.files?.[0]; this._artInput = null; if (file) this.saveArtFile(file, kind); }, { once: true });
    this._artInput = input; input.click(); this.render();
  }
  async saveArtFile(file, kind) {
    this.status(`Uploading the ${kind}…`);
    try { await this.saveArt(kind, await uploadArt(this.actor, file, kind)); }
    catch (e) { ui.notifications.warn(e.message); this.status(e.message); }
  }
  static _uploadArt(ev, el) { this.pickArt(this.artKind(el)); }
  static async _linkArt(ev, el) {
    const kind = this.artKind(el); if (this.ui.ctx) { this.ui.ctx = null; this.render(); }
    const input = await A.DialogV2().prompt({
      window: { title: `Image link for the ${kind}` },
      content: `<p>Paste an image link (http/https) or a path inside Foundry's data folder. Works without a GM.</p><input type="text" name="link" style="width:100%" autofocus>`,
      ok: { label: 'Use link', callback: (event, button) => button.form.elements.link.value },
      rejectClose: false,
    });
    if (input == null) return;
    try { await this.saveArt(kind, cleanImageLink(input)); }
    catch (e) { ui.notifications.warn(e.message); }
  }
  static _browseArt(ev, el) {
    const kind = this.artKind(el); const FP = A.FilePickerImpl(); if (this.ui.ctx) { this.ui.ctx = null; this.render(); }
    new FP({ type: 'image', current: this.current()?.art?.[kind] ?? '', callback: (path) => this.saveArt(kind, path) }).browse();
  }
  /** From the picture menu: one of the two. From Edit: both. */
  static async _currentLook(ev, el) {
    this.ui.ctx = null; const both = { portrait: this.actor.img, token: this.actor.prototypeToken?.texture?.src ?? null }; const k = el?.dataset?.id;
    await this.setArt(k ? { [k]: both[k] } : both, `Using ${this.actor.name}'s current ${k || 'portrait and token'}.`);
  }
  static async _clearArt(ev, el) { this.ui.ctx = null; const k = el?.dataset?.id; if (k) return this.saveArt(k, null); await this.setArt({ portrait: null, token: null }, 'The pictures are out of the loadout.'); }

  /* ================================================================ */
  /* Gear up                                                           */
  /* ================================================================ */

  static _gearUp() { this.openPreview('stash'); }
  openPreview(mode) {
    if (journal(this.actor) || supplyJournal(this.actor)) return ui.notifications.warn('Sort out the interrupted transfer first (Review).');
    this.ui.preview = { mode, choices: {}, leftStash: null, restock: this.prefs.restock };
    this.render();
  }
  static _cancelPreview() { this.ui.preview = null; this.render(); }
  static _choice(ev, el) { this.ui.preview.choices[el.dataset.key] = el.dataset.value; this.render(); }
  static _choiceAll(ev, el) {
    const cur = this.current(); const pool = S.itemPool(this.actor);
    const plan = M.planGearUp({ loadout: cur, pool, mode: this.ui.preview.mode, leftStash: 'x' });
    for (const l of plan.leftovers) { this.ui.preview.choices[l.item.id] = el.dataset.value; if (l.item.uid) this.ui.preview.choices[l.item.uid] = el.dataset.value; }
    this.render();
  }

  static async _confirmGearUp() {
    const pv = this.ui.preview; if (!pv) return;
    await this.runGearUp(pv);
  }

  /**
   * 0.3.4 quick swap (token HUD): is this loadout safe to gear up without asking?
   * Returns null, or the reason the window must open: something exists twice, a transfer was
   * interrupted, or an item not in the loadout has no remembered Keep/Store choice yet.
   */
  quickCheck(loadoutId) {
    const actor = this.actor; const l = this.loadouts.find((x) => x.id === loadoutId);
    if (!l) return 'That loadout no longer exists.';
    if (journal(actor) || supplyJournal(actor)) return 'An interrupted transfer needs Review first.';
    const stashes = S.linkedStashes(actor); const prefs = this.prefs;
    const leftStash = this.defaultStash(stashes);
    const plan = M.planGearUp({ loadout: l, pool: S.itemPool(actor), mode: 'stash', choices: prefs.choices, leftStash, defaultChoice: prefs.defaultChoice });
    if (plan.blocked) return `${plan.duplicate.map((e) => e.name).join(', ')} exists twice.`;
    const unknown = plan.leftovers.filter((x) => !x.forced && !((x.item.uid && prefs.choices[x.item.uid]) || prefs.choices[x.item.id]));
    if (unknown.length) return `Keep or Store? ${unknown.map((x) => x.item.name).join(', ')}`;
    return null;
  }

  async runGearUp(pv) {
    await this.guarded(async () => {
      const actor = this.actor; const stashes = S.linkedStashes(actor);
      // Make every item findable after it moves, and backfill UIDs into legacy entries.
      await S.ensureUIDs([actor, ...stashes]);
      let cur = this.current(); let pool = S.itemPool(actor);
      const filled = M.resolveAll(cur, pool).map((r) => (r.item && !r.entry.uid ? { ...r.entry, uid: r.item.uid } : r.entry));
      if (filled.some((e, i) => e !== cur.entries[i])) { cur = { ...cur, entries: filled }; await this.saveCurrent(cur); pool = S.itemPool(actor); }

      const leftStash = pv.leftStash ?? this.defaultStash(stashes);
      const choices = { ...this.prefs.choices, ...pv.choices };
      const plan = M.planGearUp({ loadout: cur, pool, mode: pv.mode, choices, leftStash, defaultChoice: this.prefs.defaultChoice });
      if (plan.blocked) throw new Error('Something in this loadout exists twice. Nothing was moved.');
      // 0.3.9: supplies are planned after the moves (a tracked stack can ride along inside a bag), see the supplies step below.
      let sup = { ops: [], short: [] }; let supProblem = '';

      const steps = [
        ...plan.retrieve.map((r) => ({ label: `${r.item.name} ← ${this.stashName(r.item.where)}`, run: async (map) => { const d = await GB.moveItem(actor, game.actors.get(r.item.where), { from: 'stash', itemId: r.item.id }); map.set(r.item.id, d.id); } })),
        ...plan.unpackFirst.map((u) => ({ label: `${u.item.name} out of its bag`, run: async () => { const d = actor.items.get(u.item.id); if (d) await GB.takeOut(d); } })),
        ...plan.store.map((s) => ({ label: `${s.item.name} → ${this.stashName(s.to)}`, run: async () => { await GB.moveItem(actor, game.actors.get(s.to), { from: 'character', itemId: s.item.id }); } })),
        { label: 'Setting Equipped / Carried / Concealed', run: async (map) => {
          const updates = plan.patches.map((p) => { const it = actor.items.get(map.get(p.sourceId) ?? p.sourceId) ?? GB.byUid(actor, p.uid); return it ? A.statePatch(it, p.st, p.concealed) : null; }).filter(Boolean);
          if (updates.length) await actor.updateEmbeddedDocuments('Item', updates);
        } },
        // 0.3.9: restock / unload last, planned from the counts as they are now. A supply problem is reported, never
        // allowed to undo or skip the gear up itself (found in the full test: a Smoke Grenade came back inside a jacket).
        ...(pv.mode === 'stash' && pv.restock ? [{ label: 'Sorting supplies', run: async () => {
          sup = M.planSupplies({ targets: cur.supplies ?? {}, stacks: this.allStacks(stashes), stashId: leftStash, kind: 'both', untracked: false });
          for (const o of sup.ops) {
            try { await moveSupply(actor, game.actors.get(leftStash), o); }
            catch (e) { console.warn(`[${A.MOD}] supply step`, e); supProblem += ` ${o.name}: ${e.message}`; }
          }
        } }] : []),
      ];
      if ((cur.art?.apply ?? true) && (cur.art?.portrait || cur.art?.token)) steps.push({ label: 'Swapping portrait and token', run: async () => applyArt(actor, cur.art) });

      const map = new Map();
      for (let i = 0; i < steps.length; i++) { this.step(i, steps.length, steps[i].label); await steps[i].run(map); }

      // Remember choices for next time.
      const remembered = { ...this.prefs.choices };
      for (const l of plan.leftovers) if (!l.forced) remembered[l.item.uid ?? l.item.id] = l.decision;
      await S.setPrefs(actor, { choices: remembered, leftStash, restock: !!pv.restock, worn: { id: cur.id, at: Date.now() } });

      const stored = plan.store.length; const kept = plan.leftovers.length - stored;
      const lost = plan.missing.length ? ` ${plan.missing.length} not found.` : '';
      const short = (sup.short.length ? ` ${shortText(sup.short)}` : '') + (supProblem ? ` Supplies not sorted:${supProblem}` : '');
      this.ui.preview = null;
      this.ui.status = pv.mode === 'stash'
        ? `Geared up: ${cur.name}.${[plan.retrieve.length + plan.ridesAlong.length ? `${plan.retrieve.length + plan.ridesAlong.length} from a Stash` : '', stored ? `${stored} stored` : '', kept ? `${kept} extra kept on you` : '', sup.ops.length ? 'supplies sorted' : ''].filter(Boolean).join(', ').replace(/^(.+)$/, ' $1.')}${lost}${short}`
        : `Equipped ${cur.name}.${plan.skipped.length ? ` ${plan.skipped.length} item(s) are in a Stash and were skipped.` : ''}`;
      ui.notifications.info(this.ui.status);
    });
  }

  /* ================================================================ */
  /* Supplies                                                          */
  /* ================================================================ */

  async runSupplies(kind) {
    await this.guarded(async () => {
      const stashes = S.linkedStashes(this.actor); const stashId = this.supplyStash(stashes);
      if (!stashId) throw new Error('Link a Stash first (STASHES, top right).');
      const cur = this.current();
      const plan = M.planSupplies({ targets: cur?.supplies ?? {}, stacks: this.allStacks(stashes), stashId, kind });
      const stash = game.actors.get(stashId);
      if (kind === 'unload' && plan.ops.length) {
        const ok = await A.DialogV2().confirm({ window: { title: `Put extras back in ${stash.name}?` }, content: `<p>${plan.ops.map((o) => `${esc(o.name)}: ${o.n}`).join('<br>')}</p><p>Tracked supplies keep their target; ammo with no target goes back in full.</p>`, rejectClose: false });
        if (!ok) return;
      }
      for (let i = 0; i < plan.ops.length; i++) { const o = plan.ops[i]; this.step(i, plan.ops.length, `${o.name} ${o.to === 'char' ? '+' : '−'}${o.n}`); await moveSupply(this.actor, stash, o); }
      this.ui.status = kind === 'restock'
        ? (plan.short.length ? `Took what ${stash.name} had. ${shortText(plan.short)}` : `Restocked from ${stash.name}.`)
        : `Extras are back in ${stash.name}.`;
    });
  }
  static _restock() { return this.runSupplies('restock'); }
  static _unload() { return this.runSupplies('unload'); }
  static async _targetStep(ev, el) {
    const cur = this.current(); if (!cur) return;
    await this.saveCurrent(M.stepTarget(cur, el.dataset.key, Number(el.dataset.step)));
  }
  static async _untrack(ev, el) {
    const cur = this.current(); if (!cur) return;
    await this.saveCurrent(M.setTarget(cur, el.dataset.key, null));
    this.status(`${el.dataset.name} is no longer tracked in ${cur.name}. Nothing was moved.`);
  }
  static async _track(ev, el) {
    const cur = this.current(); if (!cur) return;
    const have = Number(el.dataset.have || 0);
    await this.saveCurrent(M.setTarget(cur, el.dataset.key, Math.max(1, have)));
    this.status(`${el.dataset.name} is now tracked in ${cur.name}. Use + / − to set how many to carry.`);
  }
  static _toggleAddSupply() { this.ui.addSupply = !this.ui.addSupply; this.render(); }

  /* ================================================================ */
  /* Stash tab                                                         */
  /* ================================================================ */

  static _tab(ev, el) { Object.assign(this.ui, { tab: el.dataset.tab, preview: null, picker: null, swap: null, ctx: null, stashPanel: false, editing: el.dataset.tab === 'doll' ? this.ui.editing : false }); this.ui.picked.clear(); this.render(); }
  static _toggleStashPanel() { Object.assign(this.ui, { stashPanel: !this.ui.stashPanel, ctx: null, showChanges: false }); this.render(); }
  static async _defaultStashSet(ev, el) {
    const s = game.actors.get(el.dataset.id); if (!s) return;
    await S.setPrefs(this.actor, { leftStash: s.id, supplyStash: s.id });
    this.status(`${s.name} is now where GEAR UP stores things, and where supplies come from.`);
  }
  static _toggleChanges() { Object.assign(this.ui, { showChanges: !this.ui.showChanges, stashPanel: false, ctx: null }); this.render(); }
  static _toggleInventory() { this.ui.invOpen = !this.ui.invOpen; this.render(); }
  static _toggleWeaponsCarried() { this.ui.wcOpen = this.ui.wcOpen === false; this.render(); }
  static _toggleBags() { this.ui.bagsOpen = this.ui.bagsOpen === false; this.render(); }
  static async _linkStash(ev, el) {
    const id = this.element.querySelector(el?.dataset?.select ?? '[name="linkStash"]')?.value; const s = game.actors.get(id);
    if (!S.isStash(s) || !S.eligibleStashes(this.actor).some((x) => x.id === id)) return ui.notifications.warn(`Pick a Stash-type container or a vehicle that ${this.actor.name}'s player owns.`);
    await S.setStashIds(this.actor, [...S.stashIds(this.actor), id]);
    this.ui.stashView = id; this.status(`Linked ${s.name}.`);
  }
  static async _unlinkStash(ev, el) {
    const s = game.actors.get(el.dataset.id);
    const ok = await A.DialogV2().confirm({ window: { title: 'Unlink Stash?' }, content: `<p>Unlink <b>${esc(s?.name ?? 'this Stash')}</b>? Nothing inside it moves or is deleted.</p>`, rejectClose: false });
    if (!ok) return;
    await S.setStashIds(this.actor, S.stashIds(this.actor).filter((x) => x !== el.dataset.id));
    this.status(`Unlinked ${s?.name ?? 'Stash'}.`);
  }
  static _openStash(ev, el) { game.actors.get(el.dataset.id ?? this.ui.stashView)?.sheet.render(true); }
  async moveRoots(from) {
    await this.guarded(async () => {
      const stash = game.actors.get(this.ui.stashView); if (!stash) throw new Error('Pick a Stash.');
      const owner = from === 'character' ? this.actor : stash;
      const picked = [...this.ui.picked].filter((id) => owner.items.get(id));
      const ids = picked.filter((id) => { let b = GB.packedIn(owner.items.get(id)); const seen = new Set(); while (b && !seen.has(b)) { if (picked.includes(b)) return false; seen.add(b); b = GB.packedIn(owner.items.get(b)); } return true; });
      if (!ids.length) throw new Error('Tick at least one item.');
      for (let i = 0; i < ids.length; i++) {
        const item = owner.items.get(ids[i]);
        this.step(i, ids.length, `${item.name} ${from === 'character' ? '→' : '←'} ${stash.name}`);
        const dest = await GB.moveItem(this.actor, stash, { from, itemId: ids[i] });
        if (from === 'stash' && dest?.system?.equipped !== 'carried') await this.actor.updateEmbeddedDocuments('Item', [{ _id: dest.id, 'system.equipped': 'carried' }]);
      }
      this.ui.picked.clear();
      this.ui.status = from === 'character' ? `Stored ${ids.length} in ${stash.name}.` : `Got ${ids.length} from ${stash.name}. Carried now.`;
    });
  }
  static _storePicked() { return this.moveRoots('character'); }
  static _retrievePicked() { return this.moveRoots('stash'); }

  /* ================================================================ */
  /* Right-click actions: change the real gear now                     */
  /* ================================================================ */

  static _ctxClose() { this.ui.ctx = null; this.render(); }
  ctxItem() {
    const t = this.ctxTarget(); this.ui.ctx = null;
    if (!t?.it) throw new Error('That item is no longer there.');
    return t;
  }
  static async _ctxKeep() {
    await this.guarded(async () => {
      const { it: n } = this.ctxItem(); const it = this.actor.items.get(n.id); if (!it || n.where !== 'char') throw new Error(`${n.name} isn't on ${this.actor.name}.`);
      await this.actor.updateEmbeddedDocuments('Item', [A.statePatch(it, 'carried', A.concealedOf(it))]);
      this.ui.status = `${it.name} is now Carried.`;
    });
  }
  static async _ctxEquip() {
    await this.guarded(async () => {
      const { it, slot } = this.ctxItem();
      const moved = await this.equipNow(it.id, slot);
      this.ui.status = `${it.name} Equipped.${moved.length ? ` ${moved.join(', ')} now Carried.` : ''}`;
    });
  }
  static async _ctxStore(ev, el) {
    await this.guarded(async () => {
      const { it } = this.ctxItem(); const stash = game.actors.get(el.dataset.id); if (!stash) throw new Error('Pick a linked Stash.');
      this.step(0, 1, `${it.name} → ${stash.name}`);
      await GB.moveItem(this.actor, stash, { from: 'character', itemId: it.id });
      this.ui.status = `${it.name} stored in ${stash.name}.`;
    });
  }
  static async _ctxRetrieve() {
    await this.guarded(async () => {
      const { it, slot } = this.ctxItem(); const stash = game.actors.get(it.where);
      this.step(0, 2, `${it.name} ← ${stash?.name}`);
      const dest = await GB.moveItem(this.actor, stash, { from: 'stash', itemId: it.id });
      this.step(1, 2, `Equipping ${dest.name}`);
      const moved = await this.equipNow(dest.id, slot);
      this.ui.status = `Got ${dest.name} from ${stash.name}, Equipped.${moved.length ? ` ${moved.join(', ')} now Carried.` : ''}`;
    });
  }
  static _ctxSwap() {
    const t = this.ctxTarget(); this.ui.ctx = null; if (!t) return this.render();
    const it = t.it?.where === 'char' ? t.it : null;
    this.ui.swap = { slot: t.slot, pos: t.pos, label: `${it?.st === 'equipped' ? 'Swap' : 'Equip'}: ${t.label}`, replaceId: it?.id ?? null, replaceName: it?.st === 'equipped' ? it.name : null };
    this.render();
  }
  /** "+ Add from inventory" on Worn gear: equip gear now, from the character or a Stash. */
  static _wornAdd() { this.ui.swap = { slot: 'gear', pos: 0, label: 'Equip gear', replaceId: null, replaceName: null }; this.ui.ctx = null; this.render(); }
  /** Concealed / Visible chip outside Edit: the real weapon. */
  static async _toggleConcealLive(ev, el) {
    await this.guarded(async () => {
      const it = this.actor.items.get(el.dataset.id); if (!it) return;
      if (it.system?.equipped === 'equipped' || !A.concealableOf(it)) return;
      await this.actor.updateEmbeddedDocuments('Item', [{ _id: it.id, 'system.concealable.isConcealed': !A.concealedOf(it) }]);
      this.ui.status = `${it.name} is now ${A.concealedOf(this.actor.items.get(it.id)) ? 'concealed' : 'visible'}.`;
    });
  }
  static _toggleSupplies() { this.ui.supOpen = this.ui.supOpen === false; this.render(); }

  /* ---------------- 0.3.5–0.3.6: bags (Go-Bag) ---------------- */
  /* 0.3.6: Carry / Carry all removed; on a character Owned counts as Carried (Lawless, 2026-12-20). */
  /** Open or close a fold-out list in the right-click menu. */
  static _ctxSub(ev, el) { if (!this.ui.ctx) return; this.ui.ctx.sub = this.ui.ctx.sub === el.dataset.sub ? null : el.dataset.sub; this.render(); }
  /** Put the right-clicked item into a bag on the character (Go-Bag; an Equipped item becomes Carried). */
  static async _ctxPack(ev, el) {
    const c = this.ui.ctx; const t = c ? this.ctxTarget() : null;
    const doc = c?.packed ? this.actor.items.get(c.itemId) : t?.raw ?? (t?.it?.where === 'char' ? this.actor.items.get(t.it.id) : null);
    this.ui.ctx = null;
    await this.guarded(async () => {
      if (!doc) throw new Error('That item is no longer there.');
      const bag = this.actor.items.get(el.dataset.id); const was = doc.system?.equipped;
      await GB.packInto(doc, el.dataset.id);
      this.ui.status = `${doc.name} put in ${bag?.name ?? 'the bag'}${was === 'equipped' ? '; no longer Equipped' : ''}.`;
    });
  }
  /** 0.3.7: Equip a packed item from the Bags list (Go-Bag unpacks it as it's equipped). */
  static async _equipPacked(ev, el) {
    this.ui.ctx = null;
    await this.guarded(async () => {
      const it = this.actor.items.get(el.dataset.id); if (!it) throw new Error('That item is no longer there.');
      const slot = A.slotOf(it); if (!slot) throw new Error(`${it.name} can't be equipped.`);
      const bag = this.actor.items.get(GB.packedIn(it) ?? '')?.name;
      const moved = await this.equipNow(it.id, slot);
      this.ui.status = `${it.name} taken out of ${bag ?? 'its bag'} and Equipped.${moved.length ? ` ${moved.join(', ')} now Carried.` : ''}`;
    });
  }
  /** 0.3.7: fold or unfold one bag in the Bags section (remembered per character for this session). */
  static _toggleBag(ev, el) {
    const set = bagFolds(this.actor.id); const id = el.dataset.id;
    if (set.has(id)) set.delete(id); else set.add(id);
    this.render();
  }
  /** Take a packed item out of its bag; it stays on the character as Carried. */
  static async _takeOut(ev, el) {
    await this.guarded(async () => {
      this.ui.ctx = null; const it = this.actor.items.get(el.dataset.id); if (!it) throw new Error('That item is no longer there.');
      const bag = this.actor.items.get(GB.packedIn(it) ?? '')?.name;
      const done = await GB.takeOut(it);
      this.ui.status = done ? `${it.name} taken out of ${bag ?? 'its bag'}; Carried.` : `${it.name} isn't in a bag.`;
    });
  }

  /* ---------------- 0.3.3: SET LOADOUT, since 0.3.16 SAVE WHAT'S ON ---------------- */
  static async _setLoadout() {
    await this.guarded(async () => {
      const cur = this.current(); if (!cur) return;
      await S.ensureUIDs([this.actor]);
      const prev = foundry.utils.deepClone(cur);
      await this.saveCurrent(M.fromCurrent(cur, A.managedItems(this.actor, 'char')));
      await S.setPrefs(this.actor, { worn: { id: cur.id, at: Date.now() } });
      this.ui.undo = { id: cur.id, prev };
      this.saved(`Saved: ${cur.name} is now what ${this.actor.name} has on. Pictures and supplies stay as they were.`, `${cur.name} saved.`);
    });
  }
  static async _undoSet() {
    const u = this.ui.undo; if (!u) return;
    this.ui.undo = null;
    await this.saveCurrent(u.prev);
    this.status(`${u.prev.name} put back as it was.`);
  }

  /* ---------------- 0.3.3: right-click on a loadout tab ---------------- */
  tabLoadout() { const id = this.ui.ctx?.tab; this.ui.ctx = null; return this.loadouts.find((l) => l.id === id) ?? null; }
  static async _tabRename() {
    const l = this.tabLoadout(); if (!l) return this.render();
    this.render();
    const input = await A.DialogV2().prompt({
      window: { title: 'Rename loadout' },
      content: `<input type="text" name="name" value="${esc(l.name)}" maxlength="80" style="width:100%" autofocus>`,
      ok: { label: 'Rename', callback: (event, button) => button.form.elements.name.value },
      rejectClose: false,
    });
    if (input == null) return;
    await this.renameLoadout(l.id, input);
  }
  static async _tabDuplicate() {
    const l = this.tabLoadout(); if (!l) return this.render();
    await S.setPrefs(this.actor, { selected: l.id });
    return LoadoutApp._duplicate.call(this);
  }
  static async _tabDelete() {
    const l = this.tabLoadout(); if (!l) return this.render();
    this.render();
    const ok = await A.DialogV2().confirm({ window: { title: 'Delete loadout?' }, content: `<p>Delete <b>${esc(l.name)}</b>? No gear moves.</p>`, rejectClose: false });
    if (!ok) return;
    const rest = this.loadouts.filter((x) => x.id !== l.id);
    await S.saveLoadouts(this.actor, rest);
    if (this.prefs.selected === l.id) await S.setPrefs(this.actor, { selected: rest[0]?.id ?? null });
    this.status(`Deleted ${l.name}. No gear was touched.`);
  }
  static _closeSwap() { this.ui.swap = null; this.render(); }

  /* Loadout section of the menu: saved plan only */
  static async _ctxPlanChange() {
    const t = this.ctxTarget(); this.ui.ctx = null; if (!t) return this.render();
    await S.ensureUIDs([this.actor, ...S.linkedStashes(this.actor)]);
    this.ui.picker = { slot: t.slot, pos: t.pos, plan: true }; this.render();
  }
  static async _ctxPlanRemove() {
    const t = this.ctxTarget(); this.ui.ctx = null; const cur = this.current(); if (!t?.r || !cur) return this.render();
    await this.saveCurrent(M.removeEntry(cur, t.r.entry)); this.status(`${t.r.entry.name} removed from ${cur.name}. The item itself didn't move.`);
  }
  static async _ctxPlanUse() {
    const t = this.ctxTarget(); this.ui.ctx = null; const cur = this.current(); if (!t?.live || !cur) return this.render();
    await S.ensureUIDs([this.actor]);
    const fresh = A.managedItems(this.actor, 'char').find((i) => i.id === t.live.id); if (!fresh) return this.render();
    const st = t.fixed ? 'equipped' : fresh.st === 'equipped' ? 'equipped' : 'carried';
    await this.saveCurrent(M.setSlot(cur, t.slot, t.fixed ? t.pos : 0, fresh, st));
    this.status(`${cur.name} now uses ${fresh.name}${t.fixed ? '' : ` (${st === 'equipped' ? 'Equipped' : 'Carried'})`}.`);
  }
  static async _ctxPlanState() {
    const t = this.ctxTarget(); this.ui.ctx = null; const cur = this.current(); if (!t?.r || !cur) return this.render();
    const st = t.r.entry.st === 'equipped' ? 'carried' : 'equipped';
    await this.saveCurrent(M.setEntryState(cur, t.r.entry, st)); this.status(`${cur.name} now has ${t.r.entry.name} ${st === 'equipped' ? 'Equipped' : 'Carried'}.`);
  }
  static async _swapPick(ev, el) {
    const sw = this.ui.swap; if (!sw) return;
    await this.guarded(async () => {
      let id = el.dataset.id; const where = el.dataset.where; let name = '';
      if (where !== 'char') {
        const stash = game.actors.get(where);
        this.step(0, 2, `${stash?.items.get(id)?.name} ← ${stash?.name}`);
        const dest = await GB.moveItem(this.actor, stash, { from: 'stash', itemId: id }); id = dest.id;
        this.step(1, 2, `Equipping ${dest.name}`);
      }
      name = this.actor.items.get(id)?.name ?? '';
      const moved = await this.equipNow(id, sw.slot, sw.replaceId ? [sw.replaceId] : []);
      this.ui.swap = null;
      this.ui.status = `${name} Equipped.${moved.length ? ` ${moved.join(', ')} now Carried.` : ''} The saved loadout didn't change.`;
    });
  }

  /* ================================================================ */
  /* Recovery                                                          */
  /* ================================================================ */

  static async _recovery() {
    const actor = this.actor; const D = A.DialogV2();
    if (journal(actor)) {
      const stash = game.actors.get(journal(actor).sourceId === actor.id ? journal(actor).destinationId : journal(actor).sourceId);
      const result = await recoverNative(actor, stash);
      const info = `<p>${esc(result.message)}</p><pre style="max-height:200px;overflow:auto;white-space:pre-wrap;font-size:11px">${esc(JSON.stringify(inspectNative(actor), null, 2))}</pre>`;
      if (!['clear', 'rollback', 'complete'].includes(result.status)) {
        await D.prompt({ window: { title: 'Transfer recovery: check by hand' }, content: `${info}<p>Nothing is deleted or unlocked automatically. Check both inventories; ask the GM if unsure.</p>`, rejectClose: false });
        return;
      }
      const ok = await D.confirm({ window: { title: `Transfer recovery: ${result.status}` }, content: `${info}<p>Do the safe ${esc(result.status)} step?</p>`, rejectClose: false });
      if (ok) { const done = await recoverNative(actor, stash, { perform: true }); ui.notifications.info(done.message); }
    } else if (supplyJournal(actor)) {
      const r = await recoverSupply(actor);
      if (r.status === 'half') {
        const choice = await D.wait({ window: { title: 'Supply move interrupted' }, content: `<p>${esc(r.message)}</p>`, buttons: [{ action: 'complete', label: 'Finish the move' }, { action: 'rollback', label: 'Roll it back' }, { action: 'cancel', label: 'Not now' }], rejectClose: false });
        if (choice === 'complete' || choice === 'rollback') { await recoverSupply(actor, { perform: choice }); ui.notifications.info('Supply record cleared.'); }
      } else if (r.status === 'manual') {
        const ok = await D.confirm({ window: { title: 'Supply move: check by hand' }, content: `<p>${esc(r.message)}</p><p>Clear the record once the counts are right?</p>`, rejectClose: false });
        if (ok) await clearSupplyJournal(actor);
      } else {
        const ok = await D.confirm({ window: { title: 'Supply move' }, content: `<p>${esc(r.message)}</p><p>Clear the record?</p>`, rejectClose: false });
        if (ok) await recoverSupply(actor, { perform: 'clear' });
      }
    }
    this.render();
  }
}
