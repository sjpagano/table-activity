import {DEFAULT_SETTINGS} from './activity-ratings.js?v=20261215-2';
import {cloud,hasSavedLogin,loadDays,saveDays,archiveDay,loadSettings,saveSettings,check} from './cloud.js?v=20261215-2';
import {planSave,parseBackup,localToday} from './records.js?v=20261215-2';
import {createDashboard} from './dashboard.js?v=20261215-2';
const $=id=>document.getElementById(id);
const KEPT=' Your unsaved scans have been kept.';
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
export function createLibrary({edit,importDays,changed}) {
  let session=null,records=[],generation=0,loading=false,loaded=false,current=null,retryTimer=null,failures=0,lastRefresh=0,settings={...DEFAULT_SETTINGS};
  const notice=(text,error=false)=>{const target=$('accountPanel').open?'accountMessage':'cloudMessage';for(const id of ['accountMessage','cloudMessage']){$(id).textContent=id===target?text:'';$(id).classList.toggle('error',id===target&&error);}};
  const dashboard=createDashboard({saveSettings:async value=>{
    if(!session)throw Error('Sign in to save shared settings.');
    const token=generation,saved=await saveSettings(value);
    if(token!==generation)throw Error('Your sign-in changed. Refresh settings for this account.');
    settings=saved;return saved;
  },edit:r=>edit({...r,owner:session?.user.id}),archive:async(r,on)=>{try{const owner=session?.user.id;const saved=await archiveDay(r,on);if(owner!==session?.user.id)return;records=records.map(day=>day.date===saved.date?saved:day);dashboard.setRecords(records);refreshAfterWrite();notice(on?'Day archived. Use “Show archived days” to restore it.':'Day restored.');}catch(e){notice(e.message,true);refreshAfterWrite();}}});
  function show(view){$('scanView').hidden=view!=='scan';$('dashboardView').hidden=view!=='dashboard';$('scanTab').setAttribute('aria-selected',view==='scan');$('dashboardTab').setAttribute('aria-selected',view==='dashboard');if(view==='dashboard')refresh();}
  const openAccount=()=>{if(!$('accountPanel').open)$('accountPanel').showModal();};
  $('accountBtn').addEventListener('click',openAccount);$('closeAccount').addEventListener('click',()=>$('accountPanel').close());
  $('scanTab').addEventListener('click',()=>show('scan'));$('dashboardTab').addEventListener('click',()=>show('dashboard'));$('beginScan').addEventListener('click',()=>show('scan'));
  const EMPTY='Your saved activity will appear here. Add scans, check the dates and X’s, then save the reviewed days.';
  const emptyText=text=>{$('dashboardEmpty').textContent=text;};
  function scheduleRetry(){clearTimeout(retryTimer);retryTimer=setTimeout(()=>{if(!document.hidden)refresh(true);},[2000,5000,10000,20000,30000][Math.min(failures++,4)]);}
  function refresh(force=false) {
    if(!session||loading||!force&&Date.now()-lastRefresh<1500)return current;
    return current=sync();
  }
  // A sync already running may have read the database before this change was saved.
  async function refreshAfterWrite(){await current;return refresh(true);}
  async function sync() {
    clearTimeout(retryTimer);if(!loaded)emptyText('Loading your saved activity…');
    const token=generation;loading=true;$('refreshDays').disabled=true;$('syncStatus').textContent='Syncing…';
    try{
      // Settings only affect estimates, so a settings failure must not hide the saved days.
      const [days,loadedSettings]=await Promise.all([loadDays(),loadSettings().catch(()=>null)]);if(token!==generation)return;
      records=days;loaded=true;if(loadedSettings&&loadedSettings.revision>=settings.revision)settings=loadedSettings;
      dashboard.setSettings(settings,loadedSettings?{available:true}:{error:'Shared settings could not load yet. Retrying…'});dashboard.setRecords(records);emptyText(EMPTY);lastRefresh=Date.now();
      if(loadedSettings)failures=0;else scheduleRetry();
      if($('cloudMessage').textContent.endsWith(KEPT))notice('');
      $('syncStatus').textContent=`Synced ${new Date().toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})}`;}
    catch(e){if(token===generation){$('syncStatus').textContent='Sync failed · retrying';if(!loaded)emptyText('Your saved activity could not load yet. It is still in the database. Trying again…');notice(e.message+KEPT,true);scheduleRetry();}}
    finally{loading=false;$('refreshDays').disabled=!session;if(token!==generation&&session)refresh(true);}
  }
  function updateSession(next,event) {
    const changedUser=session?.user.id!==next?.user.id;session=next;
    if(changedUser){generation++;records=[];loaded=false;failures=0;clearTimeout(retryTimer);lastRefresh=0;settings={...DEFAULT_SETTINGS};dashboard.setRecords([]);dashboard.setSettings(settings,{reset:true});}
    $('signedOut').hidden=!!session;$('signedIn').hidden=!session;$('accountEmail').textContent=session?.user.email||'';
    $('backupBtn').disabled=!session;$('refreshDays').disabled=!session;
    if(!session){
      const renewing=event==='INITIAL_SESSION'&&hasSavedLogin();
      $('syncStatus').textContent=renewing?'Reconnecting…':'Sign in to load your saved days';
      emptyText(renewing?'Reconnecting to your saved activity…':'Sign in from Account to see the saved activity.');
    }
    if(event==='PASSWORD_RECOVERY'){$('passwordChange').hidden=false;openAccount();}
    if(session){if(event==='SIGNED_IN'&&$('accountPanel').open)$('accountPanel').close();refresh(true);}
    changed();
  }
  cloud.auth.onAuthStateChange((event,next)=>{setTimeout(()=>updateSession(next,event),0);});
  $('authForm').addEventListener('submit',async e=>{e.preventDefault();const button=$('signInBtn');button.disabled=true;notice('Signing in…');try{const {error}=await cloud.auth.signInWithPassword({email:$('authEmail').value.trim(),password:$('authPassword').value});check(error);$('authPassword').value='';notice('Signed in.');}catch(e){notice(e.message,true);}finally{button.disabled=false;}});
  $('forgotPassword').addEventListener('click',async()=>{if(!$('authEmail').reportValidity())return;try{const {error}=await cloud.auth.resetPasswordForEmail($('authEmail').value.trim(),{redirectTo:new URL('./',location.href).href});check(error);notice('If that account exists, a reset link has been sent.');}catch(e){notice(e.message,true);}});
  $('newPasswordForm').addEventListener('submit',async e=>{e.preventDefault();try{const {error}=await cloud.auth.updateUser({password:$('newPassword').value});check(error);$('newPassword').value='';$('passwordChange').hidden=true;notice('Password updated.');}catch(e){notice(e.message,true);}});
  $('signOutBtn').addEventListener('click',async()=>{try{const {error}=await cloud.auth.signOut({scope:'local'});check(error);notice('Signed out on this device.');}catch(e){notice(e.message,true);}});
  $('refreshDays').addEventListener('click',()=>refresh(true));
  window.addEventListener('focus',()=>refresh(true));window.addEventListener('online',()=>refresh(true));document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh(true);});
  setInterval(()=>{if(!document.hidden&&session)refresh(true);},60000);
  $('backupBtn').addEventListener('click',async()=>{try{if(!session)return;const owner=session.user.id;const days=await loadDays();if(owner!==session?.user.id)throw Error('Your sign-in changed. Try again.');const blob=new Blob([JSON.stringify({format:'table-activity-v1',exported_at:new Date().toISOString(),days},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download=`Table Activity backup ${localToday()}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);notice(`Backup downloaded: ${days.length} saved and archived days.`);}catch(e){notice(e.message,true);}});
  $('restoreFile').addEventListener('change',async e=>{const file=e.target.files[0];e.target.value='';if(!file)return;try{if(file.size>20*1024*1024)throw Error('Choose a backup smaller than 20 MB.');const days=parseBackup(await file.text());importDays(days);show('scan');notice(`Loaded ${days.length} days for review. Nothing has been saved yet.`);}catch(e){notice(e.message,true);}});
  async function save(jobs) {
    if(!session){openAccount();throw Error('Sign in before saving your reviewed scans.');}
    if(jobs.length>200)throw Error('Save up to 200 days at a time.');
    const owner=session.user.id;
    if(jobs.some(j=>j.savedOwner&&j.savedOwner!==owner))throw Error('These saved days belong to another sign-in. Sign back into that account to edit them.');
    const existing=await loadDays();
    const plan=planSave(jobs,existing);
    if(owner!==session?.user.id)throw Error('Your sign-in changed. Review the batch again.');
    const saved=await saveDays(plan);
    for(const job of jobs){const record=saved.find(r=>r.date===job.date);job.savedRevision=record.revision;job.savedDate=record.date;job.savedOwner=owner;}
    const savedDates=new Set(saved.map(r=>r.date));records=[...records.filter(r=>!savedDates.has(r.date)),...saved].sort((a,b)=>a.date.localeCompare(b.date));dashboard.setRecords(records);refreshAfterWrite();
    notice(`Saved ${saved.length} ${saved.length===1?'day':'days'}. Available to everyone with access to this activity.`);return true;
  }
  return {save,show,refresh,signedIn:()=>!!session};
}
