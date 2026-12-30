/**
 * deck.js — the RAVEN//OS look. With Interface Core there, this module's second stylesheet is added to the page (every rule in it sits under
 * html.ros-deck) and the templates get `deck`. Without Interface Core this module stands on its own, in its plain look (styles/loadout.css).
 * The windows, their buttons and what those do are the same either way.
 */
import { MOD } from './adapter.js';

const CORE = 'raven-os-interface-core', FILE = 'styles/loadout-deck.css';
/** Bumped with every change to the stylesheet, so no browser keeps an old copy. */
const BUILD = '8';
/** Is Interface Core there and running? */
export const deckOn = () => !!globalThis.game?.modules?.get(CORE)?.api?.deck?.on;
/** Also called for a window that was popped out: that is a page of its own. */
export function deckStyle(doc = globalThis.document) {
  if (!deckOn() || !doc?.head || doc.head.querySelector(`link[data-cpr-loadout="${FILE}"]`)) return;
  const link = doc.createElement('link'); link.rel = 'stylesheet'; link.dataset.cprLoadout = FILE;
  link.href = `${foundry.utils.getRoute(`modules/${MOD}/${FILE}`)}?v=${game.modules.get(MOD).version}-${BUILD}`; doc.head.append(link);
}
/** Our questions wear the same look as our windows. Without Interface Core they are Foundry's own dialogs. */
const dressed = (o = {}) => (deckOn() ? { ...o, classes: [...(o.classes ?? []), 'ros', 'cprlm-ask'] } : o);
export const dressedDialogs = (D) => ({ prompt: (o) => D.prompt(dressed(o)), confirm: (o) => D.confirm(dressed(o)), wait: (o) => D.wait(dressed(o)) });
