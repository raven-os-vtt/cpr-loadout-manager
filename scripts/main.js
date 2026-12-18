/**
 * CPR Loadout Manager 0.3.3 — entry point.
 * Settings, socket for GM-relayed art uploads, the "Loadout" sheet header button, the token right-click (HUD) button,
 * live refresh hooks.
 */
import { MOD, supportProblem } from './adapter.js';
import { setVersionGate, journal } from './native-transfer.js';
import { supplyJournal } from './supplies.js';
import { getLoadouts, needsMigration } from './store.js';
import { openLoadout, refreshFor, refreshAll } from './app.js';
import { onSocket, SOCKET } from './art.js';

Hooks.once('init', () => {
  game.settings.register(MOD, 'showActorButton', { name: 'Show "Loadout" button on RED character sheets', scope: 'world', config: true, type: Boolean, default: true });
  game.settings.register(MOD, 'showTokenButton', { name: 'Show a Loadout button when right-clicking a character token', scope: 'world', config: true, type: Boolean, default: true });
  game.settings.register(MOD, 'artFolder', { name: 'Folder for uploaded loadout art', hint: 'Inside Foundry\'s data folder. Each character gets a subfolder.', scope: 'world', config: true, type: String, default: 'cpr-loadouts' });
  game.settings.register(MOD, 'artMaxMB', { name: 'Largest art upload (MB)', scope: 'world', config: true, type: Number, default: 5, range: { min: 1, max: 20, step: 1 } });
  setVersionGate(supportProblem);
});

Hooks.once('ready', () => {
  const problem = supportProblem();
  if (problem) { console.warn(`[${MOD}] Disabled: ${problem}`); return; }
  game.socket.on(SOCKET, (msg) => onSocket(msg).catch((e) => console.error(`[${MOD}] socket`, e)));
  game.modules.get(MOD).api = Object.freeze({
    version: game.modules.get(MOD).version,
    open: (actor) => openLoadout(actor ?? canvas?.tokens?.controlled?.[0]?.actor ?? game.user.character),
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
const itemChanged = (item) => { if (item?.parent?.documentName === 'Actor') refreshFor(item.parent.id); };
for (const h of ['createItem', 'updateItem', 'deleteItem']) Hooks.on(h, itemChanged);
Hooks.on('updateActor', (actor) => refreshFor(actor.id));
for (const h of ['createCombat', 'updateCombat', 'deleteCombat', 'createCombatant', 'deleteCombatant']) Hooks.on(h, () => refreshAll());

// Token right-click (Token HUD): a Loadout button in the right column. V13 passes an HTMLElement, V12 a jQuery object.
Hooks.on('renderTokenHUD', (hud, html) => {
  try {
    if (supportProblem() || !game.settings.get(MOD, 'showTokenButton')) return;
    const actor = hud.object?.actor ?? hud.actor;
    if (actor?.type !== 'character' || !(actor.isOwner || game.user.isGM)) return;
    const root = html instanceof HTMLElement ? html : html?.[0];
    const col = root?.querySelector('.col.right');
    if (!col || col.querySelector('.cprlm-hud')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'control-icon cprlm-hud';
    btn.dataset.tooltip = 'Loadout';
    btn.setAttribute('aria-label', 'Open Loadout');
    btn.innerHTML = '<i class="fas fa-vest"></i>';
    btn.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); openLoadout(actor); });
    col.append(btn);
  } catch (e) { console.warn(`[${MOD}] token HUD button`, e); }
});
