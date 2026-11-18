import {isISODate} from './core.js?v=20261118-1';
import {localToday} from './records.js?v=20261118-1';
import {MONTHS} from './analytics.js?v=20261118-1';

// Presence comes from saved records, including zero-X sheets, never analytics filters.
export function monthCoverage(records,month,today=localToday()) {
  if(!isISODate(month+'-01'))throw Error('Choose a valid month.');
  const [year,m]=month.split('-').map(Number),count=new Date(Date.UTC(year,m,0)).getUTCDate();
  const active=new Map(records.filter(r=>!r.archived&&isISODate(r.date)).map(r=>[r.date,r]));
  const days=Array.from({length:count},(_,i)=>{
    const date=month+'-'+String(i+1).padStart(2,'0'),record=active.get(date);
    return {date,number:i+1,record,status:record?'saved':date>today?'future':'missing'};
  });
  return {days,offset:(new Date(month+'-01T12:00:00Z').getUTCDay()+6)%7,
    saved:days.filter(d=>d.status==='saved').length,missing:days.filter(d=>d.status==='missing').length};
}
export function adjacentMonth(month,offset) {
  if(!isISODate(month+'-01'))return month;
  const date=new Date(month+'-01T12:00:00Z');date.setUTCMonth(date.getUTCMonth()+offset);
  const next=date.toISOString().slice(0,7);return isISODate(next+'-01')?next:month;
}
export function createSavedCalendar({edit,addScans}) {
  const $=id=>document.getElementById(id);
  const node=(tag,cls,text)=>{const n=document.createElement(tag);n.className=cls||'';if(text!==undefined)n.textContent=text;return n;};
  let records=[],month=localToday().slice(0,7),selected='',initialized=false;
  for(const [i,name] of MONTHS.entries()){const option=node('option','',name);option.value=String(i+1).padStart(2,'0');$('calendarMonth').append(option);}
  function render(focusDate='') {
    const today=localToday(),coverage=monthCoverage(records,month,today),year=month.slice(0,4);
    const years=[...new Set([year,today.slice(0,4),...records.filter(r=>!r.archived).map(r=>r.date.slice(0,4))])].sort().reverse();
    $('calendarYear').replaceChildren();for(const y of years){const option=node('option','',y);option.value=y;$('calendarYear').append(option);}
    $('calendarYear').value=year;$('calendarMonth').value=month.slice(5);
    const title=MONTHS[Number(month.slice(5))-1]+' '+year;
    $('calendarTitle').textContent=title;
    $('calendarSummary').textContent=`${coverage.saved} saved · ${coverage.missing} missing${month>=today.slice(0,7)?' through today':''}`;
    $('calendarMissing').textContent=coverage.missing?'Missing dates: '+coverage.days.filter(d=>d.status==='missing').map(d=>d.number).join(', ')+'.':coverage.saved===coverage.days.length?'Every day in this month has an entry.':'No missing dates through today.';
    $('calendarPrevious').disabled=adjacentMonth(month,-1)===month;$('calendarNext').disabled=adjacentMonth(month,1)===month;
    const grid=$('calendarDays');grid.replaceChildren();grid.setAttribute('aria-label',title+' saved entries');
    for(let i=0;i<coverage.offset;i++){const blank=node('span','calendar-spacer');blank.setAttribute('aria-hidden','true');grid.append(blank);}
    for(const day of coverage.days){
      const button=node('button','calendar-day '+day.status+(day.date===today?' today':''));button.type='button';
      button.setAttribute('aria-label',`${day.date}: ${day.status==='saved'?'Saved entry':day.status==='future'?'Future date, no saved entry':'Missing entry'}`);
      button.setAttribute('aria-pressed',day.date===selected);if(day.date===today)button.setAttribute('aria-current','date');
      button.append(node('span','calendar-number',day.number));
      const check=node('span','calendar-check',day.status==='saved'?'✓':'');check.setAttribute('aria-hidden','true');button.append(check);
      button.addEventListener('click',()=>{selected=day.date;render(day.date);});grid.append(button);
      if(day.date===focusDate)button.focus?.({preventScroll:true});
    }
    const chosen=coverage.days.find(d=>d.date===selected);
    $('calendarSelection').textContent=chosen?`${chosen.date} · ${chosen.status==='saved'?'Saved entry':chosen.status==='future'?'Future date — no entry saved':'No entry saved'}`:'Select a day to review its saved entry or add a missing scan.';
    $('calendarEdit').hidden=!chosen?.record;$('calendarAdd').hidden=!chosen||!!chosen.record;
  }
  function move(next){month=next;selected='';initialized=true;render();}
  $('calendarPrevious').addEventListener('click',()=>move(adjacentMonth(month,-1)));
  $('calendarNext').addEventListener('click',()=>move(adjacentMonth(month,1)));
  for(const id of ['calendarMonth','calendarYear'])$(id).addEventListener('change',()=>move($('calendarYear').value+'-'+$('calendarMonth').value));
  $('calendarEdit').addEventListener('click',()=>{const record=records.find(r=>!r.archived&&r.date===selected);if(record)edit(record);});
  $('calendarAdd').addEventListener('click',()=>addScans());
  function setRecords(days){
    records=days;
    if(!days.length){initialized=false;month=localToday().slice(0,7);selected='';}
    const latest=days.filter(r=>!r.archived).map(r=>r.date).sort().at(-1);
    if(!initialized&&latest){month=latest.slice(0,7);initialized=true;}
    render();
  }
  return {setRecords};
}
