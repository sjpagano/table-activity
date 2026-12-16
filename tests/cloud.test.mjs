import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

// Request limits only; nothing here contacts Supabase.
const source=readFileSync(new URL('../cloud.js',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'');
let timer,limit,options,rpc,queries=[];
const stalled=(url,init)=>new Promise((resolve,reject)=>init.signal?.addEventListener('abort',()=>reject(init.signal.reason)));
const sandbox={SUPABASE_URL:'https://example.supabase.co',SUPABASE_KEY:'key',createClient:(url,key,value)=>{options=value;return {rpc:async()=>rpc,from:()=>({select:()=>({in:()=>({retry:async()=>queries.shift()})})})};},fetch:stalled,AbortController,DOMException,URL,localStorage:{getItem:key=>key==='sb-example-auth-token'?'{}':null},setTimeout:(fn,ms)=>{timer=fn;limit=ms;if(ms===2000||ms===5000)queueMicrotask(fn);}};
vm.runInNewContext(source+'\nglobalThis.api={timedFetch,hasSavedLogin,saveDays};',sandbox);
const {timedFetch,hasSavedLogin,saveDays}=sandbox.api;
assert.equal(options.global.fetch,timedFetch);assert.equal(hasSavedLogin(),true);
for(const [url,init] of [['https://example.supabase.co/rest/v1/activity_days',{}],['https://example.supabase.co/auth/v1/token?grant_type=refresh_token',{method:'POST'}]]){
 timer=null;const request=timedFetch(url,init);assert(timer,`${url} needs a time limit`);timer();await assert.rejects(request,{name:'TimeoutError'});
}
assert.equal(limit,12000);
const save=timedFetch('https://example.supabase.co/rest/v1/rpc/save_activity_batch',{method:'POST'});assert.equal(limit,30000,'Saves get longer than reads');timer();await assert.rejects(save,{name:'TimeoutError'});
// A lost reply does not mean a lost save: look before telling anyone it failed.
const sent={date:'2026-10-08',rows:['3'],times:['11a'],grid:[[true]],expected_revision:4},stored={...sent,revision:5,archived:false},lost={data:null,error:{message:'TimeoutError'},status:0};
rpc=lost;queries=[{data:[stored]}];assert.equal((await saveDays([sent]))[0].revision,5,'A save that landed is reported as saved');
queries=[{data:[]},{data:[stored]}];assert.equal((await saveDays([sent])).length,1,'A slow save gets a second look');
for(const other of [{...stored,revision:4},{...stored,grid:[[false]]},{...stored,archived:true}]){queries=[{data:[other]},{data:[other]}];await assert.rejects(saveDays([sent]),/still here/,'Someone else’s version is not mistaken for this save');}
queries=[{error:{message:'offline'}},{error:{message:'offline'}}];await assert.rejects(saveDays([sent]),/still here/);
queries=[{data:[stored]}];rpc={data:null,error:{message:'Another device changed 2026-10-08.'},status:400};await assert.rejects(saveDays([sent]),/Another device/,'A real refusal is shown as is');assert.equal(queries.length,1);
const outer=new AbortController(),request=timedFetch('https://example.supabase.co/rest/v1/activity_days',{signal:outer.signal});outer.abort();await assert.rejects(request,{name:'AbortError'});
console.log('Cloud requests passed: every request is limited and interrupted saves are verified.');
