/** Per-preset optional artwork. Token Variant Art is optional. */
export async function selectArtwork(input) {
  if (typeof FilePicker === 'undefined') throw new Error('Foundry File Browser is not available. Paste the image path instead.');
  const fp = new FilePicker({type:'image', current:input.value ?? '', callback:path=>{input.value=path;}});
  return fp.browse();
}

export async function applyPresetArt(actor, art) {
  if (!actor?.isOwner) throw new Error('Actor artwork permission denied.');
  const tokenPath=typeof art?.token === 'string' ? art.token.trim() : '';
  const portraitPath=typeof art?.portrait === 'string' ? art.portrait.trim() : '';
  if(!tokenPath && !portraitPath) return;
  if(portraitPath && portraitPath !== actor.img) await actor.update({img:portraitPath});
  if(!tokenPath) return;
  // Update the prototype token so the loadout appearance persists across scenes.
  const proto=actor.prototypeToken?.texture?.src;
  if(proto !== tokenPath) await actor.update({'prototypeToken.texture.src':tokenPath});
  // Only update in-scene tokens that belong to this Actor and that the user can edit.
  const tokens=(canvas?.tokens?.placeables ?? []).filter(t=>t.actor?.id===actor.id &&
    (t.document?.actorLink || t.actor === actor));
  const tva=game.modules.get('token-variants');
  const api=tva?.active ? tva.api : null;
  for(const token of tokens) {
    if(api && typeof api.updateTokenImage === 'function') {
      // Supported Token Variant Art API; applies image-specific token config.
      await api.updateTokenImage(tokenPath,{token});
    } else {
      await token.document.update({'texture.src':tokenPath});
    }
  }
}
