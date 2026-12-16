import assert from 'node:assert/strict';
import {isFutureDate,localToday,dayOffset,planSave} from '../records.js';
import {canReview,acceptReview,batchSummary} from '../batch.js';
import {readActivityDate} from '../date-reader.js';

const today=localToday(),tomorrow=dayOffset(today,1);
assert.equal(isFutureDate(today),false);assert.equal(isFutureDate(tomorrow),true);assert.equal(isFutureDate(''),false);
assert.equal(isFutureDate('2028-03-21','2026-12-15'),true);assert.equal(isFutureDate('2028-03-21','2028-03-21'),false);
const job=date=>({id:1,status:'ready',date,rows:['3'],times:['11a'],grid:[[true]],reviewed:false});
assert.equal(canReview(job(today)),true);
const future=job(tomorrow);assert.equal(canReview(future),false);assert.equal(acceptReview([future],future),null);
assert.equal(batchSummary([{...future,reviewed:true}]).canExport,false,'A draft accepted before this rule is blocked too');
assert.throws(()=>planSave([future],[]),/in the future/);

// A misread year gives way to any reader that finds a possible date.
const year=String(+today.slice(0,4)+2),past=String(+today.slice(0,4)-1);
const readers=(first,second)=>({handwriting:()=>first,retryHandwriting:()=>second,text:()=>'',header:()=>''});
const better={};await readActivityDate(better,readers(`3/21/${year}`,`3/21/${past}`));assert.equal(better.date,`${past}-03-21`);
const stuck={};await readActivityDate(stuck,readers(`3/21/${year}`,''));assert.equal(canReview({...job(stuck.date)}),false,'A date that stays in the future needs correcting by hand');
console.log('Future dates passed: blocked in review, drafts and saving; scanner prefers possible dates.');
