/** CPR Loadout & Equipment Manager v0.2.3 — RAVEN visual edition; native RED Stash unchanged. */
import {openLoadoutManager} from './manager.js';
import {journal} from './native-transfer.js';
const MOD='cpr-loadout-manager';
// V13 patch: verified RED versions only (0.93.2 checked: same equipped states, container actors and
// deleteEmbeddedDocuments {unloadAmmo, deleteInstalled} options). Any other RED version locks the module again.
const VERIFIED_RED=['0.92.4','0.93.2'];
const supported=()=>[12,13].includes(game.release?.generation)&&game.system?.id==='cyberpunk-red-core'&&VERIFIED_RED.includes(String(game.system.version).replace(/^v/i,''));
Hooks.once('init',()=>{
  game.settings.register(MOD,'showActorButton',{name:'Show Loadout Button on RED Character Sheets',scope:'world',config:true,type:Boolean,default:true});
  game.settings.register(MOD,'selectedPresetByActor',{name:'Last Selected Loadout',scope:'client',config:false,type:Object,default:{}});
});
Hooks.once('ready',()=>{
  if(!supported()){console.warn('[CPR Loadout v0.2] Disabled: requires Foundry 12/13 and RED '+VERIFIED_RED.join(' or ')+'.');return;}
  game.modules.get(MOD).api=Object.freeze({version:'0.2.3-beta',open:openLoadoutManager,inspect:(id)=>{const actor=game.actors.get(id);return {actor:actor?.name,stash:actor?.getFlag('world','cprLoadoutStashId'),presets:actor?.getFlag('world','cprLoadoutsV1')?.length??0,transaction:actor?journal(actor):null};}});
  console.info('[CPR Loadout] v0.2.3 RAVEN visual build / native RED Stash ready; Item Piles not required.');
});
Hooks.on('getActorSheetHeaderButtons',(app,buttons)=>{
  if(!supported()||!game.settings.get(MOD,'showActorButton'))return;
  const actor=app?.actor??app?.object;
  if(actor?.type!=='character'||!actor.isOwner)return;
  buttons.unshift({label:'Loadout',class:'cpr-loadout-open',icon:'fas fa-vest',onclick:()=>openLoadoutManager(actor)});
});

// V13 patch: RED 0.93 actor sheets are ApplicationV2 (header controls, not header buttons).
Hooks.on('getHeaderControlsActorSheetV2',(app,controls)=>{
  if(!supported()||!game.settings.get(MOD,'showActorButton'))return;
  const actor=app?.document??app?.actor;
  if(actor?.type!=='character'||!actor.isOwner)return;
  if(app.options?.actions&&!app.options.actions.cprLoadoutOpen)app.options.actions.cprLoadoutOpen=function(){openLoadoutManager(this.document??this.actor);};
  if(controls.some(c=>c.action==='cprLoadoutOpen'))return;
  controls.unshift({action:'cprLoadoutOpen',icon:'fas fa-vest',label:'Loadout',visible:true});
});
