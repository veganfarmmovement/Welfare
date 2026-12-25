import {chromium} from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const base=process.env.VF_BASE_URL||'http://127.0.0.1:4173/';
const original='https://veganfarmmovement.github.io/Welfare/';
const phoneWidths=[320,360,375,390,414,430];
const widths=[...phoneWidths,768,1024,1440];
const routes=['home','about','appeals','animal-welfare-appeals','aashram-education-appeals','social-welfare-appeals','cases','impact','adoption','fund-grant','volunteer','donate','team','admin','contact','projects','education','stories'];
const out=path.resolve('artifacts/mobile-046');
fs.mkdirSync(out,{recursive:true});
const browser=await chromium.launch({headless:true});
const results={base,phoneWidths,widths,routes,checks:[],issues:[],baseline:[],captures:[]};
async function routeImage(page){
 return page.evaluate(()=>{let nodes=[...document.querySelectorAll('#app .vf41-page-photo,#app .vf41-gallery-grid a[href="#volunteer"] img,#app .vf-lx-appeal-index figure img')];
 return nodes.map(x=>({src:x.getAttribute('src')||'',width:x.naturalWidth,loaded:x.complete,alt:x.alt||''}));});
}
async function visit(page,url){
 await page.goto(url,{waitUntil:'domcontentloaded',timeout:45000});
 await page.locator('#app').waitFor({state:'attached'});
 await page.waitForTimeout(420);
 await page.locator('#app img[loading="lazy"]').evaluateAll(xs=>xs.forEach(x=>x.loading='eager'));
 await page.waitForTimeout(120);
}
async function screenshot(page,name,full=false){
 await page.screenshot({path:path.join(out,name),fullPage:full,animations:'disabled',timeout:25000});
 results.captures.push(name);
}
try{
 const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1});
 // Capture the actual current production BEFORE any merge of this PR.
 for(const route of ['home','about','appeals','volunteer','fund-grant','social-welfare-appeals']){
  try{await visit(page,original+'#'+route);await screenshot(page,'before-'+route+'-390.png');results.baseline.push(route)}
  catch(error){results.issues.push({kind:'baseline-capture',route,message:String(error.message).slice(0,200)})}
 }
 const signatures={};
 for(const width of widths){
  await page.setViewportSize({width,height:844});
  for(const route of routes){
   await visit(page,base+'#'+route);
   const item=await page.evaluate(()=>({
    scrollWidth:document.documentElement.scrollWidth,
    innerWidth:innerWidth,
    text:(document.querySelector('#app')?.innerText||'').length,
    images:[...document.querySelectorAll('#app .vf41-page-photo')].map(x=>({src:x.getAttribute('src')||'',complete:x.complete,naturalWidth:x.naturalWidth})),
    appHeight:Math.round(document.querySelector('#app')?.getBoundingClientRect().height||0),
    menuCount:[...document.querySelectorAll('#menu details.more .mp>a')].length,
    darkText:(()=>{const el=document.querySelector('#app .vf41-page-copy h1');return el?getComputedStyle(el).color:null})()
   }));
   const issues=[];
   if(item.scrollWidth>item.innerWidth+2)issues.push('horizontal-overflow');
   if(item.appHeight<100)issues.push('empty-app');
   if(item.menuCount!==4)issues.push('more-menu-not-four');
   if(item.images.some(x=>!x.src))issues.push('hero-image-missing-src');
   if(item.darkText&&item.darkText!=='rgb(255, 255, 255)')issues.push('hero-title-not-white');
   if(width<=430&&route==='home'){
    await page.locator('#mb').click();
    const nav=await page.evaluate(()=>({open:document.querySelector('#menu')?.classList.contains('open'),links:[...document.querySelectorAll('#menu>a')].map(x=>x.textContent.trim()),more:[...document.querySelectorAll('#menu details.more .mp a')].map(x=>x.textContent.trim())}));
    if(!nav.open||nav.links.join('|')!=='Home|About|Appeals|Impact'||nav.more.join('|')!=='Team Access|Admin Access|Adoption|Fund Grant')issues.push('mobile-navigation');
    if(width<=360){
      const header=await page.evaluate(()=>{const b=document.querySelector('body>nav .vf2-brand')||document.querySelector('body>nav .logo'),m=document.querySelector('#mb');const r=b&&b.getBoundingClientRect(),t=m&&m.getBoundingClientRect();return {logoY:r?.top||0,menuY:t?.top||0,delta:r&&t?Math.abs(r.top-t.top):999};});
      if(header.delta>24)issues.push('mobile-header-wrap');
    }
    await page.locator('#mb').click();
   }
   if(width===390||width===1440)signatures[route+'-'+width]=await routeImage(page);
   if((width===320||width===390||width===430)&&['home','about','appeals','volunteer','fund-grant','social-welfare-appeals','impact','team','admin'].includes(route)){
    await screenshot(page,'after-'+route+'-'+width+'.png');
   }
   results.checks.push({route,width,issues,...item});
   if(issues.length)results.issues.push({route,width,issues});
  }
  console.log('PASS route layout scans',width,routes.length);
 }
 // Pages must serve the same approved asset src on desktop and mobile.
 for(const route of routes){
  const mobile=signatures[route+'-390']||[],desktop=signatures[route+'-1440']||[];
  if(JSON.stringify(mobile.map(x=>x.src))!==JSON.stringify(desktop.map(x=>x.src)))
   results.issues.push({route,kind:'desktop-mobile-approved-photo-mismatch',mobile,desktop});
 }
 const final=path.join(out,'report.json');fs.writeFileSync(final,JSON.stringify(results,null,2));
 console.log(JSON.stringify({checks:results.checks.length,baseline:results.baseline,captures:results.captures.length,issues:results.issues},null,2));
 if(results.issues.length)process.exitCode=1;
}finally{await browser.close()}
