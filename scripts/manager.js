/** Cyberpunk RED Loadout Manager v0.2.3 — RAVEN visual edition; v0.2.2 transfer logic preserved. */
import {applyPresetArt,selectArtwork} from './art.js';
import {roots,uidOf,transferRoot,journal,recoverNative,inspectNative} from './native-transfer.js';
const MOD='cpr-loadout-manager';
const NS='world',PRESETS='cprLoadoutsV1',LOCKER='cprLoadoutStashId',UID='cprLoadoutUID';
const clone=x=>foundry.utils.deepClone(x);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const category=i=>({weapon:'weapon',armor:'armor',clothing:'fashion'})[i?.type]??null;
const state=i=>['owned','carried','equipped'].includes(i?.system?.equipped)?i.system.equipped:null;
const allowed=(scope,cat)=>scope==='full'||(scope==='combat'&&['weapon','armor'].includes(cat))||(scope==='fashion'&&cat==='fashion');
const fmt=i=>`${i.name} · ${i.type}`;
const getPresets=a=>clone(a.getFlag(NS,PRESETS)??[]);
const inCombat=a=>game.combats.some(c=>c.started&&c.combatants.some(cb=>cb.actor?.id===a.id||cb.actorId===a.id));
const owns=a=>!!(a&&(a.isOwner||game.user.isGM));
const isStash=a=>!!(a?.documentName==='Actor'&&a.type==='container'&&owns(a));
const stashFor=a=>{const s=game.actors.get(a.getFlag(NS,LOCKER));return isStash(s)?s:null;};
const equivalents=(owner,ref)=>{
  if(ref.uid){const byUid=owner.items.filter(i=>uidOf(i)===ref.uid&&category(i)===ref.category);if(byUid.length)return byUid;}
  // Only unique fallback when no copies with same UID in either location.
  return owner.items.filter(i=>i.id===ref.id&&i.name===ref.name&&i.type===ref.type);
};
const findRef=(character,stash,ref)=>{
  const direct=[character,stash].map(a=>equivalents(a,ref));
  if(direct[0].length+direct[1].length===1)return {where:direct[0].length?character:stash,item:(direct[0][0]||direct[1][0])};
  if(direct[0].length+direct[1].length>1)throw new Error(`Duplicate equipment identity for ${ref.name}. Resolve manually.`);
  const all=[...character.items,...stash.items].filter(i=>i.name===ref.name&&i.type===ref.type&&category(i)===ref.category);
  if(all.length===1)return {where:all[0].parent,item:all[0]};
  throw new Error(`${ref.name}: ${all.length?'ambiguous copies':'not found'} in character or linked stash. No transfer attempted.`);
};
const allowedItems=(owner,scope)=>roots(owner).filter(i=>category(i)&&allowed(scope,category(i))&&state(i));
async function ensureUIDs(actor,items){
  const patches=[];const used=new Set(game.actors.contents.flatMap(a=>a.items.contents.map(i=>uidOf(i)).filter(Boolean)));
  for(const item of items){if(!uidOf(item)){let uid;do{uid=`cpr-lo-${foundry.utils.randomID()}`;}while(used.has(uid));used.add(uid);patches.push({_id:item.id,[`flags.${NS}.${UID}`]:uid});}}
  if(patches.length)await actor.updateEmbeddedDocuments('Item',patches);
}
const mustNoTxn=a=>{if(journal(a))throw new Error('An incomplete RED-native transfer is recorded. Inspect Recovery before new transfers.');};
const cssCards=(presets,index)=>presets.map((p,i)=>`<button type="button" class="cprlm-preset-tile ${i===index?'is-active':''}" data-preset-index="${i}"><span class="cprlm-preset-name">${esc(p.name)}</span><span class="cprlm-preset-scope">${esc(p.scope)} · ${(p.items??[]).length} item(s)</span></button>`).join('')||'<div class="cprlm-empty">No presets saved.</div>';
const opt=(arr,selected)=>arr.map(({value,label})=>`<option value="${esc(value)}" ${value===selected?'selected':''}>${esc(label)}</option>`).join('');
const snapshotItem=i=>({id:i.id,uid:uidOf(i),name:i.name,type:i.type,category:category(i),equippedState:state(i)});

export async function openLoadoutManager(selectedActor=null){
  const actor=selectedActor??canvas?.tokens?.controlled?.[0]?.actor??game.user.character;
  if(!actor||actor.type!=='character'||!owns(actor))return ui.notifications.warn('Select a Cyberpunk RED character you own.');
  let busy=false, expanded=true;
  const last=game.settings.get(MOD,'selectedPresetByActor')??{};
  let selected=last[actor.id]??getPresets(actor)[0]?.name??null;
  const remember=name=>{
    selected=name;
    const next=clone(game.settings.get(MOD,'selectedPresetByActor')??{});
    if(name)next[actor.id]=name;else delete next[actor.id];
    game.settings.set(MOD,'selectedPresetByActor',next).catch(e=>console.warn('[CPR Loadout] Preset selection',e));
  };
  function render(){
    const ps=getPresets(actor),index=Math.max(0,ps.findIndex(p=>p.name===selected));
    const current=ps[index],stash=stashFor(actor),tx=journal(actor);
    // Deliberately never show Characters, Mooks, etc. in the storage picker.
    const eligible=game.actors.contents.filter(a=>a.type==='container'&&isStash(a));
    const stashOptions=opt([{value:'',label:'— No RED Stash linked —'},...eligible.map(a=>({value:a.id,label:`${a.name} (${a.id})`}))],stash?.id??'');
    const equipped=actor.items.filter(i=>category(i)&&state(i)==='equipped').length;
    const carried=actor.items.filter(i=>category(i)&&state(i)==='carried').length;
    const sources=allowedItems(actor,'full'),stored=stash?roots(stash).filter(i=>category(i)):[];
    const safeBatchChecks=(items,name)=>items.length?items.map(i=>`<label class="cprlm-batch-row"><input type="checkbox" name="${name}" value="${esc(i.id)}"/><span>${esc(i.name)}</span><small>${esc(i.type)}</small></label>`).join(''):'<p class="cprlm-mini">No eligible equipment</p>';
    const content=`<form class="cprlm cpr-loadout-manager raven-ui" data-raven-theme="loadout" autocomplete="off">
      <div class="cprlm-system-strip" aria-label="RAVEN operating system"><span class="cprlm-os-id">RAVEN<span class="cprlm-os-slash">//</span>OS</span><span class="cprlm-os-location">NIGHT CITY · 2045 <span class="cprlm-strip-divider">/</span> PERSONAL ARMORY</span><span class="cprlm-link-status"><span class="cprlm-link-dot" aria-hidden="true"></span> SYSTEM ONLINE</span></div>
      <div class="cprlm-header rv-head"><div class="cprlm-title"><div class="cprlm-kicker rv-kicker">SECURE EQUIPMENT CONTROL <span class="cprlm-header-cross">//</span> OPERATOR TERMINAL 02</div><div class="cprlm-h1 rv-title">LOADOUT<span class="cprlm-title-slash">//</span>MANAGER</div><div class="cprlm-sub rv-subtitle"><span class="cprlm-operator-tag">OPERATOR</span> <strong>${esc(actor.name)}</strong> <span class="cprlm-header-cross">//</span> NATIVE RED STASH</div></div><div class="cprlm-header-meta"><div class="cprlm-version">MODULE v0.2.3 BETA</div><div class="cprlm-meta-line">RAVEN VISUAL BUILD 01</div></div></div>
      <div class="cprlm-status-caption"><span>LIVE INVENTORY TELEMETRY</span><span class="cprlm-status-caption-right">${tx?'TRANSFER INTEGRITY // REVIEW REQUIRED':'TRANSFER INTEGRITY // STANDBY'}</span></div>
      <div class="cprlm-badges"><span class="cprlm-badge cprlm-badge--cyan">${equipped} Equipped</span><span class="cprlm-badge cprlm-badge--yellow">${carried} Carried</span><span class="cprlm-badge ${stash?'cprlm-badge--green':'cprlm-badge--muted'}">${stash?'Stash: '+esc(stash.name):'No RED Stash'}</span>${tx?'<span class="cprlm-badge cprlm-badge--danger">RECOVERY REQUIRED</span>':''}</div>
      <div class="cprlm-workspace"><aside class="cprlm-sidebar">
        <section class="cprlm-card cprlm-presets-panel"><button type="button" class="cprlm-presets-toggle" data-toggle="presets" aria-expanded="${expanded}"><span class="cprlm-presets-title"><i class="fas fa-list"></i> LOADOUTS</span><span class="cprlm-presets-controls"><span class="cprlm-count">${ps.length}</span><i class="fas fa-chevron-down cprlm-collapse-icon"></i></span></button>
          <select name="preset" class="cprlm-native-select" aria-label="Selected loadout">${ps.map((p,i)=>`<option value="${i}" ${i===index?'selected':''}>${esc(p.name)}</option>`).join('')||'<option value="">None</option>'}</select>
          <div class="cprlm-preset-content" ${expanded?'':'hidden'}><div class="cprlm-preset-list">${cssCards(ps,index)}</div><p class="cprlm-mini">Your selected preset is remembered.</p></div><div class="cprlm-preset-current" ${expanded?'hidden':''}>Selected: <strong>${esc(current?.name??'None')}</strong></div></section>
        <section class="cprlm-card cprlm-storage-panel"><h3><i class="fas fa-warehouse"></i> Native RED Stash</h3><label class="cprlm-label">Linked container</label><select name="stash">${stashOptions}</select><div class="cprlm-actions cprlm-locker-actions"><button type="button" data-action="link"><i class="fas fa-link"></i> Link</button><button type="button" class="cprlm-primary" data-action="open-stash" ${stash?'':'disabled'}><i class="fas fa-box-open"></i> Open Stash</button></div>
          <p class="cprlm-mini">Must be a native RED Container Actor configured as Stash. Owner permissions required. No Item Piles.</p>
          <div class="cprlm-transfer-dock"><div class="cprlm-dock-title"><i class="fas fa-exchange-alt"></i> Equipment Dock <span>RED NATIVE</span></div>
          <label class="cprlm-label">Store from character</label><div class="cprlm-dock-drop" tabindex="0" role="group" aria-label="Drop equipment to queue for storage">Drop multiple weapons, armor, or clothing items here to queue them</div>
          <div class="cprlm-dock-queued" hidden aria-live="polite"><div class="cprlm-dock-queued-heading"><strong class="cprlm-dock-queued-count">0 queued</strong><button type="button" class="cprlm-dock-clear" data-clear-dock-queue>Clear queue</button></div><div class="cprlm-dock-queued-items"></div></div>
          <label class="cprlm-label">Or select a single item</label><select name="dockStore"><option value="">Select equipment…</option>${sources.map(i=>`<option value="${esc(i.id)}">${esc(fmt(i))}</option>`).join('')}</select><button type="button" class="cprlm-primary cprlm-dock-button" data-action="store" ${stash&&!tx?'':'disabled'}><i class="fas fa-box"></i> <span class="cprlm-store-action-label">Store in Stash</span></button>
          <label class="cprlm-label">Retrieve from Stash</label><select name="dockRetrieve"><option value="">Select equipment…</option>${stored.map(i=>`<option value="${esc(i.id)}">${esc(fmt(i))}</option>`).join('')}</select><button type="button" class="cprlm-primary cprlm-dock-button" data-action="retrieve" ${stash&&!tx?'':'disabled'}><i class="fas fa-box-open"></i> Retrieve to Carried</button>
            <details class="cprlm-batch"><summary>Batch Store / Retrieve <i class="fas fa-layer-group"></i></summary>
              <p class="cprlm-mini">Select several items, then transfer one at a time with verification. Stops on the first error.</p>
              <div class="cprlm-batch-group"><strong>Store from character</strong><div class="cprlm-batch-list">${safeBatchChecks(sources,'batchStore')}</div><button type="button" class="cprlm-primary" data-action="batch-store" ${stash&&!tx?'':'disabled'}>Store selected</button></div>
              <div class="cprlm-batch-group"><strong>Retrieve from Stash</strong><div class="cprlm-batch-list">${safeBatchChecks(stored,'batchRetrieve')}</div><button type="button" class="cprlm-primary" data-action="batch-retrieve" ${stash&&!tx?'':'disabled'}>Retrieve selected</button></div>
            </details>
          </div><div class="cprlm-actions"><button type="button" class="cprlm-warn" data-action="recovery"><i class="fas fa-first-aid"></i> Inspect Recovery</button></div>
        </section>
      </aside><main class="cprlm-main">
        <section class="cprlm-card cprlm-apply-panel"><div class="cprlm-section-heading"><h3><i class="fas fa-bolt"></i> Deploy Loadout</h3><span class="cprlm-mini">PREVIEW FIRST</span></div>
        <div class="cprlm-2col cprlm-tight-fields"><div><label class="cprlm-label">Equipment</label><select name="applyScope"><option value="saved">Preset category</option><option value="combat">Weapons &amp; armor</option><option value="fashion">Fashion only</option><option value="full">All equipment</option></select></div><div><label class="cprlm-label">Action</label><select name="method"><option value="stash" ${stash?'selected':''}>Retrieve &amp; deposit (RED Stash)</option><option value="carry" ${stash?'':'selected'}>Equip only</option></select></div></div>
        <div class="cprlm-apply-controls"><button type="button" class="cprlm-primary cprlm-deploy" data-action="apply" ${tx?'disabled':''}><i class="fas fa-play"></i> Preview &amp; Apply</button></div>${tx?`<div class="cprlm-callout">Transfer interrupted: ${esc(tx.rootName)} / ${esc(tx.phase)}. Inspect Recovery.</div>`:''}</section>
        <div class="cprlm-main-grid"><section class="cprlm-card cprlm-editor-panel"><h3><i class="fas fa-sliders-h"></i> Preset Editor</h3><div class="cprlm-tight-fields"><label class="cprlm-label">Save category</label><select name="scope"><option value="full">All equipment</option><option value="combat">Weapons &amp; armor</option><option value="fashion">Fashion only</option></select></div><div class="cprlm-tight-fields"><label class="cprlm-label">Name / rename</label><input name="name" maxlength="80" placeholder="e.g. Street Combat"/></div><label class="cprlm-mini cprlm-check"><input type="checkbox" name="includeCarried" checked/> Include Carried weapons &amp; armor</label><label class="cprlm-mini cprlm-check"><input type="checkbox" name="excludeWeapons"/> Save without weapons (even equipped)</label><p class="cprlm-mini">Saved loadouts do not duplicate gear. Store omitted weapons when applying a weapon-free preset.</p><div class="cprlm-actions cprlm-compact-actions"><button type="button" class="cprlm-primary" data-action="save">New</button><button type="button" data-action="overwrite">Overwrite</button><button type="button" data-action="rename">Rename</button><button type="button" class="cprlm-warn" data-action="delete">Delete</button></div></section>
        <section class="cprlm-card cprlm-art-panel"><h3><i class="fas fa-portrait"></i> Preset Artwork</h3><div class="cprlm-tight-fields"><label class="cprlm-label">Token</label><div class="cprlm-art-field"><input name="artToken" placeholder="Token image path"/><button type="button" data-action="browse-token" title="Browse token art"><i class="fas fa-folder-open"></i></button></div></div><div class="cprlm-tight-fields"><label class="cprlm-label">Portrait</label><div class="cprlm-art-field"><input name="artPortrait" placeholder="Portrait image path"/><button type="button" data-action="browse-portrait" title="Browse portrait art"><i class="fas fa-folder-open"></i></button></div></div><div class="cprlm-actions cprlm-compact-actions"><button type="button" data-action="art-capture">Capture</button><button type="button" class="cprlm-primary" data-action="art-save">Save</button><button type="button" data-action="art-clear">Clear</button></div></section></div>
        <div class="cprlm-bottom-strip"><i class="fas fa-shield-alt"></i> Native RED Actor-to-Actor moves. v0.2 beta: test with disposable gear. Transfers disabled during combat.</div>
      </main></div></form>`;
    const dialog=new Dialog({title:'RAVEN//OS — Loadout Manager v0.2.3 Beta',content,buttons:{close:{label:'Close'}},render:html=>{
      const form=html.find('form')[0];html.find('form').on('submit',e=>e.preventDefault());
      // The queue is local to this window and never stored as an Actor flag.
      // Consecutive item drops append rather than replacing the previous choice.
      const queuedStoreIds=new Set();
      function refreshStoreQueue(){
        // Re-resolve each ID so stale/deleted items are never presented as live.
        const entries=[...queuedStoreIds].map(id=>({id,item:actor.items.get(id)}));
        const box=html.find('.cprlm-dock-queued');
        box.prop('hidden',!entries.length);
        html.find('.cprlm-dock-queued-count').text(`${entries.length} queued for storage`);
        html.find('.cprlm-dock-queued-items').html(entries.map(({id,item})=>
          `<div class="cprlm-dock-queued-item"><span>${esc(item?.name??'Item no longer present')} <small>${esc(item?.type??'missing')}</small></span><button type="button" data-remove-dock-id="${esc(id)}" title="Remove from queue" aria-label="Remove ${esc(item?.name??'item')} from queue"><i class="fas fa-times"></i></button></div>`
        ).join(''));
        html.find('.cprlm-store-action-label').text(entries.length?`Store ${entries.length} queued item${entries.length===1?'':'s'}`:'Store in Stash');
      }
      const val=name=>String(form.elements[name]?.value??'').trim();
      const chosenIndex=()=>{const i=Number(val('preset'));return Number.isInteger(i)&&i>=0&&i<getPresets(actor).length?i:-1;};
      function fillArt(){const p=getPresets(actor)[chosenIndex()];form.elements.artToken.value=p?.art?.token??'';form.elements.artPortrait.value=p?.art?.portrait??'';}
      html.find('[data-toggle="presets"]').on('click',e=>{expanded=!expanded;e.currentTarget.setAttribute('aria-expanded',String(expanded));html.find('.cprlm-preset-content').prop('hidden',!expanded);html.find('.cprlm-preset-current').prop('hidden',expanded);});
      html.find('[name="preset"]').on('change',()=>{const ix=chosenIndex();remember(getPresets(actor)[ix]?.name??null);html.find('[data-preset-index]').each((_,el)=>el.classList.toggle('is-active',Number(el.dataset.presetIndex)===ix));html.find('.cprlm-preset-current strong').text(getPresets(actor)[ix]?.name??'None');fillArt();});
      html.find('[data-preset-index]').on('click',e=>{form.elements.preset.value=e.currentTarget.dataset.presetIndex;html.find('[name="preset"]').trigger('change');});
      fillArt();
      html.find('[name="dockStore"]').on('change',()=>{
        // Choosing the dropdown intentionally switches back to single-item mode.
        queuedStoreIds.clear();refreshStoreQueue();
      });
      html.find('[data-clear-dock-queue]').on('click',()=>{
        queuedStoreIds.clear();form.elements.dockStore.value='';refreshStoreQueue();
      });
      html.on('click','[data-remove-dock-id]',e=>{
        queuedStoreIds.delete(e.currentTarget.dataset.removeDockId);
        form.elements.dockStore.value='';refreshStoreQueue();
      });
      html.find('.cprlm-dock-drop').on('dragover',e=>{e.preventDefault();if(e.originalEvent.dataTransfer)e.originalEvent.dataTransfer.dropEffect='copy';});
      html.find('.cprlm-dock-drop').on('drop',async e=>{
        e.preventDefault();e.stopPropagation();
        try{
          if(busy)throw new Error('Finish the current transfer first.');
          const data=TextEditor.getDragEventData(e.originalEvent);
          const item=data?.uuid?await fromUuid(data.uuid):null;
          if(!item||item.parent?.id!==actor.id||!roots(actor).some(i=>i.id===item.id))throw new Error('Drop a standalone weapon, armor, or clothing item from this character.');
          if(queuedStoreIds.has(item.id)){ui.notifications.info(`${item.name} is already in the storage queue.`);return;}
          queuedStoreIds.add(item.id);
          form.elements.dockStore.value=''; // queued mode overrides the single-item selector
          refreshStoreQueue();
          ui.notifications.info(`${item.name} queued (${queuedStoreIds.size}). Click Store to confirm the batch.`);
        }catch(err){ui.notifications.warn(err.message);}
      });
      html.find('[data-action]').on('click',async e=>{
        const action=e.currentTarget.dataset.action;if(busy)return;
        if(action==='browse-token'||action==='browse-portrait'){
          const el=form.elements[action==='browse-token'?'artToken':'artPortrait'];await selectArtwork(el).catch(err=>ui.notifications.warn(err.message));return;
        }
        if(!['open-stash','recovery'].includes(action)&&inCombat(actor))return ui.notifications.warn('Cannot change a loadout while the character is in combat.');
        busy=true;
        try{
          const presets=getPresets(actor),ix=chosenIndex(),p=presets[ix];
          if(action==='open-stash'){const s=stashFor(actor);if(!s)throw new Error('Link an accessible RED Container first.');s.sheet.render(true);return;}
          if(action==='recovery'){
            const result=await recoverNative(actor,stashFor(actor));
            if(result.status==='clean')return ui.notifications.info(result.message);
            const info=inspectNative(actor);
            const permitted=['clear','rollback','complete'].includes(result.status);
            const msg=`<p>${esc(result.message)}</p><pre style="max-height:180px;overflow:auto;white-space:pre-wrap;font-size:11px">${esc(JSON.stringify(info,null,2))}</pre>`;
            if(!permitted){await Dialog.prompt({title:'Transfer recovery — manual review required',content:msg+`<p>No automatic deletion or lock clearing is permitted. For disposable LAB gear, start with fresh LAB Actors after reviewing this information.</p>`,callback:()=>{}});return;}
            const proceed=await Dialog.confirm({title:`Native Transfer Recovery — ${result.status}`,content:msg+`<p>Perform the verified ${esc(result.status)} action?</p>`,defaultYes:false});
            if(proceed){const done=await recoverNative(actor,stashFor(actor),{perform:true});ui.notifications.info(done.message);dialog.close();render();}
            return;
          }
          if(action==='link'){
            const id=val('stash'),s=game.actors.get(id);
            if(id&&!isStash(s))throw new Error('Select a native RED Container Actor you own.');
            if(id)await actor.setFlag(NS,LOCKER,id);else await actor.unsetFlag(NS,LOCKER);
            ui.notifications.info(id?`Native RED Stash linked: ${s.name}`:'Stash unlinked.');dialog.close();render();return;
          }
          if(action==='batch-store'||action==='batch-retrieve'){
            mustNoTxn(actor);
            const s=stashFor(actor);if(!s)throw new Error('Link a native RED Stash first.');
            const from=action==='batch-store'?'character':'stash',owner=from==='character'?actor:s;
            const name=from==='character'?'batchStore':'batchRetrieve';
            const ids=[...html.find(`input[name="${name}"]:checked`)].map(el=>el.value);
            if(!ids.length)throw new Error('Select at least one item in the batch list.');
            const items=ids.map(id=>owner.items.get(id));
            if(items.some(i=>!i))throw new Error('An item changed since the dialog opened. Reopen the Loadout Manager.');
            const ok=await Dialog.confirm({title:`${from==='character'?'Store':'Retrieve'} ${ids.length} item(s)?`,content:`<p>RED-native transfers run sequentially, verifying each item.</p><p>${items.map(i=>esc(i.name)).join(', ')}</p><p><strong>If one transfer fails, remaining items will not move. Recovery must be inspected.</strong></p>`,defaultYes:false});
            if(!ok)return;
            let moved=0;
            for(const id of ids){
              if(inCombat(actor))throw new Error('Combat started during batch transfer.');
              const target=owner.items.get(id);
              if(!target)throw new Error(`Batch stopped after ${moved} item(s): a selected item disappeared.`);
              const dest=await transferRoot(actor,s,{from,itemId:id});
              if(from==='stash'&&state(dest)!=='carried')await actor.updateEmbeddedDocuments('Item',[{_id:dest.id,'system.equipped':'carried'}]);
              moved++;
            }
            ui.notifications.info(`${moved} items transferred successfully. Inspect the inventories.`);
            dialog.close();render();return;
          }
          if(action==='store'||action==='retrieve'){
            mustNoTxn(actor);const s=stashFor(actor);if(!s)throw new Error('Link a native RED Stash first.');
            const from=action==='store'?'character':'stash';const owner=from==='character'?actor:s;
            const ids=(action==='store'&&queuedStoreIds.size)
              ? [...queuedStoreIds]
              : [val(action==='store'?'dockStore':'dockRetrieve')].filter(Boolean);
            if(!ids.length)throw new Error('Select an item from the dropdown, or drop one or more items into the storage queue.');
            // Preflight all chosen item IDs before writing the first item.
            const items=ids.map(id=>owner.items.get(id));
            if(items.some(i=>!i||!roots(owner).some(root=>root.id===i.id)))
              throw new Error('One selected item is missing or no longer transferable. Clear the queue and reopen the manager.');
            const label=ids.length===1?items[0].name:`${ids.length} items`;
            const list=items.map(i=>esc(i.name)).join(', ');
            const ok=await Dialog.confirm({title:`${action==='store'?'Store':'Retrieve'} ${label}?`,content:`<p>Transfer <b>${list}</b> from <b>${esc(owner.name)}</b> to <b>${esc(from==='character'?s.name:actor.name)}</b> using native RED item construction?</p><p>No Item Piles or sealed package is involved. Each transfer is verified before the next begins; if one fails, remaining items stay where they are.</p>`,defaultYes:false});
            if(!ok)return;
            let moved=0;
            for(const id of ids){
              if(inCombat(actor))throw new Error(`Transfer interrupted after ${moved} item(s): combat began.`);
              if(!owner.items.get(id))throw new Error(`Transfer interrupted after ${moved} item(s): selected item is no longer present.`);
              const dest=await transferRoot(actor,s,{from,itemId:id});
              if(action==='retrieve'&&state(dest)!=='carried')await actor.updateEmbeddedDocuments('Item',[{_id:dest.id,'system.equipped':'carried'}]);
              moved++;
            }
            ui.notifications.info(`${moved} item(s) ${action==='store'?'stored':'retrieved'} via RED-native transfer.`);
            dialog.close();render();return;
          }
          if(['art-save','art-capture','art-clear'].includes(action)){
            if(!p)throw new Error('Select a preset first.');
            if(action==='art-capture'){
              const token=canvas?.tokens?.controlled?.find(t=>t.actor?.id===actor.id);
              form.elements.artToken.value=token?.document?.texture?.src??actor.prototypeToken?.texture?.src??'';
              form.elements.artPortrait.value=actor.img??'';ui.notifications.info('Artwork captured. Click Save.');return;
            }
            p.art=action==='art-clear'?{token:null,portrait:null}:{token:val('artToken')||null,portrait:val('artPortrait')||null};
            await actor.setFlag(NS,PRESETS,presets);remember(p.name);dialog.close();render();return;
          }
          if(action==='save'||action==='overwrite'){
            if(action==='overwrite'&&!p)throw new Error('Select a preset to overwrite.');
            const name=action==='overwrite'?p.name:val('name');if(!name)throw new Error('Enter a preset name.');
            if(action==='save'&&presets.some(x=>x.name.toLowerCase()===name.toLowerCase()))throw new Error('Preset name already exists.');
            const scope=val('scope');
            // Overwriting from an incomplete inventory would silently discard
            // preset references to equipment currently in the Stash.
            if(action==='overwrite'&&stashFor(actor)){
              const s=stashFor(actor);
              const stored=(p.items??[]).filter(ref=>{
                try{return findRef(actor,s,ref).where.id===s.id;}catch(_){return false;}
              });
              if(stored.length)throw new Error(`Retrieve preset equipment from the RED Stash before overwriting: ${stored.map(x=>x.name).join(', ')}.`);
            }
            const snapshot=allowedItems(actor,scope).filter(i=>
              (!form.elements.excludeWeapons.checked||i.type!=='weapon')&&
              (form.elements.includeCarried.checked||state(i)!=='carried'));
            await ensureUIDs(actor,snapshot);
            const next={name,scope,items:snapshot.map(i=>snapshotItem(actor.items.get(i.id))),art:p?.art??{token:null,portrait:null},version:4};
            if(action==='overwrite')presets[ix]=next;else presets.push(next);
            await actor.setFlag(NS,PRESETS,presets);remember(name);dialog.close();render();ui.notifications.info(`Saved ${name}: ${next.items.length} items.`);return;
          }
          if(action==='rename'){
            if(!p)throw new Error('Select a preset.');const name=val('name');if(!name)throw new Error('Enter a name.');
            if(presets.some((x,j)=>j!==ix&&x.name.toLowerCase()===name.toLowerCase()))throw new Error('Name already used.');
            p.name=name;await actor.setFlag(NS,PRESETS,presets);remember(name);dialog.close();render();return;
          }
          if(action==='delete'){
            if(!p)throw new Error('Select a preset.');
            if(!await Dialog.confirm({title:'Delete preset?',content:`Delete ${esc(p.name)}? No equipment will be deleted.`,defaultYes:false}))return;
            presets.splice(ix,1);await actor.setFlag(NS,PRESETS,presets);remember(presets[Math.min(ix,presets.length-1)]?.name??null);dialog.close();render();return;
          }
          if(action!=='apply')return;
          mustNoTxn(actor);if(!p)throw new Error('Select a saved loadout.');
          const applyScope=val('applyScope')==='saved'?p.scope:val('applyScope');
          const cats=['weapon','armor','fashion'].filter(c=>allowed(applyScope,c)&&allowed(p.scope,c));
          if(!cats.length)throw new Error('Selected equipment categories do not overlap this preset.');
          const desired=(p.items??[]).filter(i=>cats.includes(i.category));
          const mode=val('method'),s=stashFor(actor);
          if(mode==='stash'&&!s)throw new Error('Link a native RED Stash before using Retrieve & Deposit.');
          const wanted=[];
          for(const ref of desired){
            if(mode==='stash')wanted.push({ref,...findRef(actor,s,ref)});
            else{
              const matches=actor.items.filter(i=>(ref.uid&&uidOf(i)===ref.uid)||(i.id===ref.id));
              if(matches.length!==1)throw new Error(`Equip Only requires ${ref.name} already on the character.`);
              wanted.push({ref,where:actor,item:matches[0]});
            }
          }
          const keep=new Set(wanted.filter(w=>w.where.id===actor.id).map(w=>w.item.id));
          const extras=allowedItems(actor,applyScope).filter(i=>cats.includes(category(i))&&!keep.has(i.id)&&!wanted.some(w=>w.item.id===i.id&&w.where.id===actor.id));
          const retrieves=wanted.filter(w=>w.where.id!==actor.id);
          // Strip out stored equipment with old cprInstallTree flags? Not native supported.
          const summary=`<p><b>${esc(p.name)}</b> · ${esc(mode==='stash'?'Native Stash transfers':'Equip Only')}</p>`+
            `<p>Retrieve (${retrieves.length}): ${retrieves.map(w=>esc(w.item.name)).join(', ')||'none'}</p>`+
            `<p>${mode==='stash'?'Store':'Set Carried'} (${extras.length}): ${extras.map(i=>esc(i.name)).join(', ')||'none'}</p>`+
            `<p>Set equipment states for ${desired.length} preset item(s). Apply token/portrait art if assigned.</p>`+
            `<p><b>Every native transfer is checked independently. If one fails, the operation stops and recovery is required.</b></p>`;
          if(!await Dialog.confirm({title:`Apply ${p.name}?`,content:summary,defaultYes:false}))return;
          let moved=0;
          if(mode==='stash'){
            // Retrieve first, then store extras: avoids destroying outgoing gear if incoming fails.
            for(const w of retrieves){if(inCombat(actor))throw new Error('Combat began during application.');await transferRoot(actor,s,{from:'stash',itemId:w.item.id});moved++;}
            // Recalculate extras after transfers (new items in character not included unless preset calls for them).
            for(const extra of extras){if(inCombat(actor))throw new Error('Combat began during application.');if(actor.items.get(extra.id)){await transferRoot(actor,s,{from:'character',itemId:extra.id});moved++;}}
          }
          // Apply desired equipped/carried state. For unlisted items in Equip Only -> Carried.
          const patches=[];
          const wantedIds=new Set();
          for(const ref of desired){
            const item=mode==='stash'?findRef(actor,s,ref):{item:actor.items.filter(i=>(ref.uid&&uidOf(i)===ref.uid)||i.id===ref.id)[0],where:actor};
            if(item.where?.id!==actor.id||!item.item)throw new Error(`${ref.name} not on character after transfer. Stop.`);
            wantedIds.add(item.item.id);
            if(state(item.item)!==ref.equippedState)patches.push({_id:item.item.id,'system.equipped':ref.equippedState||'carried'});
          }
          if(mode==='carry')for(const extra of extras){if(extra.system?.equipped==='equipped'&&!wantedIds.has(extra.id))patches.push({_id:extra.id,'system.equipped':'carried'});}
          if(patches.length)await actor.updateEmbeddedDocuments('Item',patches);
          if(p.art)await applyPresetArt(actor,p.art);
          ui.notifications.info(`Applied ${p.name} (${moved} native RED transfer(s)).`);dialog.close();render();
        }catch(err){console.error('[CPR Loadout v0.2.2] Stopped; inspect both Actor inventories.',err);ui.notifications.error(`Loadout stopped: ${err.message}`);}
        finally{busy=false;}
      });
    },default:'close',close:()=>{}});
    dialog.render(true,{width:1000,height:'auto'});
  }
  render();
}
