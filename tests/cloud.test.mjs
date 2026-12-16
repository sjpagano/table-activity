import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

// Request limits only; nothing here contacts Supabase.
const source=readFileSync(new URL('../cloud.js',import.meta.url),'utf8').replace(/^import .*;\r?\n/gm,'').replace(/^export /gm,'');
let timer,options;
const stalled=(url,init)=>new Promise((resolve,reject)=>init.signal?.addEventListener('abort',()=>reject(init.signal.reason)));
const sandbox={SUPABASE_URL:'https://example.supabase.co',SUPABASE_KEY:'key',createClient:(url,key,value)=>{options=value;return {};},fetch:stalled,AbortController,DOMException,URL,localStorage:{getItem:key=>key==='sb-example-auth-token'?'{}':null},setTimeout:fn=>{timer=fn;}};
vm.runInNewContext(source+'\nglobalThis.api={timedFetch,hasSavedLogin};',sandbox);
const {timedFetch,hasSavedLogin}=sandbox.api;
assert.equal(options.global.fetch,timedFetch);assert.equal(hasSavedLogin(),true);
for(const [url,init] of [['https://example.supabase.co/rest/v1/activity_days',{}],['https://example.supabase.co/auth/v1/token?grant_type=refresh_token',{method:'POST'}]]){
 timer=null;const request=timedFetch(url,init);assert(timer,`${url} needs a time limit`);timer();await assert.rejects(request,{name:'TimeoutError'});
}
timer=null;timedFetch('https://example.supabase.co/rest/v1/rpc/save_activity_batch',{method:'POST'});assert.equal(timer,null,'Saves are never cut off');
const outer=new AbortController(),request=timedFetch('https://example.supabase.co/rest/v1/activity_days',{signal:outer.signal});outer.abort();await assert.rejects(request,{name:'AbortError'});
console.log('Cloud requests passed: reads and sign-in renewal are limited, saves are not.');
