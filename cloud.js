import {createClient} from './vendor/supabase.js';
import {SUPABASE_URL,SUPABASE_KEY} from './config.js?v=20261215-1';
import {DEFAULT_SETTINGS,validateSettings} from './activity-ratings.js?v=20261215-1';
// Phones often leave a request stalled after sleeping or changing networks. The
// browser can wait minutes before giving up, so reads and sign-in renewals get a
// limit and are retried. Saves are left alone: they may already have reached the database.
const READ_TIMEOUT=12000;
export function timedFetch(input,init={}) {
  const url=String(input?.url||input),method=(init.method||'GET').toUpperCase();
  if(method!=='GET'&&!url.includes('/auth/v1/token'))return fetch(input,init);
  const controller=new AbortController(),outer=init.signal;
  if(outer?.aborted)controller.abort(outer.reason);else outer?.addEventListener('abort',()=>controller.abort(outer.reason),{once:true});
  // Left running on purpose so it also covers a stalled response body. Aborting a finished request does nothing.
  setTimeout(()=>controller.abort(new DOMException('The database took too long to respond.','TimeoutError')),READ_TIMEOUT);
  return fetch(input,{...init,signal:controller.signal});
}
// True when this device has a login that could not be renewed yet, rather than being signed out.
export function hasSavedLogin() {
  try{return !!localStorage.getItem(`sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`);}catch{return false;}
}
export const cloud=createClient(SUPABASE_URL,SUPABASE_KEY,{global:{fetch:timedFetch},auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
export function check(error) {if(error)throw Error(error.message||'The database could not be reached. Your scans are still here; try again.');}
export async function loadDays() {
  const result=[];let after=null;
  while(true) {
    let q=cloud.from('activity_days').select('date,rows,times,grid,source_name,date_source,revision,archived,updated_at').order('date').limit(500);
    if(after)q=q.gt('date',after);
    const {data,error}=await q;check(error);result.push(...data);
    if(data.length<500)return result;
    after=data[data.length-1].date;
  }
}
export async function saveDays(plan) {
  const {data,error}=await cloud.rpc('save_activity_batch',{p_days:plan.map(({previous,changed_elsewhere,...record})=>record)});check(error);return data;
}
export async function archiveDay(record,archived) {
  const {data,error}=await cloud.rpc('archive_activity_day',{p_date:record.date,p_revision:record.revision,p_archived:archived});check(error);return data[0];
}
export async function loadSettings() {
  const {data,error}=await cloud.from('activity_settings').select('open_time_percent,day_thresholds,month_thresholds,revision').maybeSingle();check(error);
  return data?{...validateSettings(data),revision:data.revision}:{...DEFAULT_SETTINGS};
}
export async function saveSettings(value) {
  const settings=validateSettings(value);
  const {data,error}=await cloud.rpc('save_activity_settings',{p_percent:settings.open_time_percent,p_day_thresholds:settings.day_thresholds,p_month_thresholds:settings.month_thresholds,p_revision:value.revision});check(error);
  if(!data?.length)throw Error('Settings were not saved. Refresh and try again.');
  return {...validateSettings(data[0]),revision:data[0].revision};
}
