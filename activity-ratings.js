import {summarize,localToday} from './records.js?v=20261215-1';
import {isISODate} from './core.js?v=20261215-1';
import {monthRange} from './analytics.js?v=20261215-1';
import {estimatedHours} from './activity-display.js?v=20261215-1';

export const DEFAULT_SETTINGS=Object.freeze({open_time_percent:65,day_thresholds:null,month_thresholds:null,revision:0});
export function validateSettings(value) {
  const percent=value.open_time_percent;
  if(typeof percent!=='number'||!Number.isFinite(percent)||percent<=0||percent>100)throw Error('Enter an X percentage greater than 0 and at most 100.');
  for(const [key,name] of [['day_thresholds','Day'],['month_thresholds','Month']]){
    const thresholds=value[key];
    if(thresholds!==null&&(!Array.isArray(thresholds)||thresholds.length!==9||thresholds.some((n,i)=>typeof n!=='number'||!Number.isFinite(n)||n<0||(i>0&&n<thresholds[i-1]))))throw Error(`${name} cutoffs must be nine nonnegative hour values in ascending order.`);
  }
  return {open_time_percent:percent,day_thresholds:value.day_thresholds?.slice()??null,month_thresholds:value.month_thresholds?.slice()??null};
}

// Linear interpolation between observed values (the common inclusive quantile).
export function deciles(values) {
  const sorted=values.filter(Number.isFinite).sort((a,b)=>a-b);
  if(!sorted.length)return null;
  return Array.from({length:9},(_,i)=>{const p=(sorted.length-1)*(i+1)/10,lo=Math.floor(p),hi=Math.ceil(p);return sorted[lo]+(sorted[hi]-sorted[lo])*(p-lo);});
}
export function activityRating(hours,thresholds) {
  if(hours==null||!Number.isFinite(hours)||!thresholds)return null;
  if(hours===0)return 1;
  // Repeated percentile cutoffs reflect ties. Keep identical activity together
  // in the middle of the tied tiers, rather than arbitrarily splitting dates.
  const below=thresholds.filter(n=>n<hours-1e-9).length,equal=thresholds.filter(n=>Math.abs(n-hours)<=1e-9).length;
  return Math.min(10,1+below+Math.floor(equal/2));
}
export function ratingBaseline(records,settings=DEFAULT_SETTINGS,{today=localToday()}={}) {
  const factor=settings.open_time_percent/100;
  const days=summarize(records.filter(r=>isISODate(r.date)&&r.date<=today)).days.map(d=>({...d,hours:estimatedHours(d.marks,factor)}));
  const months=new Map();
  for(const d of days){const key=d.date.slice(0,7),m=months.get(key)||{key,hours:0,days:0};m.hours+=d.hours;m.days++;months.set(key,m);}
  const monthly=[...months.values()].map(m=>({...m,average:m.hours/m.days}));
  return {days,months:monthly,dayThresholds:settings.day_thresholds??deciles(days.map(d=>d.hours)),monthThresholds:settings.month_thresholds??deciles(monthly.map(m=>m.average))};
}
export function compareMonths(records,month,yearA,yearB,settings=DEFAULT_SETTINGS,baseline=ratingBaseline(records,settings)) {
  const factor=settings.open_time_percent/100;
  const getMonth=year=>{
    const range=monthRange(year,month),summary=summarize(records,range),hours=estimatedHours(summary.marks,factor),days=summary.days.length;
    const average=days?hours/days:null;
    return {year,month,days,calendarDays:Number(range.end.slice(8)),hours:days?hours:null,average,rating:activityRating(average,baseline.monthThresholds),daily:new Map(summary.days.map(d=>[Number(d.date.slice(8)),{hours:estimatedHours(d.marks,factor),rating:activityRating(estimatedHours(d.marks,factor),baseline.dayThresholds)}]))};
  };
  const a=getMonth(yearA),b=getMonth(yearB),change=a.average===null||b.average===null?null:b.average-a.average;
  return {a,b,change,percentChange:change===null||a.average===0?null:change/a.average*100};
}
