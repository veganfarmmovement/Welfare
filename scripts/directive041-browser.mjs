
import {chromium} from 'playwright';
import fs from 'node:fs';
const browser=await chromium.launch();
const results=[],errors=[];
const routes='home about appeals animal-welfare-appeals aashram-education-appeals social-welfare-appeals donate fund-grant adoption volunteer contact team admin admin-finance admin-expenses'.split(' ');
const context=await browser.newContext({serviceWorkers:'block'});
await context.route('**/*',r=>new URL(r.request().url()).origin==='http://127.0.0.1:4173'?r.continue():r.abort());
const page=await context.newPage();
page.on('pageerror',e=>errors.push('Page error: '+e.message));
try{
 for(const width of [390,1440]){
  await page.setViewportSize({width,height:900});
  for(const route of routes){
   await page.goto('http://127.0.0.1:4173/#'+route);
   await page.waitForTimeout(400);
   const d=await page.evaluate(()=>({
    route:location.hash,visible:!!document.querySelector('#app')?.innerText.trim(),
    photo:document.querySelectorAll('#app img[src*="directive041/photos/"]').length,
    broken:[...document.querySelectorAll('#app img[src*="directive041/photos/"]')].filter(i=>i.complete&&!i.naturalWidth).length,
    overflow:document.documentElement.scrollWidth>innerWidth+1,
    demo:!!document.querySelector('#vf-preview-demo-root')
   }));
   results.push({width,route,...d});
   if(!d.visible||d.broken||d.overflow)errors.push({route,width,...d});
   if(route==='home'&&d.photo<6)errors.push('Homepage missing illustrative photographs: '+d.photo);
   if(['about','appeals','animal-welfare-appeals','aashram-education-appeals','social-welfare-appeals','donate','fund-grant','adoption','volunteer','contact','team'].includes(route)&&d.photo<1)errors.push(route+' has no photographic banner');
   if(['admin','admin-finance','admin-expenses'].includes(route)&&!d.demo)errors.push(route+' lost existing isolated demo');
   if(['home','about','appeals','animal-welfare-appeals','aashram-education-appeals','social-welfare-appeals','donate','fund-grant','adoption','volunteer','team','admin','admin-finance'].includes(route))
    await page.screenshot({path:'preview-evidence/directive041-'+route+'-'+width+'.png',fullPage:true,animations:'disabled'});
  }
 }
 await page.goto('http://127.0.0.1:4173/#home');
 await page.locator('.vf41-home-quicknav a[href="#animal-welfare-appeals"]').click();
 await page.waitForTimeout(380);
 if(!page.url().endsWith('#animal-welfare-appeals'))errors.push('Photographic quick navigation failed');
 await page.goto('http://127.0.0.1:4173/#admin');
 await page.locator('.vf41-admin-ribbon a[href="#admin-finance"]').click();
 await page.waitForTimeout(380);
 if(!page.url().endsWith('#admin-finance'))errors.push('Founder financial quick navigation failed');
}finally{await browser.close()}
fs.mkdirSync('preview-evidence',{recursive:true});
fs.writeFileSync('preview-evidence/directive041-report.json',JSON.stringify({checks:results.length,errors,results},null,2));
console.log('Directive 041 photo/navigation certification',results.length,'checks',errors.length,'errors');
if(errors.length){console.error(errors);process.exitCode=1}
