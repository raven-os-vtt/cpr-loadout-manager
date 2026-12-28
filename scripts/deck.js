/**
 * 0.5.0: the Deck look (Interface Core 0.21+). Deck is one player's choice: while it runs, this module's Deck stylesheet is added to the
 * page (every rule in it sits under html.ros-deck) and the templates get `deck`. The windows, their buttons and what those do are the same.
 */
import { MOD } from './adapter.js';

const CORE = 'raven-os-interface-core', FILE = 'styles/loadout-deck.css';
/** Bumped with every change to the stylesheet, so no browser keeps an old copy. */
const BUILD = '1';
export const deckOn = () => !!globalThis.game?.modules?.get(CORE)?.api?.deck?.on;
/** Also called for a window that was popped out: that is a page of its own. */
export function deckStyle(doc = globalThis.document) {
  if (!deckOn() || !doc?.head || doc.head.querySelector(`link[data-cpr-loadout="${FILE}"]`)) return;
  const link = doc.createElement('link'); link.rel = 'stylesheet'; link.dataset.cprLoadout = FILE;
  link.href = `${foundry.utils.getRoute(`modules/${MOD}/${FILE}`)}?v=${game.modules.get(MOD).version}-${BUILD}`; doc.head.append(link);
}
/** Our questions wear the same look as our windows. Classic keeps Foundry's own dialog. */
const dressed = (o = {}) => (deckOn() ? { ...o, classes: [...(o.classes ?? []), 'ros', 'cprlm-ask'] } : o);
export const dressedDialogs = (D) => ({ prompt: (o) => D.prompt(dressed(o)), confirm: (o) => D.confirm(dressed(o)), wait: (o) => D.wait(dressed(o)) });
