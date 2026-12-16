// Supabase pauses Free projects after a quiet week. This asks the database one
// question that returns only "true"; it reads no activity and needs no secrets.
import {readFile} from 'node:fs/promises';
const config=await readFile(new URL('../config.js',import.meta.url),'utf8');
const value=name=>config.match(new RegExp(`${name}='([^']+)'`))[1];
const url=value('SUPABASE_URL')+'/rest/v1/rpc/keep_alive',wait=Number(process.env.RETRY_SECONDS??20)*1000;
for(let attempt=1;attempt<=4;attempt++) {
  let problem;
  try{
    const response=await fetch(url,{method:'POST',headers:{apikey:value('SUPABASE_KEY'),'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(20000)});
    const body=await response.text();
    if(response.ok&&body.trim()==='true'){console.log('Supabase answered.');process.exit(0);}
    problem=`${response.status} ${body.slice(0,300)}`;
  }catch(e){problem=e.message;}
  console.log(`Attempt ${attempt} failed: ${problem}`);
  if(attempt<4)await new Promise(resolve=>setTimeout(resolve,wait*attempt));
}
console.error('Supabase did not answer. If the project is paused, resume it in the Supabase dashboard.');
process.exit(1);
