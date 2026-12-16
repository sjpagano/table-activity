import {DEFAULT_SETTINGS,validateSettings,ratingBaseline,compareMonths} from './activity-ratings.js?v=20261215-1';
import {MONTHS} from './analytics.js?v=20261215-1';
import {localToday} from './records.js?v=20261215-1';
import {openTimeNote} from './activity-display.js?v=20261215-1';
const $=id=>document.getElementById(id);
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
const number=n=>n==null?'—':n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
export function ratingBadge(score) {
  const badge=el('span','activity-rating',score==null?'Unrated':`${score}/10`);
  if(score!=null)badge.style.background=`hsl(${30+score*10} 55% 90%)`;
  badge.title=score==null?'No rating available':'Activity tier: 1 is lowest, 10 is highest';
  return badge;
}
export function createStats({save=async()=>{throw Error('Sign in to save shared settings.');},changed=()=>{}}={}) {
  let records=[],settings={...DEFAULT_SETTINGS},baseline=ratingBaseline([]),canSave=false,dirty=false,draftRevision=0,busy=false,epoch=0,initialized=false;
  const inputs={};
  for(const kind of ['day','month']){
    inputs[kind]=Array.from({length:9},(_,i)=>{
      const label=el('label','',`${(i+1)*10}th percentile`),input=el('input');input.type='number';input.min='0';input.step='any';input.required=true;
      input.setAttribute('aria-label',`${kind==='day'?'Daily hours':'Monthly average hours'} cutoff ${i+1}`);label.append(input);$(kind+'Cutoffs').append(label);return input;
    });
  }
  const fill=(kind,values)=>inputs[kind].forEach((input,i)=>{input.value=values?String(Number(values[i].toFixed(6))):'';});
  function modes() {
    for(const id of ['openTimePercent','resetStatsSettings','dayRatingMode','monthRatingMode'])$(id).disabled=busy;
    for(const kind of ['day','month']){const automatic=$(kind+'RatingMode').value==='auto';for(const input of inputs[kind])input.disabled=automatic||busy;}
  }
  function hydrate() {
    $('openTimePercent').value=String(settings.open_time_percent);draftRevision=settings.revision;dirty=false;
    for(const kind of ['day','month']){$(kind+'RatingMode').value=settings[kind+'_thresholds']===null?'auto':'custom';fill(kind,settings[kind+'_thresholds']??baseline[kind+'Thresholds']);}modes();
  }
  function preview() {
    const percent=Number($('openTimePercent').value),valid=percent>0&&percent<=100;
    $('settingsEstimate').textContent=valid?openTimeNote(percent/100):'Enter a percentage greater than 0 and at most 100.';
    const auto=ratingBaseline(records,{...DEFAULT_SETTINGS,open_time_percent:valid?percent:settings.open_time_percent});
    for(const kind of ['day','month'])if($(kind+'RatingMode').value==='auto')fill(kind,auto[kind+'Thresholds']);
    $('ratingSample').textContent=`Automatic scales use ${auto.days.length} saved days and ${auto.months.length} recorded months through today. Archived and future dates are excluded. Missing days are excluded; recorded zero-X days count as zero.`;
    modes();
  }
  $('statsSettingsBtn').addEventListener('click',()=>{const panel=$('statsSettingsPanel');panel.hidden=!panel.hidden;$('statsSettingsBtn').setAttribute('aria-expanded',!panel.hidden);if(!dirty)hydrate();preview();});
  $('closeStatsSettings').addEventListener('click',()=>{$('statsSettingsPanel').hidden=true;$('statsSettingsBtn').setAttribute('aria-expanded',false);});
  for(const event of ['input','change'])$('statsSettingsForm').addEventListener(event,()=>{dirty=true;$('settingsStatus').textContent='Unsaved changes.';preview();});
  $('resetStatsSettings').addEventListener('click',()=>{$('openTimePercent').value='65';for(const kind of ['day','month'])$(kind+'RatingMode').value='auto';dirty=true;preview();$('settingsStatus').textContent='Defaults selected. Save to apply them for everyone.';});
  $('statsSettingsForm').addEventListener('submit',async e=>{
    e.preventDefault();if(!canSave||busy)return;
    const token=epoch;
    try{
      const value=validateSettings({open_time_percent:Number($('openTimePercent').value),...Object.fromEntries(['day','month'].map(kind=>[kind+'_thresholds',$(kind+'RatingMode').value==='auto'?null:inputs[kind].map(i=>i.value.trim()===''?NaN:Number(i.value))]))});
      busy=true;modes();$('saveStatsSettings').disabled=true;$('settingsStatus').textContent='Saving shared settings…';
      const saved=await save({...value,revision:draftRevision});if(token!==epoch)return;
      settings={...validateSettings(saved),revision:saved.revision};baseline=ratingBaseline(records,settings);hydrate();preview();renderComparison();changed(settings);
      $('settingsStatus').textContent='Saved for everyone with access to this activity.';
    }catch(error){if(token===epoch)$('settingsStatus').textContent=error.message;}
    finally{if(token===epoch){busy=false;modes();$('saveStatsSettings').disabled=!canSave;}}
  });
  for(let i=0;i<12;i++){const option=el('option','',MONTHS[i]);option.value=String(i+1);$('compareMonth').append(option);}
  for(const id of ['compareMonth','compareYearA','compareYearB'])$(id).addEventListener('change',renderComparison);
  function years() {
    const values=[...new Set(records.filter(r=>!r.archived).map(r=>r.date.slice(0,4)))].sort();
    const latest=records.filter(r=>!r.archived&&r.date<=localToday()).map(r=>r.date).sort().at(-1)||localToday();
    if(!values.length)values.push(localToday().slice(0,4));
    for(const id of ['compareYearA','compareYearB']){const old=$(id).value;$(id).replaceChildren();for(const y of values){const option=el('option','',y);option.value=y;$(id).append(option);}if(values.includes(old))$(id).value=old;}
    if(!initialized){$('compareMonth').value=String(Number(latest.slice(5,7)));$('compareYearB').value=values.includes(latest.slice(0,4))?latest.slice(0,4):values.at(-1);const earlier=values.filter(y=>y<$('compareYearB').value);$('compareYearA').value=earlier.at(-1)||$('compareYearB').value;initialized=records.length>0;}
  }
  function renderComparison() {
    const month=Number($('compareMonth').value)||1,aYear=$('compareYearA').value,bYear=$('compareYearB').value;
    if(!aYear||!bYear)return;
    const result=compareMonths(records,month,aYear,bYear,settings,baseline),{a,b,change,percentChange}=result;
    $('comparisonTitle').textContent=`${MONTHS[month-1]} ${aYear} vs ${MONTHS[month-1]} ${bYear}`;
    $('comparisonNote').textContent=openTimeNote(settings.open_time_percent/100);
    $('comparisonCards').replaceChildren();
    for(const m of [a,b]){
      const card=el('article','comparison-card');card.append(el('h3','',`${MONTHS[month-1]} ${m.year}`),el('strong','comparison-average',`${number(m.average)} h`),el('p','','per recorded day'),ratingBadge(m.rating),el('p','',`${m.days} of ${m.calendarDays} days recorded`),el('p','hint',`${number(m.hours)} total estimated table-hours`));$('comparisonCards').append(card);
    }
    $('comparisonChange').textContent=aYear===bYear?'Choose different years to compare.':change===null?'Both months need saved days before a comparison is available.':`${bYear} vs ${aYear}: ${change>=0?'+':''}${number(change)} hours per recorded day${percentChange===null?' · percentage change unavailable because the earlier average is zero':` (${percentChange>=0?'+':''}${number(percentChange)}%)`}.`;
    $('comparisonCoverage').textContent=a.days!==a.calendarDays||b.days!==b.calendarDays?'Coverage is incomplete. Averages use only recorded days; missing days may change the comparison as they are added.':'Both months have every calendar day recorded.';
    const table=el('table','analytics-table'),head=el('thead'),row=el('tr'),body=el('tbody');
    for(const label of ['Day',`${aYear} hours · rating`,`${bYear} hours · rating`])row.append(el('th','',label));head.append(row);table.append(head,body);
    for(let day=1;day<=Math.max(a.calendarDays,b.calendarDays);day++){
      const tr=el('tr');tr.append(el('th','',day));
      for(const m of [a,b]){const d=m.daily.get(day),cell=el('td');if(d)cell.append(el('span','day-hours',`${number(d.hours)} h `),ratingBadge(d.rating));else cell.textContent=day>m.calendarDays?'—':'Missing';tr.append(cell);}body.append(tr);
    }
    $('comparisonDays').replaceChildren(table);
  }
  function setRecords(days) {records=days;baseline=ratingBaseline(records,settings);if(!days.length)initialized=false;years();if(!dirty)hydrate();preview();renderComparison();}
  function setSettings(value,{available=false,error='',reset=false}={}) {
    if(reset){epoch++;dirty=false;busy=false;initialized=false;}
    settings={...validateSettings(value),revision:value.revision??0};canSave=available;baseline=ratingBaseline(records,settings);
    $('saveStatsSettings').disabled=!canSave||busy;
    if(!dirty)hydrate();preview();renderComparison();
    if(reset){$('statsSettingsPanel').hidden=true;$('statsSettingsBtn').setAttribute('aria-expanded',false);}
    if(!dirty)$('settingsStatus').textContent=error||(available?'Shared with everyone using this activity database.':'Sign in and refresh to load shared settings.');
  }
  setRecords([]);setSettings(DEFAULT_SETTINGS);return {setRecords,setSettings};
}
