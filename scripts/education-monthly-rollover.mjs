import fs from 'node:fs';

const index=fs.readFileSync('index.html','utf8');
const url=index.match(/var SUPABASE_URL='([^']+)'/)?.[1];
const key=index.match(/var SUPABASE_PUBLISHABLE_KEY='([^']+)'/)?.[1];
if(!url||!key)throw new Error('The public Supabase endpoint configuration could not be read from the site source.');
const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
const part=t=>parts.find(x=>x.type===t)?.value||'';
const month=part('year')+'-'+part('month'),day=part('day');
if(process.env.GITHUB_EVENT_NAME==='schedule'&&day!=='01'&&day!=='02'){
 console.log('SKIP: scheduled run is not on the first IST day (or one-day scheduler delay). Current IST month:',month,'day:',day);
 process.exit(0);
}
const response=await fetch(url.replace(/\/$/,'')+'/functions/v1/veganfarm-public-applications',{
 method:'POST',
 headers:{'content-type':'application/json','apikey':key,'authorization':'Bearer '+key},
 body:JSON.stringify({action:'list_funding_dashboard'})
});
const body=await response.text();
if(!response.ok)throw new Error('Monthly rollover endpoint returned HTTP '+response.status+': '+body.slice(0,700));
let data;try{data=JSON.parse(body);}catch{throw new Error('Monthly rollover endpoint returned invalid JSON.');}
if(data.ok!==true||!data.monthly_education)throw new Error(data.error||'Monthly education period was not returned.');
const appeal=data.monthly_education;
if(appeal.month!==month)throw new Error('IST month mismatch: expected '+month+', received '+appeal.month);
if(Number(appeal.target_amount)!==7000)throw new Error('Monthly education target must remain ₹7,000.');
if(!['pending','approved','rejected'].includes(appeal.status))throw new Error('Unexpected monthly appeal approval state.');
console.log(JSON.stringify({ok:true,month:appeal.month,target_amount:appeal.target_amount,status:appeal.status,verified_contributions:appeal.verified_contributions,raised_amount:appeal.raised_amount,note:'Only the month row is ensured. The workflow does not approve the appeal or verify payments.'},null,2));
