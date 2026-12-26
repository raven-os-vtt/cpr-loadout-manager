/**
 * 0.4.0: "Crew gear", the GM's list of what every player character has on, one row each. It only shows things: no
 * inventory, no Stashes, no edit buttons. A click on a row opens that character's own Loadout window.
 *
 * Style check: Paul's world macro "Style Checker" scores a character's clothes against the districts. The macro asks for
 * a selected token; we run it as it is, with a stand-in for `canvas` that says this character is selected. The button
 * only shows when the world has the macro and the setting is on, so a game without it is not missing anything.
 */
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
export async function styleCheck(actor) {
  const macro = styleMacro(); if (!macro || !actor) return;
  const layer = canvas?.tokens; const token = actor.getActiveTokens?.()[0] ?? { actor, id: null, name: actor.name, document: actor.prototypeToken };
  const tokens = { controlled: [token], placeables: layer?.placeables ?? [], get: (id) => layer?.get?.(id) ?? null };
  const stand = new Proxy({}, { get: (_t, k) => { if (k === 'tokens') return tokens; const v = canvas?.[k]; return typeof v === 'function' ? v.bind(canvas) : v; } });
  try { await macro.execute({ actor, canvas: stand }); } catch (e) { console.error(`[${A.MOD}] ${STYLE_MACRO}`, e); ui.notifications.error(`The ${STYLE_MACRO} macro stopped: ${e.message}`); }
}

/* ---------------- the window ---------------- */

let open = null;
export class CrewGearApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: CREW_ID, classes: ['cprlm3', 'cprlm-crewwin', 'ros-shield'], tag: 'div',
    window: { title: 'Crew gear', icon: 'fas fa-people-group', resizable: true },
    position: { width: 980, height: 640 },
    actions: {
      member: function (_ev, el) { openLoadout(game.actors.get(el.dataset.id)); },
      style: function (_ev, el) { return styleCheck(game.actors.get(el.dataset.id)); },
    },
  };
  static PARTS = { main: { template: `modules/${A.MOD}/templates/crew.hbs`, scrollable: ['.cprlm-crewlist'] } };

  async _prepareContext() {
    const style = !!styleMacro(); this.ids = new Set();
    const list = groups().map((g) => ({ name: g.name, members: g.members.map(({ actor, user }) => {
      this.ids.add(actor.id);
      try { return { ...gearLook(actor), player: user?.name ?? '', style }; }
      catch (e) { console.error(`[${A.MOD}] crew gear, ${actor.name}`, e); return { id: actor.id, name: actor.name, img: actor.img, player: user?.name ?? '', failed: true }; }
    }) }));
    return { groups: list, problem: A.supportProblem(), gobag: !!game.modules.get('raven-os-go-bag')?.active };
  }
  queue() { clearTimeout(this._t); this._t = setTimeout(() => { if (this.rendered) this.render(); }, 150); }
  async close(options) { if (open === this) open = null; clearTimeout(this._t); return super.close(options); }
}

export function openCrewGear() {
  if (!game.user.isGM) return ui.notifications.warn('Only the GM has the crew list.');
  open ??= new CrewGearApp();
  return open.render({ force: true });
}
/** A character, a Stash or an item changed. Without an id: redraw anyway. A linked Stash counts too, so any container redraws. */
export function refreshCrewGear(actorId) {
  if (!open?.rendered) return;
  if (!actorId || open.ids?.has(actorId) || game.actors.get(actorId)?.type !== 'character') open.queue();
}

/** The GM's console Home gets a tile; there is no page of its own in the list on the left. */
export function registerOnConsole() {
  if (!game.user.isGM || !core()?.console?.register) return;
  try {
    core().console.register({
      id: `${A.MOD}-crew`, label: 'Crew gear', icon: 'fa-solid fa-shirt', order: 30, rail: false, dock: CREW_ID, when: ({ isGM }) => isGM, open: () => openCrewGear(),
      tiles: () => { const all = groups().flatMap((g) => g.members); return all.length ? [{ id: 'gear', order: 60, label: 'Crew gear', value: `${all.length} character${all.length === 1 ? '' : 's'}`, run: () => openCrewGear() }] : []; },
    });
  } catch (e) { console.warn(`[${A.MOD}] console`, e); }
}
