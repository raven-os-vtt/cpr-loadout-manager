/**
 * CPR Loadout native transfer engine — carried over from v0.2.1–0.2.3 unchanged in logic.
 * 0.3.0 change: the RED/Foundry version check is supplied by adapter.js (setVersionGate),
 * so porting to V13 / RED 0.93 doesn't require editing this file.
 *
 * RED 0.92.4 / 0.93.2 native Actor->Actor transfers.
 * Mirrors the official CPRActorSheet._cprOnItemDrop behavior, not Item Piles.
 * Source: CPRActorSheet._cprOnItemDrop, CPRActor.createEmbeddedDocuments,
 * CPRContainerItem.createInstalledObjectData, CPRActor.deleteEmbeddedDocuments.
 * NOTE: runtime validation is required in Foundry; no external socket/GM proxy.
 */
export const UID_KEY = 'cprLoadoutUID';
export const TX_KEY = 'cprLoadoutNativeTransferV1';
const NS='world';
const copy=x=>foundry.utils.deepClone(x);
const arr=x=>Array.isArray(x)?x:[];
export const uidOf=item=>item?.getFlag?.(NS,UID_KEY) || item?.flags?.world?.[UID_KEY] || null;
export const refsOf=item=>arr(item?.system?.installedItems?.list);
const effectSnapshot=item=>[...(item.effects??[])].map(e=>{
  const d=e.toObject?.()??e;
  return {name:d.name??d.label??'',disabled:!!d.disabled,transfer:d.transfer??null,
    changes:arr(d.changes).map(c=>({key:c.key,mode:c.mode,value:c.value,priority:c.priority??null}))};
}).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
const stat=item=>({name:item.name,type:item.type,mag:copy(item.system?.magazine??null),
  sp:copy(item.system?.sp??null),quality:copy(item.system?.quality??null),
  modifiers:copy(item.system?.modifiers??null),effects:effectSnapshot(item)});
const key=item=>JSON.stringify(stat(item));
const assert=(ok,msg)=>{if(!ok)throw new Error(msg);};
// 0.3.1: single gear items (Agent, radio, backpack) move too. RED 0.93 gear has the same container/equippable schema as clothing.
const ROOT_TYPES=['weapon','armor','clothing','gear'];
const isRoot=(owner,item)=>item && item.parent?.id===owner.id && ROOT_TYPES.includes(item.type) && !item.system?.isInstalled && !item.system?.core && !owner.items.some(other=>other.id!==item.id&&refsOf(other).includes(item.id));
export const roots=owner=>owner?.items?.filter(item=>isRoot(owner,item))??[];
export const journal=actor=>actor.getFlag(NS,TX_KEY)??null;
/** 0.3.2: bookkeeping flag writes skip re-rendering open sheets ({render:false}). With a RED character
 * sheet open, each ordinary setFlag redrew the sheet (measured: 5 writes 6.3 s vs 0.4 s). Hooks still fire. */
export const setFlagQuiet=(doc,key,value)=>doc.update({[`flags.${NS}.${key}`]:value},{render:false});
export const unsetFlagQuiet=(doc,key)=>doc.update({[`flags.${NS}.-=${key}`]:null},{render:false});
const get=actorId=>game.actors.get(actorId);
let versionGate=()=>null;
/** fn() returns null when supported, or a message explaining why not. */
export function setVersionGate(fn){versionGate=fn;}
const installedTree=(root,actor)=>{
  const seen=new Set([root.id]), result=[];
  const walk=(item,depth)=>{
    assert(depth<16,`Installation tree too deep on ${root.name}`);
    for(const id of refsOf(item)){
      assert(!seen.has(id),`Duplicate/cyclic installed reference on ${root.name}: ${id}`);
      const child=actor.items.get(id);
      assert(child,`Missing installed item ${id} on ${root.name} (${actor.name}). Stop.`);
      seen.add(id);result.push(child);walk(child,depth+1);
    }
  };walk(root,0);
  for(const child of result){
    // 0.4.0: RED loads a gun by pointing it at a stack of rounds, and two guns may point at the same stack. That is
    // normal, so it no longer stops a move. Anything else (an upgrade, say) can only be in one item at a time.
    const outside=child.type==='ammo'?[]:actor.items.filter(other=>!seen.has(other.id)&&refsOf(other).includes(child.id));
    assert(!outside.length,`${child.name} is installed in ${root.name} and in ${outside.map(x=>x.name).join(', ')} at the same time (${actor.name}). Take it out of one of them on the sheet, then try again.`);
  }
  return result;
};
/** 0.4.0: what goes when `root` leaves `owner`: the item and what is installed in it. A stack of rounds stays when there
 * are rounds left in it, or when another gun is loaded from it (deleting it would unload that gun). */
export const leavingIds=(root,kids,owner)=>{
  const gone=new Set([root.id,...kids.filter(x=>x.type!=='ammo').map(x=>x.id)]);
  const kept=x=>Number(x.system?.amount??0)>0||owner.items.some(other=>!gone.has(other.id)&&refsOf(other).includes(x.id));
  return [root.id,...kids.filter(x=>x.type!=='ammo'||!kept(x)).map(x=>x.id)];
};
const summary=(root,owner)=>{
  const kids=installedTree(root,owner);
  const counts={};
  for(const x of kids){const s=stat(x);delete s.mag;delete s.sp;const k=JSON.stringify(s);counts[k]=(counts[k]||0)+1;}
  return {root:key(root), children:Object.entries(counts).sort((a,b)=>a[0].localeCompare(b[0])), childCount:kids.length};
};
const verifyCopy=(sourceData,destination,destOwner)=>{
  assert(destination,`Destination weapon not found. Source retained.`);
  const s=summary(destination,destOwner);
  assert(JSON.stringify(s)===JSON.stringify(sourceData),`Destination ${destination.name} differs in magazine, SP, installed items, or effects. Source retained; use Recovery.`);
};
/** 0.3.5: exported so gobag.js applies the same checks before a Go-Bag bag move. */
export function checkTransfer(actor,stash){permitted(actor,stash);}
function permitted(actor,stash){
  assert(actor?.isOwner,`No ownership of character.`);
  assert(stash?.isOwner,`No ownership of stash.`);
  // 0.3.12: or a promoted vehicle with Go-Bag cargo (RED mook; same createEmbeddedDocuments path as a character).
  const vehicle=(()=>{try{return !!game.modules.get('raven-os-go-bag')?.api?.isVehicle?.(stash);}catch{return false;}})();
  assert(stash.type==='container'||vehicle,`Linked storage must be a native RED Container Actor or a vehicle with Go-Bag cargo.`);
  assert(actor.id!==stash.id,`Cannot transfer to the same Actor.`);
  const problem=versionGate();
  assert(!problem,problem);
}
async function identify(owner,uid,sourceId){
  let matches=owner.items.filter(x=>uidOf(x)===uid&&x.id!==sourceId);
  if(matches.length!==1)throw new Error(`Expected exactly one destination item with identity ${uid}; found ${matches.length}.`);
  return matches[0];
}
/** Transaction is journaled on CHARACTER before creating destination, and never blindly retried. */
export async function transferRoot(character,stash,{from,itemId}){
  permitted(character,stash);
  assert(!journal(character),'Unfinished native transfer detected. Open Recovery before further transfers.');
  const source=from==='character'?character:stash, destination=source===character?stash:character;
  const item=source.items.get(itemId);
  assert(isRoot(source,item),`Select a non-installed weapon, armor, clothing or gear item on ${source.name}.`);
  assert(!['clothing','gear'].includes(item.type)||Number(item.system?.amount??1)===1,`${item.name} is a stack of ${item.system?.amount}. Stacks move as supplies, not as loadout items.`);
  assert(!item.getFlag('world','cprLoadoutSealedBundleV1'), 'Old sealed packages cannot be transferred by the native engine.');
  assert(typeof item.createInstalledObjectData==='function','RED installed-equipment serialization is not available.');
  const kids=installedTree(item,source);
  const pre=summary(item,source);
  let uid=uidOf(item);
  if(!uid){uid=`cpr-lo-${foundry.utils.randomID()}`;await source.updateEmbeddedDocuments('Item',[{_id:item.id,[`flags.${NS}.${UID_KEY}`]:uid}],{render:false});}
  assert(!destination.items.some(x=>uidOf(x)===uid), `Equipment identity already exists on ${destination.name}: ${item.name}.`);
  // 0.3.8: no same-name check. RED stacks a created item onto a same-name stack unless CPRsplitStack is set
  // (RED 0.92.4 and 0.93.2 both honour it, read 2026-12-20), so the copy is created with it and found by UID.
  const destBeforeIds=destination.items.map(x=>x.id);
  let payload=copy(source.items.get(item.id).toObject());
  delete payload._id;
  payload.flags ??={};payload.flags.world ??={};payload.flags.world[UID_KEY]=uid;
  // 0.3.9: nothing is worn inside a Stash. A worn item stored there lands Carried (the loadout sets its state again on the way back).
  if(destination.type!=='character'&&payload.system?.equipped==='equipped') payload.system.equipped='carried';
  // RED 0.92.x reads the install tree from flags.cprInstallTree; RED 0.93.x moved it to
  // flags['cyberpunk-red-core'].cprInstallTree (fix from 0.2.3-beta.v13.2). Clear stale copies, write where this RED reads.
  const sysNs=game.system.id, treeAtSys=!String(game.system.version).replace(/^v/i,'').startsWith('0.92');
  delete payload.flags.cprInstallTree; if(payload.flags[sysNs]) delete payload.flags[sysNs].cprInstallTree;
  if(kids.length){const tree=copy(item.createInstalledObjectData()); if(treeAtSys) foundry.utils.setProperty(payload.flags,`${sysNs}.cprInstallTree`,tree); else payload.flags.cprInstallTree=tree;}
  // Track every source document that must disappear after commit. Spare ammo stacks
  // (amount > 0) and stacks another gun is loaded from stay, just like on RED's sheet.
  const deletionIds=leavingIds(item,kids,source);
  // Allow RED to set a new ID and reconstruct installed components.
  const tx={version:1,phase:'prepared',characterId:character.id,sourceId:source.id,destinationId:destination.id,originalId:item.id,
    rootName:item.name,rootType:item.type,uid,expected:pre,deletionIds,createdId:null,destBeforeIds,started:Date.now()};
  await setFlagQuiet(character,TX_KEY,tx);
  try{
    await destination.createEmbeddedDocuments('Item',[payload],{createInstalled:true,CPRsplitStack:true});
    // On failure/partial creation, lookup by UID without guessing by name.
    const dest=await identify(destination,uid,item.id);
    tx.createdId=dest.id;tx.phase='created';await setFlagQuiet(character,TX_KEY,tx);
    verifyCopy(pre,dest,destination);
    const original=source.items.get(item.id);
    assert(original&&uidOf(original)===uid,`Original ${item.name} disappeared before commit. Stop.`);
    assert(JSON.stringify(summary(original,source))===JSON.stringify(pre),`Source ${item.name} changed mid-transfer. Stop.`);
    tx.phase='verified';await setFlagQuiet(character,TX_KEY,tx);
    // Exactly RED 0.92.4 sheet deletion policy: leave spare ammo stocks, delete
    // installed non-ammo and zero-quantity ammo references; don't unload mag.
    await source.deleteEmbeddedDocuments('Item',deletionIds,{unloadAmmo:false,deleteInstalled:true});
    assert(deletionIds.every(id=>!source.items.get(id)),`Source item or installed children remain after deletion; recovery required.`);
    verifyCopy(pre,destination.items.get(dest.id),destination);
    tx.phase='committed';await setFlagQuiet(character,TX_KEY,tx);
    await unsetFlagQuiet(character,TX_KEY);
    return dest;
  }catch(error){
    console.error('[CPR Native Transfer] Transaction halted; source has not necessarily been removed. Inspect Recovery and both inventories.',error);
    throw new Error(`${error.message} Transfer halted; do not retry until Recovery is inspected. Original and destination copy may both remain.`);
  }
}
/** Only two safe recovery states: source still exists => rollback verified destination;
 * source gone and one verified destination exists => finalize. Other cases inspect only. */
export async function recoverNative(character,stash,{perform=false}={}){
  const tx=journal(character);if(!tx)return {status:'clean',message:'No incomplete native transfer.'};
  assert(tx.version===1&&tx.characterId===character.id,'Unknown transaction format; manual inspection required.');
  const src=get(tx.sourceId),dst=get(tx.destinationId);
  assert(src&&dst,'Source or destination Actor no longer exists; manual inspection required.');
  assert(src.isOwner&&dst.isOwner,'Ownership required for recovery.');
  const original=src.items.get(tx.originalId);
  const matches=dst.items.filter(i=>uidOf(i)===tx.uid);
  // v0.2.1 records the entire pre-transfer destination inventory. The difference
  // makes an attempted rollback inspectable even when RED created a malformed root.
  const added=Array.isArray(tx.destBeforeIds)?dst.items.filter(i=>!tx.destBeforeIds.includes(i.id)):null;
  if(matches.length!==1){
    if(original&&matches.length===0&&tx.phase==='prepared'&&(!added||added.length===0)){
      // Creation failed before producing anything; preserve original and clear journal only on action.
      if(perform)await unsetFlagQuiet(character,TX_KEY);
      return {status:'clear',message:`Original ${tx.rootName} is present; no matching destination exists.`};
    }
    return {status:'manual',message:`${matches.length} destination matches; do not automatically delete anything.`};
  }
  try{verifyCopy(tx.expected,matches[0],dst);}catch(e){
    return {status:'manual',message:`Destination verification failed: ${e.message} ${added?`The transaction created ${added.length} destination document(s): ${added.map(i=>`${i.name} [${i.id}]`).join(', ')||'none'}.`: 'This older transaction has no pre-transfer destination snapshot.'} Preserve both Actors and inspect. No automatic delete.`};
  }
  if(original){
    // Do not delete the destination automatically unless original+tree verifies too.
    try{assert(JSON.stringify(summary(original,src))===JSON.stringify(tx.expected),'Original changed.');}
    catch(e){return {status:'manual',message:e.message};}
    if(perform){
      const dest=matches[0];const kids=installedTree(dest,dst);
      await dst.deleteEmbeddedDocuments('Item',leavingIds(dest,kids,dst),{unloadAmmo:false,deleteInstalled:true});
      assert(!dst.items.some(x=>uidOf(x)===tx.uid),'Destination still exists; journal retained.');
      await unsetFlagQuiet(character,TX_KEY);
    }
    return {status:'rollback',message:`Original ${tx.rootName} intact; verified destination copy ${perform?'removed':'can be removed'} safely.`};
  }
  if(arr(tx.deletionIds).some(id=>src.items.get(id)))
    return {status:'manual',message:`Original root is gone but one or more installed component documents remain on ${src.name}. Do not clear the journal automatically.`};
  if(perform)await unsetFlagQuiet(character,TX_KEY);
  return {status:'complete',message:`Original gone; ${tx.rootName} exists and validates on ${dst.name}. ${perform?'Journal cleared.':'Finalize journal to continue.'}`};
}

/** Read-only detail for interrupted transfers, including v0.2.0 records. */
export function inspectNative(character){
  const tx=journal(character);
  if(!tx)return {status:'clean',message:'No incomplete transfer journal.'};
  const source=game.actors.get(tx.sourceId),destination=game.actors.get(tx.destinationId);
  const matches=destination?.items?.filter(i=>uidOf(i)===tx.uid)??[];
  const added=Array.isArray(tx.destBeforeIds)?destination?.items?.filter(i=>!tx.destBeforeIds.includes(i.id)).map(i=>({id:i.id,name:i.name,type:i.type,installed:refsOf(i)}))??[]:null;
  return {status:'locked',phase:tx.phase,rootName:tx.rootName,sourceActor:source?.name??'(deleted)',destinationActor:destination?.name??'(deleted)',sourceRootPresent:!!source?.items?.get(tx.originalId),destinationMatches:matches.map(i=>({id:i.id,name:i.name,installed:refsOf(i)})),createdDocuments:added,legacyJournal:!Array.isArray(tx.destBeforeIds)};
}
