// Marketing vault (config-sync.js): where marketing is loaded from and saved to, by role, before and after the
// admin_config migration. The block is run on its own against a stand-in for Supabase.
const fs=require('fs'),path=require('path'),assert=require('assert'),{test}=require('node:test');
const src=fs.readFileSync(path.join(__dirname,'..','src','indicators','config-sync.js'),'utf8');
const block=src.slice(src.indexOf('// ── Marketing vault'));
function mk(role, db){ const toasts=[]; const state={profile:{id:'u1',role},_compExtras:{}}; const window={};
  const supabase={from:(t)=>{ assert.equal(t,'admin_config'); const q={_f:{},select(){return q;},eq(k,v){q._f[k]=v;return q;},
      maybeSingle(){ if(db.missing) return Promise.resolve({data:null,error:{message:'relation does not exist'}}); return Promise.resolve({data:db.row?{marketing:db.row.marketing,rev:db.row.rev}:null,error:null}); },
      insert(r){ q._op=()=>{ if(db.row) return {data:null,error:{message:'duplicate key',code:'23505'}}; db.row={marketing:r.marketing,rev:r.rev}; return {data:[{rev:r.rev}],error:null}; }; return q; },
      update(r){ q._op=()=>{ if(!db.row||db.row.rev!==q._f.rev) return {data:[],error:null}; db.row={marketing:r.marketing,rev:r.rev}; return {data:[{rev:r.rev}],error:null}; }; return q; },
      then(res){ res(q._op()); } }; return q; }};
  const fn=new Function('state','supabase','window','toast','mountApp','scheduleBackgroundRemount','DEMO', block+'\nreturn {_vault,_vaultRole,_vaultExtras,_vaultAdopt,loadMarketingVault,saveMarketingVault};');
  return Object.assign(fn(state,supabase,window,(m)=>toasts.push(m),()=>{},()=>{},false),{state,toasts}); }
test('marketing vault: load, save, conflict and roles', async()=>{
  // A. table missing: legacy
  let db={missing:true}, v=mk('admin',db); v._vaultAdopt({marketing:{spend:{a:1}},adminRules:{}}); await new Promise(r=>setTimeout(r,5));
  assert.equal(v._vault.ok,false); assert.deepEqual(v._vaultExtras().marketing,{spend:{a:1}}); assert.equal(await v.saveMarketingVault(),false);
  // B. after migration: shared row has none, vault has data
  db={row:{marketing:{spend:{a:2}},rev:1}}; v=mk('admin_rep',db); v._vaultAdopt({adminRules:{x:1}}); await new Promise(r=>setTimeout(r,5));
  assert.equal(v._vault.ok,true); assert.deepEqual(v.state._compExtras.marketing,{spend:{a:2}}); assert.ok(!('marketing' in v._vaultExtras())); assert.deepEqual(v._vaultExtras().adminRules,{x:1});
  v.state._compExtras.marketing.spend.a=3; assert.equal(await v.saveMarketingVault(),true); assert.equal(db.row.rev,2); assert.equal(db.row.marketing.spend.a,3);
  // a later shared-config copy arrives (even one carrying stale marketing): memory keeps the vault's
  v._vaultAdopt({adminRules:{x:2},marketing:{spend:{a:99}}}); assert.equal(v.state._compExtras.marketing.spend.a,3); assert.equal(v.state._compExtras.adminRules.x,2);
  // conflict: another admin saved first
  db.row={marketing:{spend:{a:50}},rev:7}; v.state._compExtras.marketing.spend.a=4; assert.equal(await v.saveMarketingVault(),false); assert.equal(v.state._compExtras.marketing.spend.a,50); assert.equal(db.row.rev,7); assert.equal(v.toasts.length,1);
  // resync with unsaved local change keeps it
  v.state._compExtras.marketing.spend.a=51; db.row={marketing:{spend:{a:60}},rev:8}; await v.loadMarketingVault(); assert.equal(v.state._compExtras.marketing.spend.a,51);
  // C. empty vault row + marketing still in the shared row: nothing is stripped until the vault has it
  db={row:{marketing:{},rev:0}}; v=mk('admin',db); v._vaultAdopt({marketing:{spend:{a:5}}}); await v.loadMarketingVault();
  assert.equal(v._vault.ok,true); assert.deepEqual(v._vaultExtras().marketing,{spend:{a:5}}); assert.equal(await v.saveMarketingVault(),true); assert.equal(db.row.marketing.spend.a,5); assert.ok(!('marketing' in v._vaultExtras()));
  // D. no row at all: first save inserts
  db={}; v=mk('admin',db); v.state._compExtras={marketing:{k:1}}; await v.loadMarketingVault(); assert.equal(await v.saveMarketingVault(),true); assert.equal(db.row.rev,1);
  // E. rep, director, developer: never read, never keep
  for (const r of ['rep_office','admin_director','developer','rep_sales']) { db={row:{marketing:{secret:1},rev:1}}; v=mk(r,db); v.state._compExtras={marketing:{cached:1}}; v._vaultAdopt({adminRules:{}}); await new Promise(r=>setTimeout(r,5));
    assert.equal(await v.loadMarketingVault(),false); assert.ok(!('marketing' in v.state._compExtras)); assert.equal(await v.saveMarketingVault(),false); }
});
