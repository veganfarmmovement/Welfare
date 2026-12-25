import { chromium } from 'playwright';
import fs from 'node:fs';
if(fs.readFileSync('assets/veganfarm-funding-dashboard.js','utf8').includes('setInterval(load,30000)'))throw Error('Legacy 30-second funding polling still enabled');

const base=process.env.VF_BASE_URL||'http://127.0.0.1:4173/';
const browser=await chromium.launch({headless:true});
let calls=0,fail=false;
try{
 const page=await browser.newPage({viewport:{width:390,height:900}});
 await page.route('**/functions/v1/veganfarm-public-applications',async route=>{
  let request={};try{request=JSON.parse(route.request().postData()||'{}')}catch(_){}
  const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'POST,OPTIONS','content-type':'application/json'};
  if(route.request().method()==='OPTIONS')return route.fulfill({status:200,headers,body:''});
  if(request.action==='list_funding_dashboard'){
   calls++;
   if(calls>1)await new Promise(resolve=>setTimeout(resolve,450));
   const data=fail?{ok:false,error:'Synthetic network interruption'}:{
    ok:true,generated_at:new Date().toISOString(),
    appeals:[{reference:'VF-SYNTHETIC-FUNDING-1',title:'Synthetic approved welfare appeal',appeal_kind:'Animal Welfare',type:'Animal treatment',location:'Test city',target_amount:3000,raised_amount:1000,completed:false,donors:[]}]
   };
   return route.fulfill({status:200,headers,body:JSON.stringify(data)});
  }
  return route.fulfill({status:200,headers,body:JSON.stringify({ok:true,appeals:[]})});
 });
 await page.goto(base+'#funding',{waitUntil:'domcontentloaded'});
 await page.locator('#vf-funding-appeals .vf-funding-card').first().waitFor({state:'visible',timeout:15000});
 if(!(await page.locator('#vf-funding-appeals').innerText()).includes('Synthetic approved welfare appeal'))throw Error('Initial approved appeal not shown');
 await page.evaluate(()=>{location.hash='#about';});
 await page.waitForFunction(()=>!document.querySelector('#vf-funding-appeals'),null,{timeout:10000});
 const start=Date.now();
 await page.evaluate(()=>{location.hash='#funding';});
 await page.locator('#vf-funding-appeals .vf-funding-card').first().waitFor({state:'visible',timeout:10000});
 const cachedMs=Date.now()-start;
 if(calls<1)throw Error('No initial mocked public funding request');
 console.log('MEASURE synthetic cached approved funding card visible after revisit',cachedMs,'ms');
 await page.waitForTimeout(650); // Let delayed revalidation finish before simulating a separate idle refresh.
 fail=true;
 await page.evaluate(()=>window.dispatchEvent(new Event('vf-public-idle-refresh')));
 await page.waitForFunction(()=>document.querySelector('#vf-funding-last-updated')?.textContent?.includes('Showing last loaded appeals'),null,{timeout:10000});
 if(await page.locator('#vf-funding-appeals .vf-funding-card').count()!==1)throw Error('Failed background refresh deleted approved records');
 const originalSource=await page.evaluate(()=>[...document.scripts].filter(x=>x.src.includes('veganfarm-funding-dashboard.js')).map(x=>x.src));
 if(!originalSource.length)throw Error('Funding dashboard script missing');
 console.log('PASS approved funding records remain visible during network interruption, calls',calls);
}finally{await browser.close()}
