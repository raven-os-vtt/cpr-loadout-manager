/**
 * "Player Gear" (0.4.0 as "Crew gear", slimmed down in 0.4.1): the GM's list of what every player character has on.
 * One slim line each; a click unfolds the rest. It only shows things: no inventory, no Stashes, no edit buttons.
 *
 * Style: Paul's world macro "Style Checker" scores a character's clothes against the districts. Everything it knows is
 * inside the macro, so we run the macro itself, as it is, with two stand-ins: a `canvas` that says this character's token
 * is selected, and (for the line in the list) an `Application` that takes the finished checker instead of opening its
 * window. We then ask that checker for its own numbers. Nothing of the macro is copied. All of it only shows when the
 * world has the macro and the setting is on, so a game without it is not missing anything.
 */
import { deckStyle } from './deck.js';
import * as A from './adapter.js';
import { gearLook } from './look.js';
import { openLoadout } from './app.js';

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const CORE = 'raven-os-interface-core';
export const CREW_ID = 'cprlm-crew';
const STYLE_MACRO = 'Style Checker';
const core = () => (game.modules.get(CORE)?.active ? game.modules.get(CORE).api : null);

/* ---------------- who is in the list ---------------- */

/** Crews from Interface Core, then everyone else who plays a character. Without Interface Core: one group. */
function groups() {
  const seen = new Set(); const take = (id) => { const a = game.actors.get(id); if (a?.type !== 'character' || seen.has(a.id)) return null; seen.add(a.id); return a; };
  let crews = [];
  try { crews = core()?.crews?.list?.() ?? []; } catch (e) { console.warn(`[${A.MOD}] crews`, e); }
  const out = crews.map((c) => ({ name: c.name, members: c.members.map((m) => ({ actor: take(m.character), user: game.users.get(m.userId) })).filter((m) => m.actor) }));
  const rest = game.users.filter((u) => !u.isGM && u.character).map((u) => ({ actor: take(u.character.id), user: u })).filter((m) => m.actor);
  if (rest.length) out.push({ name: out.some((g) => g.members.length) ? 'Not in a crew' : 'The players', members: rest });
  return out.filter((g) => g.members.length);
}

/* ---------------- Style check ---------------- */

export function styleMacro() {
  try { if (!game.settings.get(A.MOD, 'styleCheck')) return null; } catch { return null; }
  const m = game.macros.getName(STYLE_MACRO);
  return m?.type === 'script' && m.canExecute ? m : null;
}
/** What the macro gets for `canvas`: the real one, except that this character's token counts as the selected one. */
function standIn(actor) {
  const layer = canvas?.tokens; const token = actor.getActiveTokens?.()[0] ?? { actor, id: null, name: actor.name, document: actor.prototypeToken };
  const tokens = { controlled: [token], placeables: layer?.placeables ?? [], get: (id) => layer?.get?.(id) ?? null };
  return new Proxy({}, { get: (_t, k) => { if (k === 'tokens') return tokens; const v = canvas?.[k]; return typeof v === 'function' ? v.bind(canvas) : v; } });
}
/** The button: the macro's own window, for this character. */
export async function styleCheck(actor) {
  const macro = styleMacro(); if (!macro || !actor) return;
  try { await macro.execute({ actor, canvas: standIn(actor) }); } catch (e) { console.error(`[${A.MOD}] ${STYLE_MACRO}`, e); ui.notifications.error(`The ${STYLE_MACRO} macro stopped: ${e.message}`); }
}

const looks = new Map(); let warned = false;
const signed = (n) => `${n > 0 ? '+' : ''}${n}`;
/**
 * 0.4.1: what the macro makes of this character, without its window: { rating, flavor, threat, best, worst }, or null
 * when the macro isn't there, is switched off, or is no longer built the way we know it. Worked out again only when
 * the macro or the character's clothes, weapons or armor changed.
 */
export async function styleLook(actor) {
  const macro = styleMacro(); if (!macro || !actor) return null;
  const sig = `${macro.id}|${macro._stats?.modifiedTime ?? ''}|${actor.items.filter((i) => ['clothing', 'weapon', 'armor'].includes(i.type)).map((i) => `${i.id}:${i.system?.equipped}:${i.system?.style ?? ''}:${i.system?.concealable?.isConcealed ? 1 : 0}:${i.system?.price?.market ?? ''}`).join(',')}`;
  const had = looks.get(actor.id); if (had?.sig === sig) return had.look;
  let checker = null; let look = null;
  class Quiet { static get defaultOptions() { return {}; } render() { checker = this; return this; } }
  try {
    await macro.execute({ actor, canvas: standIn(actor), Application: Quiet });
    if (checker) {
      const drip = checker.calculateDripRating(checker.data.totalCost), where = checker.calculateDistrictRatings(), threat = checker.calculateThreatLevel();
      const list = (l) => (l ?? []).map((d) => `${d.name} ${signed(d.score)}`).join(', ');
      look = { rating: String(drip.rating ?? ''), short: String(drip.rating ?? '').replace(/^[^\p{L}\p{N}]+/u, ''), flavor: String(drip.flavor ?? ''), threat: String(threat?.label ?? ''), high: threat?.level === 'high', best: list(where.best), worst: list(where.worst) };
    }
  } catch (e) { if (!warned) { warned = true; console.warn(`[${A.MOD}] ${STYLE_MACRO}: could not read its result by itself; the button still opens it.`, e); } }
  looks.set(actor.id, { sig, look });
  return look;
}

/* ---------------- the window ---------------- */

let open = null;
export class PlayerGearApp extends HandlebarsApplicationMixin(ApplicationV2) {
  unfolded = new Set();
  static DEFAULT_OPTIONS = {
    id: CREW_ID, classes: ['cprlm3', 'cprlm-crewwin', 'ros-shield'], tag: 'div',
    window: { title: 'Player Gear', icon: 'fas fa-people-group', resizable: true },
    position: { width: 980, height: 640 },
    actions: {
      fold: function (_ev, el) { const id = el.dataset.id; if (!this.unfolded.delete(id)) this.unfolded.add(id); this.render(); },
      member: function (_ev, el) { openLoadout(game.actors.get(el.dataset.id)); },
      style: function (_ev, el) { return styleCheck(game.actors.get(el.dataset.id)); },
    },
  };
  static PARTS = { main: { template: `modules/${A.MOD}/templates/crew.hbs`, scrollable: ['.cprlm-crewlist'] } };

  _onRender(context, options) { super._onRender?.(context, options); deckStyle(this.element?.ownerDocument); }
  async _prepareContext() {
    const style = !!styleMacro(); this.ids = new Set(); const list = [];
    for (const g of groups()) {
      const members = [];
      for (const { actor, user } of g.members) {
        this.ids.add(actor.id); const base = { id: actor.id, name: actor.name, img: actor.img, player: user?.name ?? '', open: this.unfolded.has(actor.id), style };
        try { members.push({ ...gearLook(actor), ...base, look: style ? await styleLook(actor) : null }); }
        catch (e) { console.error(`[${A.MOD}] player gear, ${actor.name}`, e); members.push({ ...base, failed: true }); }
      }
      list.push({ name: g.name, members });
    }
    return { groups: list, any: list.length > 0, style, problem: A.supportProblem(), gobag: !!game.modules.get('raven-os-go-bag')?.active };
  }
  queue() { clearTimeout(this._t); this._t = setTimeout(() => { if (this.rendered) this.render(); }, 150); }
  async close(options) { if (open === this) open = null; clearTimeout(this._t); return super.close(options); }
}

export function openPlayerGear() {
  if (!game.user.isGM) return ui.notifications.warn('Only the GM has the Player Gear list.');
  open ??= new PlayerGearApp();
  return open.render({ force: true });
}
/** A character, a Stash or an item changed. Without an id: redraw anyway. A linked Stash counts too, so any container redraws. */
export function refreshPlayerGear(actorId) {
  if (!open?.rendered) return;
  if (!actorId || open.ids?.has(actorId) || game.actors.get(actorId)?.type !== 'character') open.queue();
}

/** The GM's console Home gets a tile; there is no page of its own in the list on the left. */
export function registerOnConsole() {
  if (!game.user.isGM || !core()?.console?.register) return;
  try {
    core().console.register({
      id: `${A.MOD}-crew`, label: 'Player Gear', icon: 'fa-solid fa-shirt', order: 30, rail: false, dock: CREW_ID, when: ({ isGM }) => isGM, open: () => openPlayerGear(),
      tiles: () => { const all = groups().flatMap((g) => g.members); return all.length ? [{ id: 'gear', order: 60, label: 'Player Gear', value: `${all.length} character${all.length === 1 ? '' : 's'}`, run: () => openPlayerGear() }] : []; },
    });
  } catch (e) { console.warn(`[${A.MOD}] console`, e); }
}
