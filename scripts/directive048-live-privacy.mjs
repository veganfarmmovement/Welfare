import fs from 'node:fs';
import path from 'node:path';

const base=process.env.VF_BASE_URL||'https://veganfarmmovement.github.io/Welfare/';
const stamp=Date.now();
const paths=['','Index','VEGANFARM_index_fixed.html','appeals/aashram-education/','appeals/animal-welfare/','appeals/social-welfare/','assets/veganfarm-frontend-v2.js','assets/veganfarm-forest-luxury.js','assets/veganfarm-luxury-cinematic.js','assets/veganfarm-help-assistant.js','assets/veganfarm-founder-admin.js'];
const forbiddenPortrait=['veganfarm','founder','portrait.webp'].join('-');
const banned=new Set([2409608062,136198444,725284387]);
const bannedPersonalEmail=1625950591;
const findings=[],checked=[];
function fingerprint(input){let h=2166136261>>>0;for(const c of String(input).toLowerCase())h=Math.imul(h^c.charCodeAt(0),16777619)>>>0;return h>>>0;}
async function get(p){
 const u=new URL(p||'index.html',base);u.searchParams.set('privacy048',String(stamp));
 const response=await fetch(u,{headers:{'cache-control':'no-cache'},signal:AbortSignal.timeout(25000)});
 return {response,url:u.toString()};
}
for(const p of paths){
 try{
  const {response}=await get(p);
  if(!response.ok){findings.push({path:p||'index.html',category:'live-file-unavailable',status:response.status});continue;}
  const source=await response.text();
  checked.push(p||'index.html');
  const words=source.match(/[A-Za-z]+/g)||[];
  if(words.some(x=>banned.has(fingerprint(x)))||words.some((x,i)=>i<words.length-1&&banned.has(fingerprint(x+' '+words[i+1]))))
   findings.push({path:p||'index.html',category:'former-founder-name-live'});
  if((source.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi)||[]).some(x=>fingerprint(x)===bannedPersonalEmail))
   findings.push({path:p||'index.html',category:'private-founder-email-live'});
  if(source.toLowerCase().includes(forbiddenPortrait))
   findings.push({path:p||'index.html',category:'former-founder-portrait-reference-live'});
  if(!p){
   if(!source.includes('anonymous-founder-release-2026-12-25'))findings.push({path:'index.html',category:'latest-privacy-release-not-served'});
   if(!source.includes('Veganfarm Anonymous Founder'))findings.push({path:'index.html',category:'required-anonymous-attribution-missing'});
   if(!/og:image[^>]*anonymous-founder\.png/.test(source))findings.push({path:'index.html',category:'old-social-preview'});
  }
 }catch(error){findings.push({path:p||'index.html',category:'live-check-error',detail:String(error?.message||error).slice(0,180)});}
}
// Read-only audit of the actual public funding API response. Never log returned values.
try{
 const {response}=await get('');
 const html=await response.text();
 const url=html.match(/var SUPABASE_URL=['"]([^'"]+)['"]/i)?.[1];
 const key=html.match(/var SUPABASE_PUBLISHABLE_KEY=['"]([^'"]+)['"]/i)?.[1];
 if(!url||!key)throw new Error('Public Supabase client configuration missing');
 const api=await fetch(url.replace(/\/$/,'')+'/functions/v1/veganfarm-public-applications',{
  method:'POST',
  headers:{'content-type':'application/json','apikey':key,'authorization':'Bearer '+key},
  body:JSON.stringify({action:'list_funding_dashboard'}),
  signal:AbortSignal.timeout(30000)
 });
 if(!api.ok)throw new Error('Public funding API returned HTTP '+api.status);
 const payload=await api.json();
 if(payload?.ok!==true)throw new Error('Public funding API did not return an approved response');
 let apiRecords=0;
 function scanPublicApi(value,field='public-api'){
  if(typeof value==='string'){
   const words=value.match(/[A-Za-z]+/g)||[];
   if(words.some(x=>banned.has(fingerprint(x)))||words.some((x,i)=>i<words.length-1&&banned.has(fingerprint(x+' '+words[i+1]))))
    findings.push({path:'public-api',category:'former-founder-name-api'});
   if((value.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi)||[]).some(x=>fingerprint(x)===bannedPersonalEmail))
    findings.push({path:'public-api',category:'private-founder-email-api'});
   if(value.toLowerCase().includes(forbiddenPortrait))
    findings.push({path:'public-api',category:'former-founder-portrait-reference-api'});
   return;
  }
  if(Array.isArray(value)){for(const item of value)scanPublicApi(item,field);return;}
  if(value&&typeof value==='object'){
   for(const [key,item] of Object.entries(value)){
    if(/^(founder_name|founder_email|founder_phone|founder_address|founder_bio|founder_photo|author_name)$/i.test(key)&&item)
     findings.push({path:'public-api',category:'private-founder-field-api'});
    scanPublicApi(item,field+'.'+key);
   }
  }
 }
 scanPublicApi(payload);
 apiRecords=Array.isArray(payload.appeals)?payload.appeals.length:0;
 checked.push('public-api:list_funding_dashboard ('+apiRecords+' public appeals)');
}catch(error){
 findings.push({path:'public-api:list_funding_dashboard',category:'public-api-privacy-audit-failed',detail:String(error?.message||error).slice(0,160)});
}
for(const p of ['assets/anonymous-founder.png','assets/directive041/photos/dog-care.jpg']){
 try{const {response}=await get(p);if(!response.ok) findings.push({path:p,category:'approved-image-unavailable',status:response.status});else checked.push(p);}
 catch(error){findings.push({path:p,category:'approved-image-request-failed'});}
}
try{
 const {response}=await get('assets/'+forbiddenPortrait);
 if(response.ok) findings.push({path:'assets/[former-portrait]',category:'deleted-private-portrait-still-served-live'});
}catch(error){findings.push({path:'assets/[former-portrait]',category:'portrait-retirement-check-failed'});}
const report={checked,findings,scope:'Current live GitHub Pages source and public assets. Excludes historic copies and third-party caches.'};
fs.mkdirSync('artifacts/directive048-live',{recursive:true});
fs.writeFileSync(path.join('artifacts/directive048-live','report.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
if(findings.length)process.exitCode=1;
