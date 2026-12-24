import {chromium} from 'playwright';
import fs from 'node:fs';
const routes='home about cases adoption fund-grant case-archived appeals animal-welfare-appeals aashram-education-appeals social-welfare-appeals projects education impact transparency donate volunteer contact stories policy-privacy policy-donation policy-refund policy-terms policy-financial policy-volunteer team admin admin-cases admin-adoptions admin-grants admin-donations admin-finance admin-expenses admin-volunteers admin-messages admin-stories admin-team admin-settings admin-security admin-audit'.split(' ');
const widths=[360,390,430,768,1024,1440,1920], checks=[],errors=[];
fs.mkdirSync('preview-evidence',{recursive:true});
const browser=await chromium.launch();
try{const context=await browser.newContext({serviceWorkers:'block'});
await context.route('**/*',r=>new URL(r.request().url()).origin==='http://127.0.0.1:4173'?r.continue():r.abort());
const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
for(const width of widths){await page.setViewportSize({width,height:900});for(const route of routes){await page.goto('http://127.0.0.1:4173/#'+route);await page.waitForTimeout(180);const item=await page.evaluate(()=>({loaded:!!document.querySelector('#app')?.innerText.trim(),overflow:document.documentElement.scrollWidth>innerWidth+1,broken:[...document.querySelectorAll('#app img')].filter(i=>i.complete&&!i.naturalWidth).length}));checks.push({width,route,...item});if([390,1440].includes(width)&&['home','cases','adoption','education','appeals','animal-welfare-appeals','aashram-education-appeals','social-welfare-appeals','admin-cases','donate','transparency','team','admin'].includes(route))await page.screenshot({path:'preview-evidence/'+route+'-'+width+'.png',fullPage:true,animations:'disabled'});}}

const safety={};
await page.setViewportSize({width:1440,height:900});
for(const route of ['donate','admin','admin-cases','admin-donations','team']){
 await page.goto('http://127.0.0.1:4173/#'+route);
 await page.waitForTimeout(340);
 const state=await page.evaluate(()=>{
   const root=document.getElementById('vf-preview-demo-root');
   return {demo:!!root&&root.dataset.route===location.hash.slice(1),
     visible:!!root&&root.getBoundingClientRect().height>300,
     qrImages:document.querySelectorAll('img[src*="qr"],img[alt*="QR"],img[alt*="UPI"]').length,
     paymentLinks:document.querySelectorAll('a[href^="upi:"],a[href^="phonepe:"],a[href^="paytm:"]').length,
     enabledDemoActions:[...document.querySelectorAll('#vf-preview-demo-root button')].filter(x=>!x.disabled&&!x.hasAttribute('data-vf-sim')).length,
     founderNavVisible:location.hash.startsWith('#admin')?[...document.querySelectorAll('#vf-preview-demo-root .vf-demo-side nav a')].filter(x=>{const r=x.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(x).visibility!=='hidden'}).length:null,
     paymentEnquiryVisible:location.hash==='#donate'&&!!document.getElementById('wa')&&getComputedStyle(document.getElementById('wa')).display!=='none',
     syntheticLabel:/demo|synthetic|demonstration/i.test(root?.innerText||'')};
 });
 safety[route]=state;
 if(!state.demo||!state.visible||state.qrImages||state.paymentLinks||state.enabledDemoActions||state.paymentEnquiryVisible||(route.startsWith('admin')&&state.founderNavVisible<10)||!state.syntheticLabel)errors.push({type:'unsafe-or-incomplete-demo',route,...state});
}
await page.goto('http://127.0.0.1:4173/#admin');
await page.waitForTimeout(400);
await page.locator('#vf-preview-demo-root .vf-demo-side a[href="#admin-cases"]').click();
await page.waitForTimeout(400);
safety.founderDemoNavigation=await page.evaluate(()=>location.hash==='#admin-cases'&&document.querySelector('#vf-preview-demo-root')?.dataset.route==='admin-cases');
if(!safety.founderDemoNavigation)errors.push({type:'founder-demo-navigation-failed'});
await page.goto('http://127.0.0.1:4173/#team');
await page.locator('[data-vf-sim="submit"]').click();
async function projectCheck(route,visible,completed=false){
 await page.evaluate(r=>location.hash=r,route);
 await page.waitForTimeout(500);
 const root=page.locator('#vf-project-list');
 const actual=await root.innerText({timeout:5000});
 if(actual.includes('Synthetic education appeal')!==visible||(completed&&!actual.includes('Completed')))throw Error('Synthetic publication mismatch '+route+' '+actual);
}
await projectCheck('aashram-education-appeals',false);
await page.evaluate(()=>location.hash='admin-cases');
await page.locator('[data-vf-sim="approve"]').click();
await projectCheck('aashram-education-appeals',true);
await page.evaluate(()=>location.hash='aashram-education-appeals?appeal=1');
await page.waitForTimeout(500);
if(!(await page.locator('#vf-project-list').innerText()).includes('Synthetic education appeal'))throw Error('Approved detail missing');
await page.evaluate(()=>location.hash='social-welfare-appeals?appeal=1');
await page.waitForTimeout(500);
if((await page.locator('#vf-project-list').innerText()).includes('Synthetic education appeal'))throw Error('Wrong-project detail exposed');
await page.locator('#vf-project-list a[href="#social-welfare-appeals"]').click();
await page.waitForTimeout(200);
if(!(await page.evaluate(()=>location.hash==='#social-welfare-appeals')))throw Error('Detail back link failed');
await page.evaluate(()=>location.hash='aashram-education-appeals');
await projectCheck('social-welfare-appeals',false);
await page.evaluate(()=>location.hash='admin-cases');
await page.locator('#vf-sim-1').selectOption('social_welfare');
await page.locator('[data-vf-sim="reassign"]').click();
await projectCheck('aashram-education-appeals',false);
await projectCheck('social-welfare-appeals',true);
await page.screenshot({path:'preview-evidence/synthetic-published-desktop.png',fullPage:true});
await page.setViewportSize({width:390,height:900});
await page.screenshot({path:'preview-evidence/synthetic-published-mobile.png',fullPage:true});
await page.setViewportSize({width:1440,height:900});
await page.evaluate(()=>location.hash='admin-cases');
await page.locator('[data-vf-sim="complete"]').click();
await projectCheck('social-welfare-appeals',true,true);
await page.evaluate(()=>location.hash='admin-cases');
await page.locator('[data-vf-sim="unpublish"]').click();
await projectCheck('social-welfare-appeals',false);
safety.syntheticPublicationJourney=true;
await page.goto('http://127.0.0.1:4173/#home');
await page.waitForTimeout(300);
for(const lang of ['en','hi','gu','ar','ur']){
 const selector=page.locator('#vf-language-selector');
 if(!await selector.count()){errors.push({type:'language-selector-absent',lang});break;}
 await selector.selectOption(lang);
 await page.waitForTimeout(120);
 await page.evaluate(()=>window.scrollTo(0,0));
 const actual=await page.evaluate(()=>{
 const hero=document.querySelector('#app .vf2-home-hero'),rect=hero?.getBoundingClientRect();
 return {lang:document.documentElement.lang,dir:document.documentElement.dir,persisted:localStorage.getItem('vf-language'),overflow:document.documentElement.scrollWidth>innerWidth+1,scrollWidth:document.documentElement.scrollWidth,innerWidth:innerWidth,scrollX:scrollX,heroVisible:!!rect&&rect.left<innerWidth&&rect.right>0&&rect.top<innerHeight&&rect.bottom>0,
 overflowElements:[...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&(r.left< -2||r.right>innerWidth+2)}).slice(0,5).map(e=>({tag:e.tagName,id:e.id,cls:typeof e.className==='string'?e.className:'',left:Math.round(e.getBoundingClientRect().left),right:Math.round(e.getBoundingClientRect().right)}))};
 });
 safety['language-'+lang]=actual;
 if(actual.lang!==lang||actual.dir!==(['ar','ur'].includes(lang)?'rtl':'ltr')||actual.persisted!==lang||actual.overflow||!actual.heroVisible)errors.push({type:'language-layout-failed',lang,...actual});
 if(lang==='ar'||lang==='ur')await page.screenshot({path:'preview-evidence/language-'+lang+'-rtl.png',fullPage:false,animations:'disabled'});
}
await page.screenshot({path:'preview-evidence/language-selector.png',fullPage:false,animations:'disabled'});
fs.writeFileSync('preview-evidence/safety.json',JSON.stringify(safety,null,2));
}finally{await browser.close();fs.writeFileSync('preview-evidence/report.json',JSON.stringify({checks,errors},null,2))}
if(errors.length||checks.some(c=>!c.loaded||c.overflow||c.broken))process.exitCode=1;
