import {chromium} from 'playwright';
import fs from 'node:fs';
const routes='home about cases adoption fund-grant case-archived appeals animal-welfare-appeals aashram-education-appeals social-welfare-appeals projects education impact transparency donate volunteer contact stories policy-privacy policy-donation policy-refund policy-terms policy-financial policy-volunteer team admin admin-cases admin-adoptions admin-grants admin-donations admin-expenses admin-volunteers admin-messages admin-stories admin-team admin-settings admin-security admin-audit'.split(' ');
const widths=[360,390,430,768,1024,1440,1920], checks=[],errors=[];
fs.mkdirSync('preview-evidence',{recursive:true});
const browser=await chromium.launch();
try{const context=await browser.newContext({serviceWorkers:'block'});
await context.route('**/*',r=>new URL(r.request().url()).origin==='http://127.0.0.1:4173'?r.continue():r.abort());
const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
for(const width of widths){await page.setViewportSize({width,height:900});for(const route of routes){await page.goto('http://127.0.0.1:4173/#'+route);await page.waitForTimeout(180);const item=await page.evaluate(()=>({loaded:!!document.querySelector('#app')?.innerText.trim(),overflow:document.documentElement.scrollWidth>innerWidth+1,broken:[...document.querySelectorAll('#app img')].filter(i=>i.complete&&!i.naturalWidth).length}));checks.push({width,route,...item});if([390,1440].includes(width)&&['home','cases','adoption','education','social-welfare-appeals','donate','transparency','team','admin'].includes(route))await page.screenshot({path:'preview-evidence/'+route+'-'+width+'.png',fullPage:true,animations:'disabled'});}}
}finally{await browser.close();fs.writeFileSync('preview-evidence/report.json',JSON.stringify({checks,errors},null,2))}
if(errors.length||checks.some(c=>!c.loaded||c.overflow||c.broken))process.exitCode=1;
