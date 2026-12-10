import { chromium, webkit, devices } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

// Run the source-level preservation and security assertions before opening Chromium.
await import('./test-rescue-photo-security.mjs');

const base=process.env.VF_BASE_URL||'http://127.0.0.1:4173/';
const widths=[360,390,430,768,1024,1440,1920];
const routes=['home','about','cases','adoption','fund-grant','case-archived','projects','education','impact','transparency','donate','volunteer','contact','stories','policy-privacy','policy-donation','policy-refund','policy-terms','policy-financial','policy-volunteer','team','admin','admin-cases','admin-adoptions','admin-grants','admin-donations','admin-expenses','admin-volunteers','admin-messages','admin-stories','admin-team','admin-settings','admin-security','admin-audit'];
const out=path.resolve('artifacts');fs.mkdirSync(path.join(out,'screenshots'),{recursive:true});
const report={base,widths,routes,routeChecks:[],errors:[],networkFailures:[],externalBackendFailures:[],screenshots:[],englishOnlyCheck:null,menuChecks:[]};
let activeRoute='',activeWidth=0;
const useWebKit=process.env.VF_BROWSER==='webkit';
const browser=await (useWebKit?webkit:chromium).launch({headless:true});
const page=await browser.newPage(useWebKit?{...devices['iPhone 13'],viewport:{width:1440,height:1000}}:{viewport:{width:1440,height:1000},deviceScaleFactor:1});
page.on('pageerror',e=>{const expectedLocalBackendCors=localPreview&&e.message.includes('isijlklxfdqhrlpjxadj.supabase.co/functions/v1/veganfarm-public-applications');if(!expectedLocalBackendCors)report.errors.push({type:'pageerror',message:e.message,route:activeRoute,width:activeWidth})});
const localPreview=['127.0.0.1','localhost'].includes(new URL(base).hostname);
const localSupabase400ConsoleEvents=[];
page.on('console',m=>{if(m.type()==='error'){const message=m.text();const genericLocalResourceFailure=localPreview&&message==='Failed to load resource: net::ERR_FAILED';const expectedLocalCors=localPreview&&message.includes('isijlklxfdqhrlpjxadj.supabase.co/functions/v1/veganfarm-public-applications')&&(message.includes('blocked by CORS policy')||message.includes('not allowed by Access-Control-Allow-Origin')||message.includes('Failed to load resource: net::ERR_FAILED'));const matchedLocalSupabase400=localPreview&&message.includes('Failed to load resource: the server responded with a status of 400')&&localSupabase400ConsoleEvents.shift();if(!genericLocalResourceFailure&&!expectedLocalCors&&!matchedLocalSupabase400)report.errors.push({type:'console',message,route:activeRoute,width:activeWidth})}});
page.on('requestfailed',r=>{const item={type:'requestfailed',url:r.url(),failure:r.failure()?.errorText,route:activeRoute,width:activeWidth};if(localPreview&&r.url().includes('isijlklxfdqhrlpjxadj.supabase.co'))report.externalBackendFailures.push(item);else report.networkFailures.push(item)});
page.on('response',r=>{if(r.status()>=400){const item={status:r.status(),url:r.url(),route:activeRoute,width:activeWidth};if(localPreview&&r.url().includes('isijlklxfdqhrlpjxadj.supabase.co')){report.externalBackendFailures.push(item);if(r.status()===400)localSupabase400ConsoleEvents.push(true)}else report.networkFailures.push(item)}});
const save=async(name,fullPage=true)=>{await page.locator('#app img[loading="lazy"]').evaluateAll(imgs=>imgs.forEach(img=>img.loading='eager'));await page.waitForFunction(()=>Array.from(document.querySelectorAll('#app img')).every(img=>img.complete),{timeout:10000}).catch(()=>{});const reveals=page.locator('#app .vf-lx-reveal');if(await reveals.count())await reveals.evaluateAll(async els=>{for(const el of els){el.scrollIntoView({behavior:'auto',block:'center'});await new Promise(resolve=>setTimeout(resolve,120));}});await page.waitForTimeout(250);await page.evaluate(()=>window.scrollTo(0,0));const file=path.join(out,'screenshots',name);await page.screenshot({path:file,fullPage,animations:'disabled'});report.screenshots.push(name)};
try{
 for(const width of widths){
  activeWidth=width;await page.setViewportSize({width,height:1000});
  for(const route of routes){
   activeRoute=route;const item={route,width,loaded:false,layout:false,overflow:false,images:{total:0,loaded:0,failed:0}};
   try{
    await page.goto(base+'#'+route,{waitUntil:'domcontentloaded',timeout:45000});
    await page.locator('#app').waitFor({state:'attached',timeout:15000});
    await page.waitForTimeout(180);
    item.loaded=await page.locator('#app').evaluate(e=>e.innerText.trim().length>0);
    item.layout=route==='home'?await page.locator('#app .vf2-home-hero').count()>0:
      (route==='team'?await page.locator('#vf-team-code').count()>0:
       route.startsWith('admin')?await page.locator('#app .vf-admin-login, #app .vf-admin-shell').count()>0:
       await page.locator('#app .vf2-page-hero').count()>0);
    item.overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);
    if(item.overflow)item.overflowElements=await page.evaluate(()=>Array.from(document.querySelectorAll('body *')).map(e=>({tag:e.tagName,id:e.id,cls:typeof e.className==='string'?e.className:'',right:Math.round(e.getBoundingClientRect().right),width:Math.round(e.getBoundingClientRect().width)})).filter(x=>x.right>innerWidth+1&&x.width>0).slice(0,12));
    item.images=await page.locator('#app img').evaluateAll(imgs=>({total:imgs.length,loaded:imgs.filter(i=>i.complete&&i.naturalWidth>0).length,failed:imgs.filter(i=>i.complete&&i.naturalWidth===0).length}));
    if(!item.loaded)report.errors.push({type:'blank-route',route,width});
    if(route==='impact'){
     const body=await page.locator('#app').innerText();
     item.illustrativeLabels=await page.locator('#app .illustrative-label').count();
     if(localPreview){
      item.dynamicDataMode='static-preview-backend-not-configured';
      item.backendFallbackVisible=/temporarily unavailable|could not load past work|completed cases will appear/i.test(body);
     }else{
      const expected=['Golu','Pari','Dog','Delhi dog','₹3,000','₹6,000','₹14,000','₹6,900'];
      item.completedCaseChecks=expected.filter(x=>body.includes(x));
      const missing=expected.filter(x=>!body.includes(x));
      if(missing.length||item.illustrativeLabels<4)report.errors.push({type:'completed-impact-cases-missing',missing,illustrativeLabels:item.illustrativeLabels,width});
     }
    }
    if(route==='education'){
     const body=await page.locator('#app').innerText();
     item.educationChecks={fortyPlus:body.includes('40+'),online:body.toLowerCase().includes('online'),free:body.toLowerCase().includes('free')};
     if(!item.educationChecks.fortyPlus||!item.educationChecks.online||!item.educationChecks.free)report.errors.push({type:'education-programme-details-missing',actual:item.educationChecks,width});
    }

    if(!item.layout)report.errors.push({type:'missing-v2-layout',route,width});
    if(item.overflow)report.errors.push({type:'horizontal-overflow',route,width,scrollWidth:await page.evaluate(()=>document.documentElement.scrollWidth)});
    if(item.images.failed)report.errors.push({type:'broken-images',route,width,failed:item.images.failed});
    if(['volunteer','contact','donate'].includes(route)){
     item.form=await page.locator('#app form').first().evaluate(el=>({handler:el.getAttribute('onsubmit'),fields:Array.from(el.querySelectorAll('input,select,textarea')).map(x=>x.name).filter(Boolean)})).catch(()=>null);
     if(!item.form)report.errors.push({type:'form-missing',route,width});
     if(route==='volunteer'&&!String(item.form.handler||'').includes("fsub(event,'vol')"))report.errors.push({type:'volunteer-handler-missing',width});
     if(route==='contact'&&!String(item.form.handler||'').includes("fsub(event,'msg')"))report.errors.push({type:'contact-handler-missing',width});
     if(route==='donate'&&(!String(item.form.handler||'').includes('donSubmit(event)')||await page.locator('#app img[alt*="UPI QR code"]').count()===0))report.errors.push({type:'donation-form-or-qr-missing',width});
    }
    if(width===1440)await save(route+'.png',true);
   }catch(e){item.error=e.message;report.errors.push({type:'route-exception',route,width,message:e.message})}
   report.routeChecks.push(item);
  }
 }
 activeRoute='english-only';activeWidth=390;await page.setViewportSize({width:390,height:844});await page.goto(base+'#home',{waitUntil:'domcontentloaded'});
 report.luxuryHomepageCheck=await page.evaluate(()=>({hero:!!document.querySelector('#app .vf-lx-hero'),map:!!document.querySelector('#app .vf-lx-map-panel'),impact:!!document.querySelector('#app .vf-lx-stat-grid'),donationJourney:!!document.querySelector('#app .vf-lx-donate-panel')}));
 if(!report.luxuryHomepageCheck.hero||!report.luxuryHomepageCheck.map||!report.luxuryHomepageCheck.impact||!report.luxuryHomepageCheck.donationJourney)report.errors.push({type:'luxury-homepage-feature-missing',actual:report.luxuryHomepageCheck});
 const revealLocator=page.locator('#app .vf-lx-reveal');
 if(await revealLocator.count())await revealLocator.evaluateAll(async els=>{for(const el of els){el.scrollIntoView({behavior:'instant',block:'center'});await new Promise(resolve=>setTimeout(resolve,45));}});
 await page.waitForTimeout(450);
 report.luxuryHomepageCheck.reveals=await revealLocator.evaluateAll(els=>({total:els.length,visible:els.filter(el=>el.classList.contains('vf-lx-visible')).length}));
 if(report.luxuryHomepageCheck.reveals.total!==report.luxuryHomepageCheck.reveals.visible)report.errors.push({type:'scroll-reveal-failed',actual:report.luxuryHomepageCheck.reveals});
 await page.evaluate(()=>window.scrollTo(0,0));
 report.englishOnlyCheck=await page.evaluate(()=>({lang:document.documentElement.lang,dir:document.documentElement.dir,languageControls:document.querySelectorAll('#vf-language,.vf-language-control,[aria-label*="Choose language"],[data-language-selector]').length,translationScripts:Array.from(document.scripts).filter(s=>(s.src||'').includes('veganfarm-languages')).length,nonEnglishOptions:Array.from(document.querySelectorAll('select option')).filter(o=>/^(hi|mr|gu|ur|ar|fr|es|ko|sd)$/i.test(o.value)).length}));
 if(report.englishOnlyCheck.lang!=='en'||report.englishOnlyCheck.dir!=='ltr'||report.englishOnlyCheck.languageControls||report.englishOnlyCheck.translationScripts||report.englishOnlyCheck.nonEnglishOptions)report.errors.push({type:'english-only-check-failed',actual:report.englishOnlyCheck});
 await page.locator('#mb').click();const menuOpen=await page.locator('#menu').evaluate(e=>e.classList.contains('open'));report.menuChecks.push({width:390,opens:menuOpen});if(!menuOpen)report.errors.push({type:'mobile-menu-failed'});
 await save('home-mobile-390.png',true);
 await page.goto(base+'#donate',{waitUntil:'domcontentloaded'});await save('donate-mobile-390.png',true);
 await page.goto(base+'#team',{waitUntil:'domcontentloaded'});await page.locator('#vf-team-code').waitFor({state:'visible',timeout:15000});
 report.team=await page.evaluate(()=>{const c=document.querySelector('.vf-team-access-card'),w=document.querySelector('.vf-team-access-wrap'),b=document.querySelector('.vf-team-access-submit'),i=document.querySelector('#vf-team-code');const s=e=>e?{bg:getComputedStyle(e).backgroundColor,color:getComputedStyle(e).color,outline:getComputedStyle(e).outlineWidth}:null;return {heading:document.querySelector('#app h1,#app h2')?.textContent||'',bodyText:document.querySelector('#app')?.innerText||'',card:s(c),wrapper:s(w),button:s(b),input:s(i),buttonContrast:(()=>{if(!b)return 0;const rgb=x=>(x.match(/[\d.]+/g)||[]).slice(0,3).map(Number);const lum=x=>rgb(x).map(v=>{v/=255;return v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4)}).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);const a=lum(getComputedStyle(b).color),z=lum(getComputedStyle(b).backgroundColor);return (Math.max(a,z)+.05)/(Math.min(a,z)+.05)})()};});
 if(!report.team.heading.includes('Secure sign-in')||!report.team.bodyText.includes('Authorised Team members only')||!report.team.card||report.team.card.bg!=='rgb(255, 255, 255)'||report.team.buttonContrast<4.5)report.errors.push({type:'team-access-visual-failed',actual:report.team});
 await page.locator('#vf-team-code').focus();await page.keyboard.press('Tab');await page.keyboard.press('Shift+Tab');const focus=await page.locator('#vf-team-code').evaluate(e=>parseFloat(getComputedStyle(e).outlineWidth)>=3);if(!focus)report.errors.push({type:'team-focus-style-missing'});
 await save('team-access-mobile.png',true);await page.setViewportSize({width:1440,height:1000});await save('team-access-desktop.png',true);
 report.teamForms=[];
 await page.evaluate(()=>{let host=document.getElementById('vf-team-case-form');if(!host){host=document.createElement('div');host.id='vf-team-case-form';document.querySelector('#app').appendChild(host);}});
 for(const kind of ['Feeding','Treatment']){
  await page.evaluate(k=>window.showTeamCaseForm(k),kind);
  const form=page.locator('#vf-team-case-form form.vf-case-form');
  const fields=await form.locator('input,select,textarea').evaluateAll(es=>es.map(e=>e.name).filter(Boolean));
  const grid=await form.locator('.vf-case-grid').first().evaluate(e=>({display:getComputedStyle(e).display,columns:getComputedStyle(e).gridTemplateColumns.split(' ').length}));
  const required=await form.locator('[required]').evaluateAll(es=>es.map(e=>e.name));
  const expected=kind==='Feeding'?['n','animal_type','loc','photo','desc','fn','food_type','frequency','fdaily','vname','vphone']:['n','animal_type','loc','photo','desc','hosp','cond','treat','amt','vname','vphone'];
  const missing=expected.filter(x=>!fields.includes(x)||!required.includes(x));
  const extras=kind==='Treatment'?['rep','bill','case_video','attachments'].filter(x=>!fields.includes(x)):[];
  const item={kind,fields,missing,missingOptionalUploads:extras,grid};
  report.teamForms.push(item);
  if(missing.length||extras.length||grid.display!=='grid'||grid.columns!==2)report.errors.push({type:'team-form-render-failed',actual:item});
  await save('team-'+kind.toLowerCase()+'-form-desktop.png',true);
 }
 await page.setViewportSize({width:390,height:844});
 for(const kind of ['Feeding','Treatment']){
  await page.evaluate(k=>window.showTeamCaseForm(k),kind);
  const grid=await page.locator('#vf-team-case-form .vf-case-grid').first().evaluate(e=>({columns:getComputedStyle(e).gridTemplateColumns.split(' ').length}));
  if(grid.columns!==1)report.errors.push({type:'team-form-mobile-layout-failed',kind,actual:grid});
 }
 const submitHandler=await page.evaluate(()=>String(window.tNew));
 report.teamSubmitHandler={secureEdgeFunction:submitHandler.includes('veganfarm-team-gate'),usesGateToken:submitHandler.includes('gateToken()')&&submitHandler.includes("fd.set('token',token)"),usesFormData:submitHandler.includes('new FormData(form)')};
 if(!report.teamSubmitHandler.secureEdgeFunction||!report.teamSubmitHandler.usesGateToken||!report.teamSubmitHandler.usesFormData)report.errors.push({type:'team-submit-handler-not-secure',actual:report.teamSubmitHandler});
 await page.setViewportSize({width:1440,height:1000});

 await page.goto(base+'#admin',{waitUntil:'domcontentloaded'});await page.waitForTimeout(200);report.founderGate={loginVisible:await page.locator('#app .vf-admin-login').count()>0,dashboardVisible:await page.locator('#app .vf-admin-shell').count()>0,bodyText:(await page.locator('#app').innerText()).slice(0,700)};if(!report.founderGate.loginVisible||report.founderGate.dashboardVisible)report.errors.push({type:'founder-access-gate-failed'});
 
 // Exercise the Founder case-review layout at phone and tablet widths without touching live records.
 await page.setViewportSize({width:390,height:844});
 await page.evaluate(()=>{
  document.body.classList.add('vf-admin-active');
  document.querySelector('#app').innerHTML='<div class="vf-admin-shell"><aside class="vf-admin-sidebar"><a class="vf-admin-brand"><span>VF</span><div><b>VEGANFARM</b><small>FOUNDER WORKSPACE</small></div></a><nav><a>Overview</a><a>Rescue appeals</a><a>Adoption cases</a><a>Donations</a><a>Expenses</a><a>Security</a></nav><button class="vf-admin-logout">Lock dashboard</button></aside><main class="vf-admin-main"><header class="vf-admin-top"><div><span>PRIVATE ADMINISTRATION</span><h1>Rescue appeals</h1></div><button class="vf-admin-refresh">Refresh data</button></header><article class="vf-admin-record"><div class="vf-admin-record-head"><div><small>VF-TEST · TREATMENT</small><h3>Mobile review test</h3><p>Test location</p></div><span class="vf-admin-status pending_review">pending_review</span></div><div class="vf-admin-case-body"><div class="vf-admin-case-photo"></div><div><p>Test case description</p><div class="vf-admin-docs"><a>Supporting document</a></div></div></div><div class="vf-admin-case-controls"><label>Fundraising target<input type="number"></label><label>Case status<select><option>Awaiting treatment</option></select></label><label>Completed support amount<input type="number"></label><label>Founder review note<input></label><div class="vf-admin-actions"><button>Verify &amp; publish case</button><button>Save review</button><button>Reject</button><button>Unpublish</button></div></div></article></main></div>';
 });
 const mobileReview=await page.evaluate(()=>{
  const controls=document.querySelector('.vf-admin-case-controls'),buttons=[...document.querySelectorAll('.vf-admin-actions button')],nav=document.querySelector('.vf-admin-sidebar nav'),fields=[...document.querySelectorAll('.vf-admin-case-controls input,.vf-admin-case-controls select')];
  return {controlsColumns:getComputedStyle(controls).gridTemplateColumns.split(' ').length,actionButtons:buttons.length,minButtonHeight:Math.min(...buttons.map(b=>b.getBoundingClientRect().height)),minFieldHeight:Math.min(...fields.map(f=>f.getBoundingClientRect().height)),navScrollable:nav.scrollWidth>nav.clientWidth,documentWidth:document.documentElement.scrollWidth,viewportWidth:innerWidth};
 });
 report.mobileFounderReview={width:390,...mobileReview};
 if(mobileReview.controlsColumns!==1||mobileReview.actionButtons!==4||mobileReview.minButtonHeight<44||mobileReview.minFieldHeight<44||mobileReview.documentWidth>mobileReview.viewportWidth)report.errors.push({type:'founder-case-review-mobile-layout-failed',actual:report.mobileFounderReview});
 await page.setViewportSize({width:768,height:1024});
 const tabletReview=await page.evaluate(()=>({controlsColumns:getComputedStyle(document.querySelector('.vf-admin-case-controls')).gridTemplateColumns.split(' ').length,documentWidth:document.documentElement.scrollWidth,viewportWidth:innerWidth}));
 report.tabletFounderReview={width:768,...tabletReview};
 if(tabletReview.documentWidth>tabletReview.viewportWidth)report.errors.push({type:'founder-case-review-tablet-overflow',actual:report.tabletFounderReview});
 
 await page.goto(base+'#cases',{waitUntil:'domcontentloaded'});
 await page.waitForTimeout(500);
 const publicCasesText=await page.locator('#app').innerText();
 report.publicCaseFeed={caseCards:await page.locator('#app .card').count(),dynamicDataMode:localPreview?'static-preview-backend-not-configured':'live-backend'};
 if(!localPreview&&!publicCasesText.includes('Kaalu'))report.errors.push({type:'public-curated-case-feed-not-loaded',actual:report.publicCaseFeed});
 await page.goto(base+'#veganfarm-team',{waitUntil:'domcontentloaded'});
 await page.waitForTimeout(150);
 const teamRouteText=await page.locator('#app').innerText();
 report.moreMenuTeamRoute={codeInput:await page.locator('#vf-team-code').count(),emailInputs:await page.locator('#app input[type="email"]').count(),secureHeading:teamRouteText.includes('Secure sign-in')};
 if(report.moreMenuTeamRoute.codeInput!==1||report.moreMenuTeamRoute.emailInputs!==0||!report.moreMenuTeamRoute.secureHeading)report.errors.push({type:'more-menu-team-route-not-using-shared-code',actual:report.moreMenuTeamRoute,body:teamRouteText.slice(0,500)});


 // Capture a production baseline screenshot for visual comparison; it is never used as the test target.
 const baselinePage=await browser.newPage({viewport:{width:1440,height:1000},deviceScaleFactor:1});
 try{await baselinePage.goto('https://veganfarmmovement.github.io/Welfare/',{waitUntil:'domcontentloaded',timeout:20000});await baselinePage.waitForTimeout(500);const file=path.join(out,'screenshots','before-production-homepage.png');await baselinePage.screenshot({path:file,fullPage:false,animations:'disabled'});report.screenshots.push('before-production-homepage.png')}
 catch(e){report.baselineScreenshotUnavailable=e.message}
 finally{await baselinePage.close()}
 fs.writeFileSync(path.join(out,'browser-audit.json'),JSON.stringify(report,null,2));
 console.log(JSON.stringify({routeChecks:report.routeChecks.length,errors:report.errors,networkFailures:report.networkFailures.length,externalBackendFailures:report.externalBackendFailures.length,screenshots:report.screenshots.length,englishOnlyCheck:report.englishOnlyCheck,menuChecks:report.menuChecks,team:report.team,founderGate:report.founderGate},null,2));
}finally{await browser.close()}
if(report.errors.length||report.networkFailures.length)process.exitCode=1;
