import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {planSave,parseBackup,localToday} from '../records.js';
import {DEFAULT_SETTINGS} from '../activity-ratings.js';

// Exercise the real controller with an in-memory cloud and a small event/DOM
// fixture. This performs no browser automation or writes to a real account.
const sourceUrl=new URL('../library.js',import.meta.url);
const html=readFileSync(new URL('./index.html',sourceUrl),'utf8');
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
assert.equal(new Set(ids).size,ids.length,'HTML IDs must be unique');
const elements=new Map(ids.map(id=>[id,{
 id,open:false,hidden:false,events:{},classList:{toggle(){}},
 addEventListener(name,fn){this.events[name]=fn;},setAttribute(){},
 showModal(){this.open=true;},close(){this.open=false;}
}]));
const document={hidden:false,addEventListener(){},getElementById(id){assert(elements.has(id),`Missing #${id}`);return elements.get(id);}};
let authChanged,stored=[],written=[],saveError=null,loads=0,signOutScope;
let dashboardOptions,latestSettings,shown=[],settingsError=null,loadGate=null,loadError=null,savedLogin=false;const delayed=[];
const sandbox={DEFAULT_SETTINGS,document,window:{addEventListener(){}},setTimeout:(fn,ms)=>{if(ms){delayed.push(fn);return delayed.length;}queueMicrotask(fn);},clearTimeout(){},setInterval(){},hasSavedLogin:()=>savedLogin,
 cloud:{auth:{onAuthStateChange(fn){authChanged=fn;},signInWithPassword:async()=>({error:{message:'Invalid password'}}),signOut:async options=>{signOutScope=options.scope;return {error:null};}}},
 loadDays:async()=>{loads++;const snapshot=structuredClone(stored);if(loadError)throw loadError;if(loadGate)await loadGate;return snapshot;},
 saveDays:async plan=>{if(saveError)throw saveError;written.push(structuredClone(plan));stored=plan.map(r=>({...r,revision:r.expected_revision+1,archived:false}));return stored;},
 archiveDay:async()=>{},check:err=>{if(err)throw Error(err.message);},planSave,parseBackup,localToday,
 loadSettings:async()=>{if(settingsError)throw settingsError;return {...DEFAULT_SETTINGS,open_time_percent:70,revision:2};},saveSettings:async s=>({...s,revision:s.revision+1}),
 createDashboard:options=>{dashboardOptions=options;return {setRecords(days){shown=days;},setSettings(s){latestSettings=s;}};}
};
const source=readFileSync(sourceUrl,'utf8').replace(/^import .*;\r?\n/gm,'').replace('export function createLibrary','function createLibrary');
vm.runInNewContext(source+'\nglobalThis.controller=createLibrary({edit(){},importDays(){},changed(){}});',sandbox);
const library=sandbox.controller,account=elements.get('accountPanel');
assert.equal(account.open,false);
elements.get('accountBtn').events.click();assert.equal(account.open,true);
elements.get('closeAccount').events.click();assert.equal(account.open,false);
await assert.rejects(library.save([]),/Sign in/);assert.equal(account.open,true);
elements.get('authEmail').value='test@example.invalid';elements.get('authPassword').value='invalid-password';
await elements.get('authForm').events.submit({preventDefault(){}});
assert.equal(elements.get('accountMessage').textContent,'Invalid password','Auth errors must be visible inside the modal');
assert.equal(elements.get('cloudMessage').textContent,'');
authChanged('SIGNED_IN',{user:{id:'owner-1',email:'test@example.invalid'}});
await new Promise(resolve=>setImmediate(resolve));
assert.equal(account.open,false,'Successful sign-in closes the account dialog');
assert.equal(latestSettings.open_time_percent,70);
assert.equal((await dashboardOptions.saveSettings({...DEFAULT_SETTINGS,open_time_percent:75,revision:2})).revision,3);
const scan={date:'2026-10-08',rows:['3'],times:['11a','1130a'],grid:[[true,false]],savedDate:'2026-10-08',savedRevision:1,savedOwner:'owner-1'};
stored=[{...scan,grid:[[false,true]],revision:4,archived:true}];
assert.equal(await library.save([scan]),true);
assert.equal(written.length,1,'Existing dates save directly without a replacement dialog');
assert.equal(written[0][0].expected_revision,4,'Replacement uses the latest stored revision');
assert.deepEqual(written[0][0].grid,[[true,false]]);
assert.equal(scan.savedRevision,5);assert.equal(stored[0].archived,false);
assert.equal(account.open,false);
saveError=Error('Concurrent change');
await assert.rejects(library.save([scan]),/Concurrent change/);
assert.equal(scan.savedRevision,5,'A failed save must not advance the local revision');
const before=loads;
await assert.rejects(library.save([{...scan,savedOwner:'another-owner'}]),/another sign-in/);
assert.equal(loads,before,'Foreign-account edits fail before loading or writing records');
authChanged('PASSWORD_RECOVERY',{user:{id:'owner-1'}});
await new Promise(resolve=>setImmediate(resolve));
assert.equal(account.open,true);assert.equal(elements.get('passwordChange').hidden,false);
await elements.get('signOutBtn').events.click();
assert.equal(signOutScope,'local','Signing out must not log other people out of the shared account');

// Sync resilience: these previously left the dashboard empty until a later poll.
const settle=()=>new Promise(resolve=>setImmediate(resolve)),status=()=>elements.get('syncStatus').textContent,empty=()=>elements.get('dashboardEmpty').textContent;
saveError=null;savedLogin=true;authChanged('INITIAL_SESSION',null);await settle();
assert.match(status(),/Reconnecting/,'A login that cannot renew yet is not shown as signed out');
savedLogin=false;authChanged('SIGNED_OUT',null);await settle();assert.match(status(),/Sign in/);assert.match(empty(),/Sign in/);
const user={user:{id:'owner-1',email:'test@example.invalid'}};
loadError=Error('Network lost');delayed.length=0;authChanged('TOKEN_REFRESHED',user);await settle();
assert.match(status(),/retrying/);assert.match(empty(),/still in the database/,'A failed load must not look like an empty database');
assert.equal(delayed.length,1,'A failed load schedules its own retry');
loadError=null;delayed.pop()();await settle();
assert.equal(shown.length,1);assert.match(status(),/^Synced/);assert.equal(elements.get('cloudMessage').textContent,'','Recovery clears the error');
settingsError=Error('Settings unavailable');authChanged('SIGNED_OUT',null);await settle();authChanged('SIGNED_IN',user);await settle();
assert.equal(shown.length,1,'A settings failure must not hide saved days');settingsError=null;
let release;loadGate=new Promise(resolve=>release=resolve);library.refresh(true);await settle();loadGate=null;
const during=loads;assert.equal(await library.save([{...scan,savedRevision:undefined}]),true);
assert.equal(shown[0].revision,6,'Saved days appear immediately, even during another sync');
release();await settle();await settle();
assert.equal(shown[0].revision,6,'A sync that started before the save must not leave old data on screen');
assert.equal(loads,during+2,'One read plans the save and one follows the sync already running');

// Every literal app/controller ID must exist after removing obsolete controls.
for(const file of ['app.js','library.js','dashboard.js']){
 const code=readFileSync(new URL('./'+file,sourceUrl),'utf8');
 for(const [,id] of code.matchAll(/\$\('([^']+)'\)/g))assert(elements.has(id),`${file} references missing #${id}`);
}
console.log('Library flow passed: account dialog, automatic date replacement, latest revisions, write failure and owner isolation.');
