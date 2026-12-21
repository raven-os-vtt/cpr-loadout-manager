/**
 * CPR Loadout Manager 0.3.12 — loadout art.
 *  - applyArt: portrait + prototype token + this actor's tokens on the scene (Token Variant Art optional).
 *  - uploadArt: player picks an image; the active GM's client saves it into
 *    <folder>/<actorId>/ and answers with the path. Players need no file-upload permission.
 *  - Image links: any http(s) URL or a path inside Foundry's data folder.
 */
import { MOD, FilePickerImpl } from './adapter.js';

export const SOCKET = `module.${MOD}`;
const ALLOWED = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/avif': 'avif', 'image/gif': 'gif' };
const pending = new Map();

export async function applyArt(actor, art) {
  if (!actor?.isOwner) throw new Error('You need Owner permission on this character to change its art.');
  const portrait = typeof art?.portrait === 'string' ? art.portrait.trim() : '';
  const token = typeof art?.token === 'string' ? art.token.trim() : '';
  if (portrait && portrait !== actor.img) await actor.update({ img: portrait });
  if (!token) return;
  if (actor.prototypeToken?.texture?.src !== token) await actor.update({ 'prototypeToken.texture.src': token });
  const tokens = (globalThis.canvas?.tokens?.placeables ?? []).filter((t) => t.actor?.id === actor.id && t.document?.actorLink);
  const tva = game.modules.get('token-variants');
  const api = tva?.active ? tva.api : null;
  for (const t of tokens) {
    if (api && typeof api.updateTokenImage === 'function') await api.updateTokenImage(token, { token: t });
    else await t.document.update({ 'texture.src': token });
  }
}

/** Accept http(s) URLs and relative data paths; reject anything else (javascript:, data:, etc.). */
export function cleanImageLink(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  if (/^https?:\/\/[^\s"'<>]+$/i.test(s)) return s;
  if (/^[\w\-./ %()]+\.(png|jpe?g|webp|avif|gif|svg)$/i.test(s) && !s.includes('..')) return s;
  throw new Error('Use an http(s) image link, or a path inside Foundry\'s data folder ending in .png, .jpg, .webp, .avif, .gif or .svg.');
}

/* ---------------- upload relay ---------------- */

const readAsDataURL = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(file); });

/** Player side: send the file to the active GM and wait for the saved path. */
export async function uploadArt(actor, file, kind) {
  const maxMB = Number(game.settings.get(MOD, 'artMaxMB') || 5);
  if (!ALLOWED[file.type]) throw new Error('Use a PNG, JPG, WEBP, AVIF or GIF image.');
  if (file.size > maxMB * 1024 * 1024) throw new Error(`That image is over ${maxMB} MB.`);
  const dataUrl = await readAsDataURL(file);
  const msg = { op: 'artUpload', reqId: foundry.utils.randomID(), userId: game.user.id, actorId: actor.id, kind, mime: file.type, dataUrl };
  if (game.user.isGM) return saveUpload(msg);
  if (!game.users.activeGM) throw new Error('A GM needs to be online to save uploaded art. You can paste an image link instead.');
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { pending.delete(msg.reqId); reject(new Error('No answer from the GM after 30 seconds. Try again, or paste an image link.')); }, 30000);
    pending.set(msg.reqId, { resolve, reject, timer });
    game.socket.emit(SOCKET, msg);
  });
}

async function ensureDir(path) {
  const FP = FilePickerImpl();
  const parts = path.split('/'); let cur = '';
  for (const p of parts) {
    cur = cur ? `${cur}/${p}` : p;
    try { await FP.createDirectory('data', cur, {}); } catch (e) { if (!/EEXIST|already exists/i.test(String(e?.message ?? e))) throw e; }
  }
}

/** GM side: validate and save. Returns the stored path. */
async function saveUpload(msg) {
  const user = game.users.get(msg.userId); const actor = game.actors.get(msg.actorId);
  if (!user || !actor || !actor.testUserPermission(user, 'OWNER')) throw new Error('Upload refused: the requester does not own that character.');
  const ext = ALLOWED[msg.mime];
  if (!ext || !String(msg.dataUrl).startsWith(`data:${msg.mime};base64,`)) throw new Error('Upload refused: not a supported image.');
  const maxMB = Number(game.settings.get(MOD, 'artMaxMB') || 5);
  const bytes = Uint8Array.from(atob(msg.dataUrl.split(',')[1]), (c) => c.charCodeAt(0));
  if (bytes.length > maxMB * 1024 * 1024) throw new Error(`Upload refused: over ${maxMB} MB.`);
  const folder = `${String(game.settings.get(MOD, 'artFolder') || 'cpr-loadouts').replace(/[^\w\-/]/g, '').replace(/^\/+|\/+$/g, '')}/${actor.id}`;
  await ensureDir(folder);
  const kind = msg.kind === 'token' ? 'token' : 'portrait';
  const file = new File([bytes], `${kind}-${Date.now()}.${ext}`, { type: msg.mime });
  const res = await FilePickerImpl().upload('data', folder, file, {}, { notify: false });
  if (!res?.path) throw new Error('Upload failed on the GM side.');
  return res.path;
}

/** Called from main.js on every client. Only the active GM answers uploads. */
export async function onSocket(msg) {
  if (msg?.op === 'artUpload') {
    if (!game.user.isGM || game.users.activeGM?.id !== game.user.id) return;
    let reply;
    try { reply = { op: 'artUploadResult', reqId: msg.reqId, userId: msg.userId, ok: true, path: await saveUpload(msg) }; }
    catch (e) { reply = { op: 'artUploadResult', reqId: msg.reqId, userId: msg.userId, ok: false, error: e.message }; }
    game.socket.emit(SOCKET, reply);
  } else if (msg?.op === 'artUploadResult' && msg.userId === game.user.id) {
    const p = pending.get(msg.reqId); if (!p) return;
    clearTimeout(p.timer); pending.delete(msg.reqId);
    if (msg.ok) p.resolve(msg.path); else p.reject(new Error(msg.error));
  }
}
