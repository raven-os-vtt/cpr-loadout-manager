/**
 * CPR Loadout Manager 0.4.1 — entry point.
 * Settings, socket for GM-relayed art uploads, the "Loadout" sheet header button, the token right-click (HUD) button,
 * live refresh hooks.
 */
import { deckStyle } from './deck.js';
import { MOD, supportProblem, managedItems } from './adapter.js';
import { setVersionGate, journal } from './native-transfer.js';
import { supplyJournal } from './supplies.js';
import { getLoadouts, needsMigration, getPrefs, linkedStashes } from './store.js';
import { isVehicle } from './gobag.js';
import { openLoadout, refreshFor, refreshAll, quickGearUp } from './app.js';
import { onSocket, prepareArtFolder, SOCKET } from './art.js';
import { openPlayerGear, refreshPlayerGear, registerOnConsole } from './crew.js';

Hooks.once('init', () => {
  game.settings.register(MOD, 'showActorButton', { name: 'Show "Loadout" button on RED character sheets', scope: 'world', config: true, type: Boolean, default: true });
  game.settings.register(MOD, 'showTokenButton', { name: 'Show a Loadout button when right-clicking a character token', scope: 'world', config: true, type: Boolean, default: true });
  game.settings.register(MOD, 'artFolder', { name: 'Folder for uploaded loadout art', hint: 'Inside Foundry\'s data folder. A GM\'s client makes it. Players with Foundry\'s "Upload New Files" permission save here without a GM.', scope: 'world', config: true, type: String, default: 'cpr-loadouts' });
  game.settings.register(MOD, 'artFolderMade', { scope: 'world', config: false, type: String, default: '' });
  game.settings.register(MOD, 'artMaxMB', { name: 'Largest art upload (MB)', scope: 'world', config: true, type: Number, default: 5, range: { min: 1, max: 20, step: 1 } });
  game.settings.register(MOD, 'showIcons', { name: 'Show item icons in the Loadout window', hint: 'Small item pictures next to weapons, slots, gear, bags and inventory rows. Per player.', scope: 'client', config: true, type: Boolean, default: true, onChange: () => refreshAll() });
  game.settings.register(MOD, 'styleCheck', { name: 'Style check in Player Gear', hint: 'Shows what the world macro named "Style Checker" makes of each character\'s outfit, with a button that opens it. Without that macro neither shows.', scope: 'world', config: true, type: Boolean, default: true, onChange: () => refreshPlayerGear() });
  setVersionGate(supportProblem);
});

Hooks.once('ready', () => {
  const problem = supportProblem();
  if (problem) { console.warn(`[${MOD}] Disabled: ${problem}`); return; }
  game.socket.on(SOCKET, (msg) => onSocket(msg).catch((e) => console.error(`[${MOD}] socket`, e)));
  registerOnConsole();
  prepareArtFolder().catch((e) => console.warn(`[${MOD}] picture folder`, e));
  // 0.3.6: Go-Bag loads its stock weight table after 'ready' and only redraws actor sheets, so stock bags
  // (Carryall…) can be missing from a window opened right after login. Redraw ours when Go-Bag says it's
  // ready (hook asked of Go-Bag 2026-12-20), and once a few seconds after ready until it does.
  Hooks.once('raven-os-go-bag.ready', () => refreshAll());
  setTimeout(() => refreshAll(), 4000);
  game.modules.get(MOD).api = Object.freeze({
    version: game.modules.get(MOD).version,
    open: (actor) => openLoadout(actor ?? canvas?.tokens?.controlled?.[0]?.actor ?? game.user.character),
    /** GM: the list of what every player character has on. `crewGear` is its 0.4.0 name. */
    playerGear: () => openPlayerGear(),
    crewGear: () => openPlayerGear(),
    /** The loadout this character last geared up in: { id, name }, or null. */
    worn: (actor) => { const id = actor ? getPrefs(actor).worn?.id : null, l = id ? getLoadouts(actor).find((x) => x.id === id) : null; return l ? { id: l.id, name: l.name } : null; },
    /** This character's loadouts, for a quick choice elsewhere: [{ id, name, worn, art }]. */
    loadouts: (actor) => { if (!actor) return []; const on = getPrefs(actor).worn?.id; return getLoadouts(actor).map((l) => ({ id: l.id, name: l.name, worn: l.id === on, art: l.art?.token || l.art?.portrait || null })); },
    /** Gear up right away, as from the token's quick list. When something needs a decision, the window opens on it instead. */
    gearUp: (actor, id) => quickGearUp(actor, id),
    /** The Stashes and vehicles linked to this character: [{ actor, name, items, vehicle }]. */
    stashes: (actor) => (actor ? linkedStashes(actor).map((s) => ({ actor: s, name: s.name, items: managedItems(s, s.id).length, vehicle: isVehicle(s) })) : []),
    inspect: (id) => {
      const a = game.actors.get(id);
      return a ? { actor: a.name, loadouts: getLoadouts(a).length, migrationPending: needsMigration(a), transferJournal: journal(a), supplyJournal: supplyJournal(a) } : null;
    },
  });
  console.info(`[${MOD}] ${game.modules.get(MOD).version} ready (native RED Stashes; Item Piles not used).`);
});

Hooks.on('getActorSheetHeaderButtons', (app, buttons) => {
  if (supportProblem() || !game.settings.get(MOD, 'showActorButton')) return;
  const actor = app?.actor ?? app?.object;
  if (actor?.type !== 'character' || !actor.isOwner) return;
  buttons.unshift({ label: 'Loadout', class: 'cpr-loadout-open', icon: 'fas fa-vest', onclick: () => openLoadout(actor) });
});

// RED 0.93 (Foundry V13) actor sheets are ApplicationV2: the button goes in the header controls menu.
Hooks.on('getHeaderControlsActorSheetV2', (app, controls) => {
  if (supportProblem() || !game.settings.get(MOD, 'showActorButton')) return;
  const actor = app?.document ?? app?.actor;
  if (actor?.type !== 'character' || !actor.isOwner) return;
  if (app.options?.actions && !app.options.actions.cprLoadoutOpen) app.options.actions.cprLoadoutOpen = function () { openLoadout(this.document ?? this.actor); };
  if (controls.some((c) => c.action === 'cprLoadoutOpen')) return;
  controls.unshift({ action: 'cprLoadoutOpen', icon: 'fas fa-vest', label: 'Loadout', visible: true });
});

// Live refresh: any change to the character, its items, or a linked Stash re-renders its open window.
const changed = (id) => { refreshFor(id); refreshPlayerGear(id); };
const itemChanged = (item) => { if (item?.parent?.documentName === 'Actor') changed(item.parent.id); };
for (const h of ['createItem', 'updateItem', 'deleteItem']) Hooks.on(h, itemChanged);
Hooks.on('updateActor', (actor) => changed(actor.id));
for (const h of ['createActor', 'deleteActor', 'createMacro', 'updateMacro', 'deleteMacro', 'raven-os.crewsChanged', 'raven-os-go-bag.ready']) Hooks.on(h, () => refreshPlayerGear());
Hooks.on('updateUser', (_u, c) => { if (c && 'character' in c) refreshPlayerGear(); });
// 0.3.13: BODY and damage bonuses can come from active effects (cyberware, drugs, injuries).
for (const h of ['createActiveEffect', 'updateActiveEffect', 'deleteActiveEffect']) Hooks.on(h, (e) => { const a = e?.parent?.documentName === 'Actor' ? e.parent : e?.parent?.parent; if (a?.documentName === 'Actor') changed(a.id); });

// Token right-click (Token HUD): a Loadout button in the right column. V13 passes an HTMLElement, V12 a jQuery object.
// 0.3.4: hovering it lists the character's loadouts; clicking one gears up right away (quickGearUp).
// Clicking the vest itself opens the window.
Hooks.on('renderTokenHUD', (hud, html) => {
  try {
    if (supportProblem() || !game.settings.get(MOD, 'showTokenButton')) return;
    const actor = hud.object?.actor ?? hud.actor;
    if (actor?.type !== 'character' || !(actor.isOwner || game.user.isGM)) return;
    const root = html instanceof HTMLElement ? html : html?.[0];
    const col = root?.querySelector('.col.right');
    if (!col || col.querySelector('.cprlm-hud')) return;
    const esc = (t) => foundry.utils.escapeHTML?.(String(t)) ?? String(t).replace(/[&<>"']/g, '');
    const loadouts = getLoadouts(actor); const worn = getPrefs(actor).worn?.id;
    const wrap = document.createElement('div');
    wrap.className = 'control-icon cprlm-hud';
    if (!loadouts.length) wrap.dataset.tooltip = 'Loadout';
    wrap.setAttribute('role', 'button'); wrap.setAttribute('aria-label', 'Open Loadout'); wrap.tabIndex = 0;
    wrap.innerHTML = `<i class="fas fa-vest"></i>${loadouts.length ? `<div class="cprlm-hud-swap" role="menu"><div class="hd">Gear up</div>${loadouts.map((l) => {
      const art = l.art?.token || l.art?.portrait;
      return `<button type="button" role="menuitem" class="${l.id === worn ? 'worn' : ''}" data-id="${esc(l.id)}">${art ? `<img src="${esc(art)}" alt="">` : '<span class="ph"></span>'}<span>${esc(l.name)}</span>${l.id === worn ? '<i class="fas fa-check"></i>' : ''}</button>`;
    }).join('')}<div class="ft">Click the vest to open the window</div></div>` : ''}`;
    wrap.addEventListener('click', (ev) => {
      ev.preventDefault(); ev.stopPropagation();
      const pick = ev.target.closest('.cprlm-hud-swap button[data-id]');
      if (pick) { hud.close?.() ?? hud.clear?.(); quickGearUp(actor, pick.dataset.id); return; }
      if (ev.target.closest('.cprlm-hud-swap')) return;
      openLoadout(actor);
    });
    wrap.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') openLoadout(actor); });
    col.append(wrap);
  } catch (e) { console.warn(`[${MOD}] token HUD button`, e); }
});

// Deck: its stylesheet is there before the first window opens. When Deck gives up in the middle of a session, what is open is drawn again.
Hooks.once('ready', () => deckStyle());
Hooks.on('raven-os-interface-core.deckStopped', () => { refreshAll(); refreshPlayerGear(); });
