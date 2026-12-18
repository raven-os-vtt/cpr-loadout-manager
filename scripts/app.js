/**
 * CPR Loadout Manager 0.3.0 — the Loadout window (ApplicationV2 + Handlebars).
 * Re-renders in place; refreshes live from item / actor / combat hooks (see main.js).
 */
import * as M from './model.js';
import * as A from './adapter.js';
import * as S from './store.js';
import { transferRoot, journal, recoverNative, inspectNative } from './native-transfer.js';
import { moveSupply, supplyJournal, recoverSupply, clearSupplyJournal } from './supplies.js';
import { applyArt, uploadArt, cleanImageLink } from './art.js';

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const esc = (s) => foundry.utils.escapeHTML?.(String(s ?? '')) ?? String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const OPEN = new Map();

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

/** Re-render any open window that shows this actor (character or one of its Stashes). */
export function refreshFor(actorId) {
  for (const app of OPEN.values()) {
    if (app.actor.id === actorId || S.stashIds(app.actor).includes(actorId)) app.queueRender();
  }
}
export const refreshAll = () => { for (const app of OPEN.values()) app.queueRender(); };

export class LoadoutApp extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor(options = {}) {
    super(options);
    this.actor = options.actor;
    this.ui = { tab: 'doll', editing: false, picker: null, preview: null, confirmDelete: false, progress: null, addSupply: false, picked: new Set(), stashView: null, status: '' };
    this._busy = false;
  }

  static DEFAULT_OPTIONS = {
    classes: ['cprlm3'],
    tag: 'div',
    window: { title: 'Loadout', icon: 'fas fa-vest', resizable: true },
    position: { width: 1140, height: 830 },
    actions: {
      selectLoadout: LoadoutApp._selectLoadout, newLoadout: LoadoutApp._newLoadout, duplicate: LoadoutApp._duplicate,
      toggleEdit: LoadoutApp._toggleEdit, deleteAsk: LoadoutApp._deleteAsk, deleteConfirm: LoadoutApp._deleteConfirm, deleteCancel: LoadoutApp._deleteCancel,
      openItem: LoadoutApp._openItem, slotClick: LoadoutApp._slotClick, pickItem: LoadoutApp._pickItem, clearSlot: LoadoutApp._clearSlot, closePicker: LoadoutApp._closePicker,
      addWeapon: LoadoutApp._addWeapon, setEquipped: LoadoutApp._setEquipped, setCarried: LoadoutApp._setCarried, removeEntry: LoadoutApp._removeEntry,
      toggleConceal: LoadoutApp._toggleConceal, fromCurrent: LoadoutApp._fromCurrent,
      uploadArt: LoadoutApp._uploadArt, linkArt: LoadoutApp._linkArt, browseArt: LoadoutApp._browseArt, currentLook: LoadoutApp._currentLook, clearArt: LoadoutApp._clearArt,
      gearUp: LoadoutApp._gearUp, equipOnly: LoadoutApp._equipOnly, choice: LoadoutApp._choice, choiceAll: LoadoutApp._choiceAll,
      confirmGearUp: LoadoutApp._confirmGearUp, cancelPreview: LoadoutApp._cancelPreview,
      restock: LoadoutApp._restock, unload: LoadoutApp._unload, targetStep: LoadoutApp._targetStep, track: LoadoutApp._track, toggleAddSupply: LoadoutApp._toggleAddSupply,
      tab: LoadoutApp._tab, linkStash: LoadoutApp._linkStash, unlinkStash: LoadoutApp._unlinkStash, openStash: LoadoutApp._openStash,
      storePicked: LoadoutApp._storePicked, retrievePicked: LoadoutApp._retrievePicked, recovery: LoadoutApp._recovery,
    },
  };

  static PARTS = { main: { template: `modules/${A.MOD}/templates/loadout.hbs` } };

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
  allStacks(stashes) { return [...A.supplyStacks(this.actor, 'char'), ...stashes.flatMap((s) => A.supplyStacks(s, s.id))]; }
  docFor(n) { return (n.where === 'char' ? this.actor : game.actors.get(n.where))?.items.get(n.id) ?? null; }
  status(msg) { this.ui.status = msg; this.queueRender(); }

  async _prepareContext() {
    const actor = this.actor; const ui = this.ui;
    const stashes = S.linkedStashes(actor);
    const loadouts = this.loadouts; const cur = this.current(loadouts);
    const pool = S.itemPool(actor);
    const locked = A.inCombat(actor);
    const tx = journal(actor); const stx = supplyJournal(actor);
    const busy = !!ui.progress || locked;
    const ed = ui.editing && !!cur;
    const whereCls = (it) => (!it ? 'missing' : it.where === 'char' ? 'on' : 'stash');
    const whereTxt = (it, status) => (status === 'duplicate' ? 'Duplicated!' : !it ? 'Missing' : it.where === 'char' ? `On ${actor.name}` : this.stashName(it.where));
    const res = cur ? M.resolveAll(cur, pool) : [];
    const key = (e) => JSON.stringify(e.uid ? { uid: e.uid } : { id: e.id, name: e.name });

    // Weapons (and a shield, if any)
    const weapons = res.filter((r) => r.entry.slot === 'weapon' || r.entry.slot === 'shield').map((r) => {
      const doc = r.item ? this.docFor(r.item) : null;
      const stats = doc ? A.weaponStats(doc) : { damage: '—', mag: '' };
      const canConceal = !!r.item?.concealable; const drawn = r.entry.st === 'equipped';
      return {
        key: key(r.entry), name: r.entry.name, img: r.item?.img, uuid: doc?.uuid ?? '', where: whereTxt(r.item, r.status), whereCls: whereCls(r.item),
        damage: r.entry.slot === 'shield' ? 'SHLD' : stats.damage, mag: stats.mag, equipped: drawn,
        concealLabel: !canConceal ? "Can't conceal" : drawn ? 'In hand' : r.entry.concealed ? 'Concealed' : 'Visible',
        concealCls: canConceal && !drawn && r.entry.concealed ? 'on' : '', concealDisabled: !canConceal || drawn || busy,
      };
    });

    // Paper-doll slots
    const groups = M.GROUPS.map((g) => ({
      label: g.label,
      slots: g.slots.map(([slot, pos]) => {
        const r = res.filter((x) => x.entry.slot === slot)[pos];
        const label = slot === 'jewelry' ? `Jewelry ${pos + 1}` : M.SLOT_LABEL[slot];
        if (!r) return { slot, pos, label, empty: true, hint: ed ? 'Click to choose' : '' };
        const doc = r.item ? this.docFor(r.item) : null;
        return { slot, pos, label, name: r.entry.name, img: r.item?.img, uuid: doc?.uuid ?? '', where: whereTxt(r.item, r.status), whereCls: whereCls(r.item), state: r.entry.st === 'equipped' ? '' : 'Carried' };
      }),
    }));

    // Picker
    let picker = null;
    if (ed && ui.picker) {
      const used = new Set(res.filter((r) => r.item).map((r) => r.item.id));
      const options = pool.filter((i) => i.slot === ui.picker.slot && !used.has(i.id))
        .map((i) => ({ id: i.id, where: i.where, name: i.name, img: i.img, whereTxt: whereTxt(i), whereCls: whereCls(i) }));
      picker = { ...ui.picker, label: ui.picker.slot === 'jewelry' ? `Jewelry ${ui.picker.pos + 1}` : M.SLOT_LABEL[ui.picker.slot], options, empty: !options.length, clearable: ui.picker.slot !== 'weapon' };
    }

    // Armor SP from the loadout's armor
    const sp = { head: '—', body: '—' };
    for (const r of res) {
      if (!r.item || r.item.type !== 'armor') continue;
      const v = A.armorSP(this.docFor(r.item));
      if (v?.head != null) sp.head = v.head;
      if (v?.body != null) sp.body = v.body;
    }

    // Supplies
    const stacks = this.allStacks(stashes);
    const targets = cur?.supplies ?? {};
    const supStash = this.supplyStash(stashes);
    const supplies = M.supplyRows(targets, stacks).map((r) => ({ ...r, count: r.tracked ? `${r.have} / ${r.target}` : `${r.have} · extra` }));
    const restockPlan = M.planSupplies({ targets, stacks, stashId: supStash, kind: 'restock' });
    const unloadPlan = M.planSupplies({ targets, stacks, stashId: supStash, kind: 'unload' });
    const stashNames = Object.fromEntries(stashes.map((s) => [s.id, s.name]));
    const addable = ui.addSupply ? M.addableSupplies(targets, stacks, stashNames) : [];

    // Weight (MMuton's module)
    const loadNow = A.actorLoad(actor);
    const load = loadNow ? { text: `${loadNow.current} / ${loadNow.max}`, pct: Math.min(100, loadNow.percentage), over: loadNow.status === 'overweight' } : null;

    // Gear-up preview
    let preview = null;
    if (ui.preview && cur) {
      const leftStash = ui.preview.leftStash ?? this.defaultStash(stashes);
      const choices = { ...this.prefs.choices, ...ui.preview.choices };
      const plan = M.planGearUp({ loadout: cur, pool, mode: ui.preview.mode, choices, leftStash, defaultChoice: this.prefs.defaultChoice });
      const sup = ui.preview.mode === 'stash' && ui.preview.restock ? M.planSupplies({ targets, stacks, stashId: leftStash, kind: 'both', untracked: false }) : { ops: [], short: [] };
      const lines = [];
      if (ui.preview.mode === 'stash') lines.push({ head: `Retrieve (${plan.retrieve.length}):`, body: plan.retrieve.map((r) => `${r.item.name} from ${this.stashName(r.item.where)}`).join(', ') || `nothing, everything is on ${actor.name}` });
      else if (plan.skipped.length) lines.push({ head: `Skipped, in a Stash (${plan.skipped.length}):`, body: plan.skipped.map((e) => e.name).join(', ') });
      if (plan.missing.length) lines.push({ head: `Missing, skipped (${plan.missing.length}):`, body: plan.missing.map((e) => e.name).join(', ') });
      if (plan.duplicate.length) lines.push({ head: 'Blocked:', body: `${plan.duplicate.map((e) => e.name).join(', ')} exists more than once. Sort that out on the sheets first.`, bad: true });
      const weightLine = this.loadAfter(plan, loadNow);
      if (weightLine) lines.push(weightLine);
      lines.push({ head: 'Then:', body: 'wear the loadout as saved, including which weapons are concealed.' });
      preview = {
        mode: ui.preview.mode, title: `${ui.preview.mode === 'stash' ? 'Gear up' : 'Equip only'}: ${cur.name}`, lines,
        leftovers: plan.leftovers.map((l) => ({
          key: l.item.uid ?? l.item.id, name: l.item.name, note: l.item.slot === 'weapon' ? 'weapon' : (M.SLOT_LABEL[l.item.slot] ?? '').toLowerCase(),
          keep: l.decision === 'keep', store: l.decision === 'store', locked: !!l.forced, why: l.forced === 'stacked' ? 'stack, kept' : '',
        })),
        hasLeftovers: plan.leftovers.length > 0, canStore: ui.preview.mode === 'stash' && !!leftStash,
        stashOptions: stashes.map((s) => ({ id: s.id, name: s.name, selected: s.id === leftStash })),
        restock: !!ui.preview.restock, supText: sup.ops.length ? sup.ops.map((o) => `${o.name} ${o.to === 'char' ? '+' : '−'}${o.n}`).join(', ') : 'nothing to do',
        supShort: sup.short.map((s) => `${s.name} ${s.short} short`).join(', '),
        art: !!(cur.art?.apply ?? true), hasArt: !!(cur.art?.portrait || cur.art?.token), blocked: plan.blocked,
      };
    }

    const ready = cur ? M.readiness(cur, pool) : null;
    return {
      actorName: actor.name, isGM: game.user.isGM, canBrowse: game.user.can?.('FILES_BROWSE') ?? game.user.isGM,
      locked, busy, recovery: !!(tx || stx), recoveryText: tx ? `Transfer interrupted: ${tx.rootName} (${tx.phase}).` : stx ? `Supply move interrupted: ${stx.name}.` : '',
      tabDoll: ui.tab === 'doll', tabStash: ui.tab === 'stash',
      loadouts: loadouts.map((l) => { const r = M.readiness(l, pool); return { id: l.id, name: l.name, active: cur?.id === l.id && ui.tab === 'doll', level: r.level }; }),
      cur: cur ? { id: cur.id, name: cur.name, ready: ready.text, level: ready.level, portrait: cur.art?.portrait || null, token: cur.art?.token || null, initials: cur.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase(), applyArt: cur.art?.apply ?? true } : null,
      editing: ed, confirmDelete: ui.confirmDelete, picker,
      weaponsEquipped: weapons.filter((w) => w.equipped), weaponsCarried: weapons.filter((w) => !w.equipped),
      groups, sp, load,
      supplies, addable, addSupply: ui.addSupply, addEmpty: ui.addSupply && !addable.length,
      supplyStashOptions: stashes.map((s) => ({ id: s.id, name: s.name, selected: s.id === supStash })),
      noRestock: busy || !!tx || !!stx || !restockPlan.ops.length, noUnload: busy || !!tx || !!stx || !unloadPlan.ops.length,
      preview, progress: ui.progress, status: locked ? `Locked while ${actor.name} is in combat.` : ui.status,
      blockGear: busy || ed || !!tx || !!stx || !cur,
      stashes: stashes.map((s) => ({ id: s.id, name: s.name, count: A.managedItems(s, s.id).length })),
      stashCount: stashes.length, noStash: !stashes.length,
      ...this.stashTabContext(stashes, busy || !!tx || !!stx),
    };
  }

  /** Estimate load after a gear up, using the weight module's own per-item numbers. */
  loadAfter(plan, loadNow) {
    if (!loadNow) return null;
    let delta = 0;
    for (const r of plan.retrieve) {
      const doc = this.docFor(r.item); if (!doc) continue;
      const unit = A.unitWeight(doc) * Math.max(1, Number(doc.system?.amount ?? 1));
      const factor = r.entry.st === 'equipped' && ['weapon', 'armor'].includes(doc.type) ? A.equippedFactor() : 1;
      delta += unit * factor;
    }
    for (const s of plan.store) { const doc = this.docFor(s.item); if (doc) delta -= A.itemLoad(doc); }
    const after = Math.round((loadNow.current + delta) * 10) / 10;
    return { head: 'Load after:', body: `≈ ${after} / ${loadNow.max}${after > loadNow.max ? ' · OVER CAPACITY (gear up still allowed)' : ''} (now ${loadNow.current})`, bad: after > loadNow.max };
  }

  stashTabContext(stashes, blocked) {
    const ui = this.ui;
    if (!stashes.some((s) => s.id === ui.stashView)) ui.stashView = stashes[0]?.id ?? null;
    const view = stashes.find((s) => s.id === ui.stashView);
    const row = (i) => ({ id: i.id, name: i.name, img: i.img, slot: M.SLOT_LABEL[i.slot] ?? i.type, st: i.st === 'equipped' ? 'Equipped' : i.st === 'carried' ? 'Carried' : 'Owned', on: ui.picked.has(i.id), uuid: this.docFor(i)?.uuid ?? '' });
    const onList = A.managedItems(this.actor, 'char').map(row);
    const inList = view ? A.managedItems(view, view.id).map(row) : [];
    const linked = new Set(stashes.map((s) => s.id));
    return {
      stashView: ui.stashView, stashViewName: view?.name ?? '',
      stashViewOptions: stashes.map((s) => ({ id: s.id, name: s.name, selected: s.id === ui.stashView })),
      linkOptions: S.eligibleStashes().filter((s) => !linked.has(s.id)).map((s) => ({ id: s.id, name: s.name })),
      onList, inList, inEmpty: !inList.length,
      noStore: blocked || !view || !onList.some((r) => r.on), noRetrieve: blocked || !view || !inList.some((r) => r.on),
    };
  }

  /* ================================================================ */
  /* Rendering hooks                                                   */
  /* ================================================================ */

  _onRender(context, options) {
    super._onRender?.(context, options);
    const el = this.element;
    el.querySelector('[name="loadoutName"]')?.addEventListener('change', (ev) => this.rename(ev.target.value));
    el.querySelector('[name="leftStash"]')?.addEventListener('change', (ev) => { this.ui.preview.leftStash = ev.target.value; this.render(); });
    el.querySelector('[name="restock"]')?.addEventListener('change', (ev) => { this.ui.preview.restock = ev.target.checked; this.render(); });
    el.querySelector('[name="applyArt"]')?.addEventListener('change', (ev) => this.setApplyArt(ev.target.checked));
    el.querySelector('[name="supplyStash"]')?.addEventListener('change', (ev) => S.setPrefs(this.actor, { supplyStash: ev.target.value }));
    el.querySelector('[name="stashView"]')?.addEventListener('change', (ev) => { this.ui.stashView = ev.target.value; this.ui.picked.clear(); this.render(); });
    el.querySelectorAll('[name="picked"]').forEach((box) => box.addEventListener('change', (ev) => { if (ev.target.checked) this.ui.picked.add(ev.target.value); else this.ui.picked.delete(ev.target.value); this.render(); }));
    el.querySelector('[name="artFile"]')?.addEventListener('change', (ev) => this.onArtFile(ev));
    // Dragging any item row out works like dragging it from a sheet.
    el.querySelectorAll('[data-uuid]').forEach((row) => {
      if (!row.dataset.uuid) return;
      row.setAttribute('draggable', 'true');
      row.addEventListener('dragstart', (ev) => ev.dataTransfer.setData('text/plain', JSON.stringify({ type: 'Item', uuid: row.dataset.uuid })));
    });
    // Drops: onto the doll in Edit mode = add to loadout; onto a Stash-tab column = move.
    el.querySelectorAll('[data-drop]').forEach((zone) => {
      zone.addEventListener('dragover', (ev) => ev.preventDefault());
      zone.addEventListener('drop', (ev) => this.onDrop(ev, zone.dataset.drop));
    });
  }

  async onDrop(event, zone) {
    event.preventDefault();
    const data = A.dragData(event);
    if (data?.type !== 'Item' || !data.uuid) return;
    const item = await A.fromUuidAny(data.uuid);
    if (!item?.parent) return;
    const cur = this.current();
    try {
      if (zone === 'doll') {
        if (!this.ui.editing || !cur) return this.status('Press Edit first, then drop gear onto the figure to add it.');
        const n = S.itemPool(this.actor).find((i) => i.id === item.id && (i.where === 'char' ? item.parent.id === this.actor.id : i.where === item.parent.id));
        if (!n?.slot) throw new Error('Only weapons, armor and clothing on this character or a linked Stash can go in a loadout.');
        const taken = M.entriesInSlot(cur, n.slot).length;
        const pos = n.slot === 'weapon' ? 0 : Math.min(taken, M.capacityOf(n.slot) - 1);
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
    if (A.inCombat(this.actor)) return ui.notifications.warn(`Loadouts are locked while ${this.actor.name} is in combat.`);
    this._busy = true;
    try { await fn(); } catch (e) { console.error(`[${A.MOD}]`, e); ui.notifications.error(`Loadout stopped: ${e.message}`); this.ui.status = `Stopped: ${e.message}`; }
    finally { this._busy = false; this.ui.progress = null; this.render(); }
  }
  step(i, n, label) {
    if (A.inCombat(this.actor)) throw new Error(`Combat started; stopped after ${i} of ${n} steps.`);
    this.ui.progress = { i: i + 1, n, label, pct: Math.round((100 * i) / n) };
    this.ui.status = `Moving ${i + 1}/${n}: ${label}`;
    this.render();
  }

  /* ================================================================ */
  /* Loadout list and editing                                          */
  /* ================================================================ */

  static async _selectLoadout(ev, el) { if (this.ui.progress) return; await S.setPrefs(this.actor, { selected: el.dataset.id }); Object.assign(this.ui, { tab: 'doll', editing: false, picker: null, preview: null, confirmDelete: false }); this.render(); }
  static async _newLoadout() {
    await this.guarded(async () => {
      const names = this.loadouts.map((l) => l.name); let name = 'New loadout'; let n = 2;
      while (names.includes(name)) name = `New loadout ${n++}`;
      await S.ensureUIDs([this.actor]);
      const l = M.fromCurrent(M.blankLoadout(name), A.managedItems(this.actor, 'char'));
      await this.saveCurrent(l); await S.setPrefs(this.actor, { selected: l.id });
      Object.assign(this.ui, { tab: 'doll', editing: true, preview: null, status: `${name} saved from what ${this.actor.name} has on. Rename it and adjust, then press Done.` });
    });
  }
  static async _duplicate() {
    const cur = this.current(); if (!cur) return;
    const l = M.duplicateLoadout(cur, this.loadouts.map((x) => x.name));
    await this.saveCurrent(l); await S.setPrefs(this.actor, { selected: l.id });
    Object.assign(this.ui, { editing: true, preview: null, status: `Copied ${cur.name}. Change what you need, then press Done.` }); this.render();
  }
  static async _toggleEdit() {
    if (!this.ui.editing) await S.ensureUIDs([this.actor, ...S.linkedStashes(this.actor)]);
    Object.assign(this.ui, { editing: !this.ui.editing, picker: null, confirmDelete: false, preview: null }); this.render();
  }
  async rename(value) {
    const cur = this.current(); const name = String(value ?? '').trim().slice(0, 80);
    if (!cur || !name) return;
    if (this.loadouts.some((l) => l.id !== cur.id && l.name.toLowerCase() === name.toLowerCase())) return ui.notifications.warn('Another loadout already has that name.');
    await this.saveCurrent({ ...cur, name });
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
    this.status('Empty slot. Press Edit to fill it.');
  }
  static _addWeapon() { this.ui.picker = { slot: 'weapon', pos: 0 }; this.render(); }
  static _closePicker() { this.ui.picker = null; this.render(); }
  static async _pickItem(ev, el) {
    const cur = this.current(); const p = this.ui.picker; if (!cur || !p) return;
    const n = S.itemPool(this.actor).find((i) => i.id === el.dataset.id && i.where === el.dataset.where);
    if (!n) return;
    if (!n.uid) { await S.ensureUIDs([n.where === 'char' ? this.actor : game.actors.get(n.where)]); }
    const fresh = S.itemPool(this.actor).find((i) => i.id === n.id && i.where === n.where) ?? n;
    await this.saveCurrent(M.setSlot(cur, p.slot, p.pos, fresh, p.slot === 'weapon' ? 'carried' : 'equipped'));
    this.ui.picker = null; this.render();
  }
  static async _clearSlot() { const cur = this.current(); const p = this.ui.picker; if (!cur || !p) return; await this.saveCurrent(M.clearSlot(cur, p.slot, p.pos)); this.ui.picker = null; this.render(); }
  static async _setEquipped(ev, el) { const cur = this.current(); if (cur) await this.saveCurrent(M.setEntryState(cur, JSON.parse(el.dataset.key), 'equipped')); }
  static async _setCarried(ev, el) { const cur = this.current(); if (cur) await this.saveCurrent(M.setEntryState(cur, JSON.parse(el.dataset.key), 'carried')); }
  static async _removeEntry(ev, el) { const cur = this.current(); if (cur) await this.saveCurrent(M.removeEntry(cur, JSON.parse(el.dataset.key))); }
  static async _toggleConceal(ev, el) { const cur = this.current(); if (cur) { await this.saveCurrent(M.toggleConcealed(cur, JSON.parse(el.dataset.key))); this.status('Saved. Gear up applies concealment.'); } }
  static async _fromCurrent() {
    const cur = this.current(); if (!cur) return;
    await S.ensureUIDs([this.actor]);
    await this.saveCurrent(M.fromCurrent(cur, A.managedItems(this.actor, 'char')));
    this.status(`${cur.name} now matches what ${this.actor.name} has on.`);
  }

  /* ---------------- art ---------------- */

  async setArt(patch, msg) { const cur = this.current(); if (!cur) return; await this.saveCurrent({ ...cur, art: { ...(cur.art ?? {}), ...patch } }); if (msg) this.status(msg); }
  async setApplyArt(on) { await this.setArt({ apply: !!on }); }
  static _uploadArt(ev, el) { this._artKind = el.dataset.kind; this.element.querySelector('[name="artFile"]')?.click(); }
  async onArtFile(ev) {
    const file = ev.target.files?.[0]; ev.target.value = ''; if (!file) return;
    const kind = this._artKind === 'token' ? 'token' : 'portrait';
    this.status(`Uploading ${kind}…`);
    try { const path = await uploadArt(this.actor, file, kind); await this.setArt({ [kind]: path }, `Saved ${kind}: ${path}`); }
    catch (e) { ui.notifications.warn(e.message); this.status(e.message); }
  }
  static async _linkArt(ev, el) {
    const kind = el.dataset.kind === 'token' ? 'token' : 'portrait';
    const input = await A.DialogV2().prompt({
      window: { title: `Image link for ${kind}` },
      content: `<p>Paste an image link (http/https) or a path inside Foundry's data folder.</p><input type="text" name="link" style="width:100%" autofocus>`,
      ok: { label: 'Use link', callback: (event, button) => button.form.elements.link.value },
      rejectClose: false,
    });
    if (input == null) return;
    try { const link = cleanImageLink(input); await this.setArt({ [kind]: link }, link ? `${kind} set from link.` : `${kind} cleared.`); }
    catch (e) { ui.notifications.warn(e.message); }
  }
  static _browseArt(ev, el) {
    const kind = el.dataset.kind === 'token' ? 'token' : 'portrait'; const FP = A.FilePickerImpl();
    new FP({ type: 'image', current: this.current()?.art?.[kind] ?? '', callback: (path) => this.setArt({ [kind]: path }, `${kind} set.`) }).browse();
  }
  static async _currentLook() { await this.setArt({ portrait: this.actor.img, token: this.actor.prototypeToken?.texture?.src ?? null }, `Using ${this.actor.name}'s current portrait and token.`); }
  static async _clearArt() { await this.setArt({ portrait: null, token: null }, 'Loadout art cleared.'); }

  /* ================================================================ */
  /* Gear up                                                           */
  /* ================================================================ */

  static _gearUp() { this.openPreview('stash'); }
  static _equipOnly() { this.openPreview('equip'); }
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
      if (plan.blocked) throw new Error('Some loadout items exist more than once. Nothing was moved.');
      const sup = pv.mode === 'stash' && pv.restock ? M.planSupplies({ targets: cur.supplies ?? {}, stacks: this.allStacks(stashes), stashId: leftStash, kind: 'both', untracked: false }) : { ops: [], short: [] };

      const steps = [
        ...plan.retrieve.map((r) => ({ label: `${r.item.name} ← ${this.stashName(r.item.where)}`, run: async (map) => { const d = await transferRoot(actor, game.actors.get(r.item.where), { from: 'stash', itemId: r.item.id }); map.set(r.item.id, d.id); } })),
        ...plan.store.map((s) => ({ label: `${s.item.name} → ${this.stashName(s.to)}`, run: async () => { await transferRoot(actor, game.actors.get(s.to), { from: 'character', itemId: s.item.id }); } })),
        ...sup.ops.map((o) => ({ label: `${o.name} ${o.to === 'char' ? '+' : '−'}${o.n}`, run: async () => { await moveSupply(actor, game.actors.get(leftStash), o); } })),
        { label: 'Setting Equipped / Carried / Concealed', run: async (map) => {
          const updates = plan.patches.map((p) => { const it = actor.items.get(map.get(p.sourceId) ?? p.sourceId); return it ? A.statePatch(it, p.st, p.concealed) : null; }).filter(Boolean);
          if (updates.length) await actor.updateEmbeddedDocuments('Item', updates);
        } },
      ];
      if ((cur.art?.apply ?? true) && (cur.art?.portrait || cur.art?.token)) steps.push({ label: 'Swapping portrait and token', run: async () => applyArt(actor, cur.art) });

      const map = new Map();
      for (let i = 0; i < steps.length; i++) { this.step(i, steps.length, steps[i].label); await steps[i].run(map); }

      // Remember choices for next time.
      const remembered = { ...this.prefs.choices };
      for (const l of plan.leftovers) if (!l.forced) remembered[l.item.uid ?? l.item.id] = l.decision;
      await S.setPrefs(actor, { choices: remembered, leftStash, restock: !!pv.restock });

      const stored = plan.store.length; const kept = plan.leftovers.length - stored;
      const short = sup.short.length ? ` Still short: ${sup.short.map((s) => `${s.name} ${s.short}`).join(', ')}.` : '';
      this.ui.preview = null;
      this.ui.status = pv.mode === 'stash'
        ? `Geared up: ${cur.name}. ${plan.retrieve.length} retrieved, ${stored} stored, ${kept} kept${sup.ops.length ? ', supplies sorted' : ''}.${short}`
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
      if (!stashId) throw new Error('Link a Stash first (Stash tab).');
      const cur = this.current();
      const plan = M.planSupplies({ targets: cur?.supplies ?? {}, stacks: this.allStacks(stashes), stashId, kind });
      const stash = game.actors.get(stashId);
      if (kind === 'unload' && plan.ops.length) {
        const ok = await A.DialogV2().confirm({ window: { title: `Unload into ${stash.name}?` }, content: `<p>${plan.ops.map((o) => `${esc(o.name)}: ${o.n}`).join('<br>')}</p><p>Tracked supplies keep their target; untracked ammo goes back in full.</p>`, rejectClose: false });
        if (!ok) return;
      }
      for (let i = 0; i < plan.ops.length; i++) { const o = plan.ops[i]; this.step(i, plan.ops.length, `${o.name} ${o.to === 'char' ? '+' : '−'}${o.n}`); await moveSupply(this.actor, stash, o); }
      this.ui.status = kind === 'restock'
        ? (plan.short.length ? `Topped up what ${stash.name} had. Still short: ${plan.short.map((s) => `${s.name} ${s.short}`).join(', ')}.` : `Restocked from ${stash.name}.`)
        : `Unloaded extras into ${stash.name}.`;
    });
  }
  static _restock() { return this.runSupplies('restock'); }
  static _unload() { return this.runSupplies('unload'); }
  static async _targetStep(ev, el) {
    const cur = this.current(); if (!cur) return;
    const k = el.dataset.key; const now = cur.supplies?.[k] ?? 0;
    await this.saveCurrent(M.setTarget(cur, k, now + Number(el.dataset.step)));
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

  static _tab(ev, el) { Object.assign(this.ui, { tab: el.dataset.tab, preview: null, picker: null, editing: el.dataset.tab === 'doll' ? this.ui.editing : false }); this.ui.picked.clear(); this.render(); }
  static async _linkStash() {
    const id = this.element.querySelector('[name="linkStash"]')?.value; const s = game.actors.get(id);
    if (!S.isStash(s)) return ui.notifications.warn('Pick a RED Container actor you own.');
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
      const ids = [...this.ui.picked].filter((id) => owner.items.get(id));
      if (!ids.length) throw new Error('Tick at least one item.');
      for (let i = 0; i < ids.length; i++) {
        const item = owner.items.get(ids[i]);
        this.step(i, ids.length, `${item.name} ${from === 'character' ? '→' : '←'} ${stash.name}`);
        const dest = await transferRoot(this.actor, stash, { from, itemId: ids[i] });
        if (from === 'stash' && dest?.system?.equipped !== 'carried') await this.actor.updateEmbeddedDocuments('Item', [{ _id: dest.id, 'system.equipped': 'carried' }]);
      }
      this.ui.picked.clear();
      this.ui.status = from === 'character' ? `Stored ${ids.length} in ${stash.name}.` : `Retrieved ${ids.length} to ${this.actor.name} as Carried.`;
    });
  }
  static _storePicked() { return this.moveRoots('character'); }
  static _retrievePicked() { return this.moveRoots('stash'); }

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
