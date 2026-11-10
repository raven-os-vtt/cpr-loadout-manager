/** CPR Loadout & Equipment Manager v0.2.3 — RAVEN visual edition; native RED Stash unchanged. */
import {openLoadoutManager} from './manager.js';
import {journal} from './native-transfer.js';
const MOD='cpr-loadout-manager';
const supported=()=>game.release?.generation===12&&game.system?.id==='cyberpunk-red-core'&&String(game.system.version).replace(/^v/i,'')==='0.92.4';
Hooks.once('init',()=>{
  game.settings.register(MOD,'showActorButton',{name:'Show Loadout Button on RED Character Sheets',scope:'world',config:true,type:Boolean,default:true});
  game.settings.register(MOD,'selectedPresetByActor',{name:'Last Selected Loadout',scope:'client',config:false,type:Object,default:{}});
});
Hooks.once('ready',()=>{
  if(!supported()){console.warn('[CPR Loadout v0.2] Disabled: requires Foundry 12 and RED 0.92.4.');return;}
  game.modules.get(MOD).api=Object.freeze({version:'0.2.3-beta',open:openLoadoutManager,inspect:(id)=>{const actor=game.actors.get(id);return {actor:actor?.name,stash:actor?.getFlag('world','cprLoadoutStashId'),presets:actor?.getFlag('world','cprLoadoutsV1')?.length??0,transaction:actor?journal(actor):null};}});
  console.info('[CPR Loadout] v0.2.3 RAVEN visual build / native RED Stash ready; Item Piles not required.');
});
Hooks.on('getActorSheetHeaderButtons',(app,buttons)=>{
  if(!supported()||!game.settings.get(MOD,'showActorButton'))return;
  const actor=app?.actor??app?.object;
  if(actor?.type!=='character'||!actor.isOwner)return;
  buttons.unshift({label:'Loadout',class:'cpr-loadout-open',icon:'fas fa-vest',onclick:()=>openLoadoutManager(actor)});
});
