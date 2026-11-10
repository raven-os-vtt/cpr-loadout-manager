import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
const deep=structuredClone;
globalThis.foundry={utils:{deepClone:deep,randomID:(()=>{let n=0;return ()=>`id${++n}`;})()}};
globalThis.game={system:{id:'cyberpunk-red-core',version:'0.92.4'},actors:new Map()};
let lastId=0;
function model(raw,owner){const d=deep(raw),id=d._id??`m${++lastId}`;return {
  ...d,id,_id:id,flags:d.flags??{},parent:owner,
  getFlag(scope,key){return this.flags?.[scope]?.[key]??null},
  toObject(){return deep({_id:this.id,name:this.name,type:this.type,system:this.system,flags:this.flags,effects:this.effects??[]})},
  createInstalledObjectData(){return this.system.installedItems.list.map(id=>{const c=owner.items.get(id);const d=c.toObject();if(c.system.installedItems?.list?.length)d.flags.cprInstallTree=c.createInstalledObjectData();if(c.type==='ammo')d.system.amount=0;return d;});}
};}
function actor(id,type){const a={id,name:id,type,isOwner:true,items:[],flags:{world:{}},
  getFlag(scope,k){return this.flags[scope]?.[k]??null},async setFlag(scope,k,v){(this.flags[scope]??={})[k]=deep(v)},async unsetFlag(scope,k){delete this.flags[scope][k]},
  async updateEmbeddedDocuments(type,patches){for(const p of patches){const i=this.items.get(p._id);if(!i)throw Error('missing');for(const [k,v] of Object.entries(p)){if(k==='_id')continue;const seg=k.split('.');let dest=i;for(const s of seg.slice(0,-1))dest=dest[s]??={};dest[seg.at(-1)]=v;}}},
  async createEmbeddedDocuments(type,payload){if(a.throwCreate)throw Error('create blocked');const created=[];
    for(const data of payload){const root=model({...data,_id:undefined},a);a.items.push(root);created.push(root);
      const install=data.flags?.cprInstallTree??[];const out=[];
      for(const d of install){const child=model({...d,_id:undefined},a);a.items.push(child);out.push(child.id);}
      if(install.length){root.system.installedItems.list=out;delete root.flags.cprInstallTree;}
    }
    return created;
  },
  async deleteEmbeddedDocuments(type,ids){if(a.throwDelete)throw Error('delete blocked');for(let k=a.items.length-1;k>=0;k--)if(ids.includes(a.items[k].id))a.items.splice(k,1);}
 };a.items.get=id=>a.items.find(i=>i.id===id);a.items.filter=(fn)=>Array.prototype.filter.call(a.items,fn);return a;}
const path=join(process.cwd(),'scripts','native-transfer.js');
const s=readFileSync(path,'utf8');
await import(`data:text/javascript,${encodeURIComponent(s)}`).then(({transferRoot,recoverNative,journal})=>globalThis.T={transferRoot,recoverNative,journal});
function add(actor,data){const item=model(data,actor);actor.items.push(item);return item;}
function mkSimple(name='Crowbar'){const src=actor('src'+(++lastId),'character'),dst=actor('dst'+(++lastId),'container');game.actors.set(src.id,src);game.actors.set(dst.id,dst);const item=add(src,{name,type:'weapon',flags:{world:{}},effects:[],system:{equipped:'equipped',installedItems:{list:[]},hasInstalled:false,magazine:null}});return {src,dst,item};}
{
  const {src,dst,item}=mkSimple();const out=await T.transferRoot(src,dst,{from:'character',itemId:item.id});
  assert.equal(src.items.length,0);assert.equal(dst.items.length,1);assert.equal(out.name,'Crowbar');assert.equal(T.journal(src),null);
  await T.transferRoot(src,dst,{from:'stash',itemId:out.id});assert.equal(src.items.length,1);assert.equal(dst.items.length,0);
}
{
  const {src,dst,item}=mkSimple('Heavy SMG');item.system.magazine={ammoLoaded:17,type:'9mm'};item.system.hasInstalled=true;
  const c1=add(src,{name:'Silencer',type:'itemUpgrade',flags:{world:{}},effects:[],system:{installedItems:{list:[]},hasInstalled:false}});
  const c2=add(src,{name:'Smartgun Link',type:'itemUpgrade',flags:{world:{}},effects:[],system:{installedItems:{list:[]},hasInstalled:false}});
  const ammo=add(src,{name:'Basic Ammo',type:'ammo',flags:{world:{}},effects:[],system:{amount:0,installedItems:{list:[]},hasInstalled:false}});
  item.system.installedItems.list=[c1.id,c2.id,ammo.id];
  const out=await T.transferRoot(src,dst,{from:'character',itemId:item.id});
  assert.equal(src.items.length,0);assert.equal(dst.items.length,4);assert.equal(out.system.magazine.ammoLoaded,17);assert.equal(out.system.installedItems.list.length,3);
  await T.transferRoot(src,dst,{from:'stash',itemId:out.id});assert.equal(src.items.length,4);assert.equal(dst.items.length,0);
}
{
  const {src,dst,item}=mkSimple('Broken');dst.throwCreate=true;
  await assert.rejects(T.transferRoot(src,dst,{from:'character',itemId:item.id}),/Transfer halted/);
  assert(src.items.get(item.id));assert(T.journal(src));
  const r=await T.recoverNative(src,dst);assert.equal(r.status,'clear');
  await T.recoverNative(src,dst,{perform:true});assert.equal(T.journal(src),null);
}
{
  const {src,dst,item}=mkSimple('Delete failure');src.throwDelete=true;
  await assert.rejects(T.transferRoot(src,dst,{from:'character',itemId:item.id}),/Transfer halted/);
  assert.equal(src.items.length,1);assert.equal(dst.items.length,1);assert(T.journal(src));
  const r=await T.recoverNative(src,dst);assert.equal(r.status,'rollback');
  await T.recoverNative(src,dst,{perform:true});assert.equal(src.items.length,1);assert.equal(dst.items.length,0);assert.equal(T.journal(src),null);
}
console.log('PASS: native mock round-trip plain weapon, upgraded/loaded SMG, failed creation, failed deletion rollback.');
{
  // Simulate the real bug: RED creates an installed child that ends up referenced
  // by a different destination root. Verification must stop without deletion,
  // preserving an inspectable journal and preventing retry.
  const {src,dst,item}=mkSimple('Heavy Pistol');
  const installed=add(src,{name:'Heavy Pistol (Junk)',type:'weapon',flags:{world:{}},effects:[],system:{installedItems:{list:[]},hasInstalled:false}});
  item.system.installedItems.list=[installed.id];
  const realCreate=dst.createEmbeddedDocuments.bind(dst);
  dst.createEmbeddedDocuments=async(...args)=>{
    const created=await realCreate(...args);
    const child=dst.items.find(i=>i.name==='Heavy Pistol (Junk)');
    add(dst,{name:'Other Root',type:'weapon',flags:{world:{}},effects:[],system:{installedItems:{list:[child.id]},hasInstalled:true}});
    return created;
  };
  await assert.rejects(T.transferRoot(src,dst,{from:'character',itemId:item.id}),/referenced by .*outside/);
  assert(src.items.get(item.id),'original root must still exist after verification failure');
  assert(src.items.get(installed.id),'original installed item must still exist');
  assert.equal(T.journal(src).phase,'created');
  assert.equal(T.journal(src).destBeforeIds.length,0);
  assert.equal((await T.recoverNative(src,dst)).status,'manual');
  await assert.rejects(T.transferRoot(src,dst,{from:'character',itemId:item.id}),/Unfinished native transfer/);
}
console.log('PASS: invalid destination cross-reference is blocked, source preserved, recovery remains manual.');
