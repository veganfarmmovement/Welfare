import { chromium } from 'playwright';
import fs from 'node:fs';

const production='https://veganfarmmovement.github.io/Welfare/';
const browser=await chromium.launch({headless:true});
const viewports=[{name:'mobile',width:390,height:844},{name:'desktop',width:1440,height:960}];
const routes=[{name:'homepage',hash:'#home'},{name:'impact',hash:'#impact'},{name:'funding',hash:'#funding'},{name:'education',hash:'#aashram-education-appeals'}];
const results=[];
try{
 for(const viewport of viewports){
  for(const route of routes){
   const page=await browser.newPage({viewport:{width:viewport.width,height:viewport.height},deviceScaleFactor:1});
   try{
    await page.addInitScript(()=>{window.__vf065Lcp=null;try{new PerformanceObserver(list=>{for(const entry of list.getEntries())window.__vf065Lcp=entry.startTime;}).observe({type:'largest-contentful-paint',buffered:true});}catch(e){}});
    const started=Date.now();
    const response=await page.goto(production+route.hash,{waitUntil:'domcontentloaded',timeout:45000});
    await page.waitForFunction(()=>{const app=document.querySelector('#app');return !!app&&app.innerText.trim().length>30;},null,{timeout:12000}).catch(()=>{});
    const routeContentMs=Date.now()-started;
    await page.waitForTimeout(1600);
    const metrics=await page.evaluate(()=>{
     const nav=performance.getEntriesByType('navigation')[0];
     const paints=performance.getEntriesByType('paint');
     const fcp=paints.find(x=>x.name==='first-contentful-paint')?.startTime??null;
     const resources=performance.getEntriesByType('resource');
     const scripts=resources.filter(x=>/\.js(?:$|\?)/i.test(x.name));
     const apis=resources.filter(x=>x.name.includes('/functions/v1/'));
     const images=Array.from(document.querySelectorAll('#app img'));
     const media=Array.from(document.querySelectorAll('#app img,#app video'));
     return {
      dom_content_loaded_ms:nav?Math.round(nav.domContentLoadedEventEnd-nav.startTime):null,
      load_event_ms:nav&&nav.loadEventEnd?Math.round(nav.loadEventEnd-nav.startTime):null,
      first_contentful_paint_ms:fcp==null?null:Math.round(fcp),
      largest_contentful_paint_ms:window.__vf065Lcp==null?null:Math.round(window.__vf065Lcp),
      javascript_resource_count:scripts.length,
      javascript_transfer_bytes:scripts.reduce((n,x)=>n+(x.transferSize||0),0),
      javascript_resource_duration_ms:Math.round(scripts.reduce((n,x)=>n+x.duration,0)),
      api_requests:apis.map(x=>({path:(()=>{try{return new URL(x.name).pathname}catch(e){return x.name}})(),duration_ms:Math.round(x.duration),transfer_bytes:x.transferSize||0})),
      api_total_duration_ms:Math.round(apis.reduce((n,x)=>n+x.duration,0)),
      image_count:images.length,
      images_loaded:images.filter(x=>x.complete&&x.naturalWidth>0).length,
      impact_media_elements:media.length,
      funding_card_count:document.querySelectorAll('#vf-funding-appeals .vf-funding-card').length,
      app_text_characters:(document.querySelector('#app')?.innerText||'').length
     };
    });
    const critical=metrics.largest_contentful_paint_ms??metrics.first_contentful_paint_ms??routeContentMs;
    results.push({viewport:viewport.name,width:viewport.width,route:route.name,http_status:response?.status()??null,route_content_ms:routeContentMs,critical_journey_ms:critical,target_under_2s:critical<=2000,...metrics});
   }catch(error){results.push({viewport:viewport.name,width:viewport.width,route:route.name,error:String(error)});}
   finally{await page.close();}
  }
 }
}finally{await browser.close();}
fs.mkdirSync('artifacts/directive065',{recursive:true});
const report={measured_at:new Date().toISOString(),production_url:production,definition:'Critical journey uses observed LCP, falling back to FCP, then time to first non-empty app content. Metrics are a live unauthenticated production baseline.',results};
fs.writeFileSync('artifacts/directive065/production-performance.json',JSON.stringify(report,null,2));
console.log(JSON.stringify({report_path:'artifacts/directive065/production-performance.json',results:results.map(x=>({viewport:x.viewport,route:x.route,http_status:x.http_status,critical_journey_ms:x.critical_journey_ms,target_under_2s:x.target_under_2s,fcp:x.first_contentful_paint_ms,lcp:x.largest_contentful_paint_ms,api_total_ms:x.api_total_duration_ms,js_bytes:x.javascript_transfer_bytes,images_loaded:x.images_loaded,image_count:x.image_count}))},null,2));
