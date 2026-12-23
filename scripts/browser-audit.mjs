import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

// Run the source-level preservation and security assertions before opening Chromium.
await import('./test-rescue-photo-security.mjs');
await import('./test-founder-admin-actions.mjs');
await import('./test-case-public-api-security.mjs');

const base=process.env.VF_BASE_URL||'http://127.0.0.1:4173/';
const widths=[360,390,430,768,1024,1440,1920];
const routes=['home','about','cases','adoption','fund-grant','funding','case-archived','appeals','animal-welfare-appeals','aashram-education-appeals','social-welfare-appeals','projects','education','impact','transparency','donate','volunteer','contact','stories','policy-privacy','policy-donation','policy-refund','policy-terms','policy-financial','policy-volunteer','team','admin','admin-cases','admin-adoptions','admin-grants','admin-donations','admin-expenses','admin-volunteers','admin-messages','admin-stories','admin-team','admin-settings','admin-security','admin-audit'];
const out=path.resolve('artifacts');fs.mkdirSync(path.join(out,'screenshots'),{recursive:true});
const localPreview=['127.0.0.1','localhost'].includes(new URL(base).hostname);
const report={base,widths,routes,routeChecks:[],errors:[],networkFailures:[],externalBackendFailures:[],screenshots:[],englishOnlyCheck:null,menuChecks:[],mockBackend:localPreview,mockBackendRequests:0};
let activeRoute='',activeWidth=0;
const browser=await chromium.launch({headless:true});
const page=await browser.newPage({viewport:{width:1440,height:1000},deviceScaleFactor:1});
if(localPreview)await page.routeWebSocket('wss://isijlklxfdqhrlpjxadj.supabase.co/**',ws=>ws.close({code:1000,reason:'Realtime disabled in isolated mock audit'}));
page.on('pageerror',e=>report.errors.push({type:'pageerror',message:e.message,route:activeRoute,width:activeWidth}));
let mockBackendRequests=0;
if(localPreview){
 await page.route('https://isijlklxfdqhrlpjxadj.supabase.co/**',async route=>{
  mockBackendRequests++;
  const request=route.request(),url=new URL(request.url());
  const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,POST,PUT,PATCH,DELETE,OPTIONS','Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info,prefer,range','Access-Control-Expose-Headers':'content-range,content-type','Content-Type':'application/json'};
  if(request.method()==='OPTIONS'){await route.fulfill({status:204,headers:cors,body:''});return;}
  let data={ok:true,appeals:[],grants:[],donations:[],cases:[],adoptions:[],stories:[],submissions:[]};
  if(url.pathname.includes('/functions/v1/veganfarm-public-applications')){try{const payload=JSON.parse(request.postData()||'{}');if(payload.action==='list_funding_dashboard')data={ok:true,appeals:[],grants:[],donations:[],totals:{}};}catch(_e){}}
  else if(url.pathname.includes('/rest/v1/')||url.pathname.includes('/rpc/'))data=[];
  else if(url.pathname.includes('/auth/v1/'))data={};
  else if(url.pathname.includes('/storage/v1/object/sign'))data={signedURL:''};
  await route.fulfill({status:200,headers:cors,body:JSON.stringify(data)});
 });
}
const localSupabase400ConsoleEvents=[];
page.on('console',m=>{if(m.type()==='error'){const message=m.text();const expectedLocalCors=localPreview&&(message.includes('blocked by CORS policy')&&message.includes('isijlklxfdqhrlpjxadj.supabase.co/functions/v1/veganfarm-public-applications')||message.includes('Failed to load resource: net::ERR_FAILED'));const matchedLocalSupabase400=localPreview&&message.includes('Failed to load resource: the server responded with a status of 400')&&localSupabase400ConsoleEvents.shift();const expectedLocalFundingFetch=localPreview&&message.includes('VEGANFARM funding dashboard: FunctionsFetchError: Failed to send a request to the Edge Function');if(!expectedLocalCors&&!matchedLocalSupabase400&&!expectedLocalFundingFetch)report.errors.push({type:'console',message,route:activeRoute,width:activeWidth})}});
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
    if(!localPreview&&route==='impact'){
     await page.waitForFunction(()=>{const t=document.querySelector('#app')?.innerText||'';return t.includes('VF-0020')||/could not load|temporarily unavailable|no completed cases/i.test(t);},null,{timeout:15000}).catch(()=>{});
    }
    if(!localPreview&&route==='cases'){
     await page.waitForFunction(()=>{const t=document.querySelector('#app')?.innerText||'';return t.includes('VF-0022')||/no (active|current|published) rescue appeals|could not load|temporarily unavailable/i.test(t);},null,{timeout:15000}).catch(()=>{});
    }
    item.loaded=await page.locator('#app').evaluate(e=>e.innerText.trim().length>0);
    item.layout=route==='home'?await page.locator('#app .vf2-home-hero').count()>0:
      (route==='team'?await page.locator('#vf-team-code').count()>0:
       route.startsWith('admin')?await page.locator('#app .vf-admin-login, #app .vf-admin-shell').count()>0:
       ['appeals','animal-welfare-appeals','aashram-education-appeals','social-welfare-appeals'].includes(route)?await page.locator('#app .vf-lx-appeal-index, #app .vf-lx-appeal-detail').count()>0:
       await page.locator('#app .vf2-page-hero').count()>0);
    item.overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);
    if(item.overflow)item.overflowElements=await page.evaluate(()=>Array.from(document.querySelectorAll('body *')).map(e=>({tag:e.tagName,id:e.id,cls:typeof e.className==='string'?e.className:'',right:Math.round(e.getBoundingClientRect().right),width:Math.round(e.getBoundingClientRect().width)})).filter(x=>x.right>innerWidth+1&&x.width>0).slice(0,12));
    item.images=await page.locator('#app img').evaluateAll(imgs=>({total:imgs.length,loaded:imgs.filter(i=>i.complete&&i.naturalWidth>0).length,failed:imgs.filter(i=>i.complete&&i.naturalWidth===0).length}));
    if(route==='home'){
     item.founderQuote=await page.locator('#app .vf-lx-founder-quote').evaluate(el=>{
      const p=el.querySelector('.vf-lx-founder-quote-title')||el.querySelector('p'),f=el.querySelector('footer'),r=p?.getBoundingClientRect();
      return {text:p?.innerText||'',attribution:f?.innerText||'',visible:!!r&&r.width>0&&r.height>0&&getComputedStyle(el).visibility!=='hidden'&&getComputedStyle(el).opacity!=='0',withinViewport:!!r&&r.left>=-1&&r.right<=innerWidth+1,paragraphFits:!!p&&p.scrollWidth<=p.clientWidth+1,fontSize:p?parseFloat(getComputedStyle(p).fontSize):0,withinFirstScreen:!!r&&r.top>=-1&&r.bottom<=innerHeight+1};
     }).catch(()=>null);
     const expected='Saving one innocent life may not change the whole world, but it proves that humanity still exists.';
     if(!item.founderQuote||!item.founderQuote.text.includes(expected)||!item.founderQuote.attribution.includes('Harshit Dedhia')||!item.founderQuote.attribution.includes('Founder & Movement Lead · VEGANFARM Movement')||!item.founderQuote.visible||!item.founderQuote.withinViewport||!item.founderQuote.paragraphFits||!item.founderQuote.withinFirstScreen||item.founderQuote.fontSize<28)report.errors.push({type:'founder-quote-hero-check-failed',actual:item.founderQuote,width});
    }
    if(!item.loaded)report.errors.push({type:'blank-route',route,width});
    if(route==='home'){
     item.navigation=await page.evaluate(()=>{const menu=document.querySelector('#menu');const primary=Array.from(menu?.children||[]).filter(el=>el.tagName==='A').map(el=>el.textContent.trim());const appeal=Array.from(menu?.querySelectorAll('details.appeal .vf2-nav-dropdown-menu a')||[]).map(el=>el.textContent.trim());const more=Array.from(menu?.querySelectorAll('details.more .mp a')||[]).map(el=>el.textContent.trim());const summaries=Array.from(menu?.querySelectorAll('details > summary')||[]).map(el=>el.textContent.trim());const cta=document.querySelector('nav a.vf2-nav-cta');return {primary,appeal,more,summaries,cta:cta?.textContent.trim()||''};});
     const expected={primary:['Home','About','Impact'],appeal:['Animal Welfare','English Speaking Classes','Social Welfare'],more:['Team Access','Admin Access'],summaries:['Appeal','More'],cta:'Support Our Work'};
     const exact=(actual,want)=>actual.length===want.length&&want.every((x,i)=>actual[i]===x);
     const ok=exact(item.navigation.primary,expected.primary)&&exact(item.navigation.appeal,expected.appeal)&&exact(item.navigation.more,expected.more)&&exact(item.navigation.summaries,expected.summaries)&&item.navigation.cta===expected.cta;
     if(!ok)report.errors.push({type:'simplified-navigation-structure-failed',expected,actual:item.navigation});
    }
    if(['animal-welfare-appeals','aashram-education-appeals','social-welfare-appeals'].includes(route)){
     const body=await page.locator('#app').innerText();
     item.appealContent={heading:body.slice(0,120),hasMainHeading:await page.locator('#app .vf-lx-appeal-index, #app .vf-lx-appeal-detail').count()>0,hasVisualPanel:await page.locator('#app .vf-lx-appeal-detail .vf-lx-appeal-visual').count()>0,hasNoFakeFigures:!/(\d+\+\s*(students|beneficiaries|animals))/i.test(body)};
     if(!item.appealContent.hasMainHeading||!item.appealContent.hasVisualPanel||!item.appealContent.hasNoFakeFigures)report.errors.push({type:'appeal-page-content-failed',actual:item.appealContent,width});
    }
    if(route==='funding'&&localPreview){
     await page.waitForFunction(()=>document.querySelector('#vf-funding-appeals')?.innerText.toLowerCase().includes('live funding dashboard could not be loaded'),null,{timeout:5000}).catch(()=>{});
     const body=await page.locator('#app').innerText();
     item.fundingDashboardFallback=/live funding dashboard could not be loaded|current appeals will appear here when published|current appeals could not be loaded|no active funding appeals|approved appeals and verified support|live view of founder-approved funding appeals/i.test(body);
     if(!item.fundingDashboardFallback)report.errors.push({type:'funding-dashboard-fallback-missing',width});
    }
    if(route==='impact'){
     const body=await page.locator('#app').innerText();
     item.illustrativeLabels=await page.locator('#app .vf-impact-photo-label').count();
     if(localPreview){
      item.dynamicDataMode='static-preview-backend-not-configured';
      item.backendFallbackVisible=/temporarily unavailable|could not load past work|completed cases will appear/i.test(body);
     }else{
      const expected=['Golu','Pari','VF-0013','VF-0014','VF-0015','VF-0016','VF-0017','VF-0018','VF-0020','₹2,000','₹2,800','₹3,000','₹6,000','₹6,900','₹14,000'];
      item.completedCaseChecks=expected.filter(x=>body.includes(x));
      item.casePhotoPlaceholders=await page.locator('#app .vf-impact-media-illustrative').count();
      const missing=expected.filter(x=>!body.includes(x));
      if(missing.length||item.casePhotoPlaceholders<4)report.errors.push({type:'completed-impact-cases-missing',missing,casePhotoPlaceholders:item.casePhotoPlaceholders,width});
     }
    }
    if(route==='education'){
     const body=await page.locator('#app').innerText();
     item.educationChecks={inPerson:/in person/i.test(body),online:/online/i.test(body),free:body.toLowerCase().includes('free'),location:/Maratha Aashram/i.test(body)};
     if(!item.educationChecks.inPerson||item.educationChecks.online||!item.educationChecks.free||!item.educationChecks.location)report.errors.push({type:'education-programme-details-missing-or-online-claim-present',actual:item.educationChecks,width});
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
    if(route==='adoption'){
     const form=page.locator('#app #vf-adoption-form');
     item.adoptionForm=await form.evaluate(el=>({bound:el.dataset.bound==='1',fields:Array.from(el.querySelectorAll('input,select,textarea')).map(x=>x.name).filter(Boolean),required:Array.from(el.querySelectorAll('[required]')).map(x=>x.name).filter(Boolean),invalidWhenEmpty:!el.checkValidity()})).catch(()=>null);
     const required=['applicant_name','applicant_phone','applicant_relationship','applicant_city','animal_name','animal_type','animal_location','adoption_reason','photos','consent'];
     const missing=required.filter(x=>!item.adoptionForm||!item.adoptionForm.required.includes(x));
     if(!item.adoptionForm||!item.adoptionForm.bound||missing.length||!item.adoptionForm.invalidWhenEmpty)report.errors.push({type:'adoption-form-validation-failed',missing,actual:item.adoptionForm,width});
    }
    if(route==='fund-grant'){
     item.grantForms=await page.evaluate(()=>{
      const get=id=>document.getElementById(id);
      const fields=id=>get(id)?Array.from(get(id).querySelectorAll('input,select,textarea')).map(x=>x.name).filter(Boolean):[];
      const required=id=>get(id)?Array.from(get(id).querySelectorAll('[required]')).map(x=>x.name).filter(Boolean):[];
      return {email:!!get('vf-grant-email-form'),otp:!!get('vf-grant-verify-form')&&get('vf-grant-verify-form').hidden,application:!!get('vf-grant-form')&&get('vf-grant-form-panel').hidden,tracking:!!get('vf-grant-track-form'),emailRequired:required('vf-grant-email-form'),otpRequired:required('vf-grant-verify-form'),applicationFields:fields('vf-grant-form'),applicationRequired:required('vf-grant-form'),trackingRequired:required('vf-grant-track-form'),applicationInvalidWhenEmpty:get('vf-grant-form')?!get('vf-grant-form').checkValidity():false};
     });
     const required=['applicant_name','phone','city','state','applicant_type','assistance_type','amount_requested','amount_arranged','amount_pending','urgency','purpose','beneficiary_details','consent'];
     const missing=required.filter(x=>!item.grantForms.applicationRequired.includes(x));
     if(!item.grantForms.email||!item.grantForms.otp||!item.grantForms.application||!item.grantForms.tracking||!item.grantForms.emailRequired.includes('email')||!item.grantForms.otpRequired.includes('otp')||!item.grantForms.trackingRequired.includes('reference_code')||missing.length||!item.grantForms.applicationInvalidWhenEmpty)report.errors.push({type:'fund-grant-form-flow-failed',missing,actual:item.grantForms,width});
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
 report.assetCacheCheck=await page.evaluate(()=>{
  const required=['veganfarm-luxury-cinematic.css','veganfarm-founder-admin.css','veganfarm-frontend-v2.js','veganfarm-frontend-v2.css','veganfarm-public-applications.js','veganfarm-founder-admin.js','veganfarm-luxury-cinematic.js','veganfarm-private-case-photos.js'];
  const refs=Array.from(document.querySelectorAll('script[src],link[rel="stylesheet"][href]')).map(el=>el.src||el.href);
  return required.map(name=>{const raw=refs.find(url=>new URL(url,location.href).pathname.endsWith('/'+name));return {name,version:raw?new URL(raw,location.href).searchParams.get('v'):null,expectedVersion:name==='veganfarm-private-case-photos.js'?'20261214-live-audit-2':name==='veganfarm-luxury-cinematic.css'?'20261223-project-feed-style-2':name==='veganfarm-founder-admin.css'?'20261219-no-white-flash-1':name==='veganfarm-luxury-cinematic.js'?'20261223-project-feeds-8':name==='veganfarm-frontend-v2.js'?'20261223-project-impact-4':name==='veganfarm-frontend-v2.css'?'20261222-in-person-education-1':name==='veganfarm-public-applications.js'?'20261223-project-categories-2' :'20261223-project-review-4'};});
 });
 const staleAssets=report.assetCacheCheck.filter(x=>x.version!==x.expectedVersion);
 if(staleAssets.length)report.errors.push({type:'stale-asset-cache-versions',assets:staleAssets});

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
 await page.evaluate(()=>window.showTeamCaseForm('Project'));
 const projectForm=page.locator('#vf-team-case-form form.vf-case-form');
 const projectFields=await projectForm.locator('input,select,textarea').evaluateAll(es=>es.map(e=>e.name).filter(Boolean));
 const projectRequired=await projectForm.locator('[required]').evaluateAll(es=>es.map(e=>e.name));
 const projectOptions=await projectForm.locator('select[name="project"] option').allTextContents();
 const projectGrid=await projectForm.locator('.vf-case-grid').first().evaluate(e=>({display:getComputedStyle(e).display,columns:getComputedStyle(e).gridTemplateColumns.split(' ').length}));
 const expectedProject=['project','n','loc','activity_type','beneficiary_count','desc','photo','vname','vphone'];
 const missingProject=expectedProject.filter(x=>!projectFields.includes(x)||!projectRequired.includes(x)&&x!=='beneficiary_count');
 const projectCheck={fields:projectFields,missing:missingProject,options:projectOptions,grid:projectGrid};
 report.projectCaseForm=projectCheck;
 if(missingProject.length||projectOptions.join('|')!=='Animal Welfare|English Speaking Classes|Social Welfare'||projectGrid.display!=='grid'||projectGrid.columns!==1)report.errors.push({type:'project-case-form-render-failed',actual:projectCheck});
 await save('team-project-case-form-desktop.png',true);
 await page.setViewportSize({width:390,height:844});
 await page.evaluate(()=>window.showTeamCaseForm('Project'));
 const projectMobileGrid=await page.locator('#vf-team-case-form .vf-case-grid').nth(1).evaluate(e=>({columns:getComputedStyle(e).gridTemplateColumns.split(' ').length}));
 if(projectMobileGrid.columns!==1)report.errors.push({type:'project-case-form-mobile-layout-failed',actual:projectMobileGrid});
 await page.setViewportSize({width:1440,height:1000});
 const submitHandler=await page.evaluate(()=>String(window.tNew));
 report.teamSubmitHandler={secureEdgeFunction:submitHandler.includes('veganfarm-team-gate'),usesGateToken:submitHandler.includes('gateToken()')&&submitHandler.includes("fd.set('token',token)"),usesFormData:submitHandler.includes('new FormData(form)')};
 if(!report.teamSubmitHandler.secureEdgeFunction||!report.teamSubmitHandler.usesGateToken||!report.teamSubmitHandler.usesFormData)report.errors.push({type:'team-submit-handler-not-secure',actual:report.teamSubmitHandler});
 await page.setViewportSize({width:1440,height:1000});

 await page.goto(base+'#admin',{waitUntil:'domcontentloaded'});await page.waitForTimeout(200);report.founderGate={loginVisible:await page.locator('#app .vf-admin-login').count()>0,dashboardVisible:await page.locator('#app .vf-admin-shell').count()>0,bodyText:(await page.locator('#app').innerText()).slice(0,700)};if(!report.founderGate.loginVisible||report.founderGate.dashboardVisible)report.errors.push({type:'founder-access-gate-failed'});
 await page.goto(base+'#cases',{waitUntil:'domcontentloaded'});
 if(!localPreview)await page.waitForFunction(()=>{const t=document.querySelector('#app')?.innerText||'';return t.includes('VF-0022')||/no (active|current|published) rescue appeals|could not load|temporarily unavailable/i.test(t);},null,{timeout:15000}).catch(()=>{});
 else await page.waitForTimeout(500);
 const publicCasesText=await page.locator('#app').innerText();
 report.publicCaseFeed={caseCards:await page.locator('#app .card').count(),dynamicDataMode:localPreview?'static-preview-backend-not-configured':'live-backend'};
 if(!localPreview&&!publicCasesText.includes('VF-0022'))report.errors.push({type:'public-curated-case-feed-not-loaded',actual:report.publicCaseFeed});
 await page.goto(base+'#veganfarm-team',{waitUntil:'domcontentloaded'});
 await page.waitForTimeout(150);
 const teamRouteText=await page.locator('#app').innerText();
 report.moreMenuTeamRoute={codeInput:await page.locator('#vf-team-code').count(),emailInputs:await page.locator('#app input[type="email"]').count(),secureHeading:teamRouteText.includes('Secure sign-in')};
 if(report.moreMenuTeamRoute.codeInput!==1||report.moreMenuTeamRoute.emailInputs!==0||!report.moreMenuTeamRoute.secureHeading)report.errors.push({type:'more-menu-team-route-not-using-shared-code',actual:report.moreMenuTeamRoute,body:teamRouteText.slice(0,500)});


 // Capture the new public design at a phone viewport for review.
 const mobilePage=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1});
 if(localPreview){
  await mobilePage.routeWebSocket('wss://isijlklxfdqhrlpjxadj.supabase.co/**',ws=>ws.close({code:1000,reason:'Realtime disabled in isolated mock audit'}));
  await mobilePage.route('https://isijlklxfdqhrlpjxadj.supabase.co/**',async route=>{const url=new URL(route.request().url()),cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,POST,PUT,PATCH,DELETE,OPTIONS','Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info,prefer,range','Content-Type':'application/json'};if(route.request().method()==='OPTIONS'){await route.fulfill({status:204,headers:cors,body:''});return;}let data={ok:true,appeals:[],grants:[],donations:[],totals:{}};if(url.pathname.includes('/rest/v1/')||url.pathname.includes('/rpc/'))data=[];else if(url.pathname.includes('/auth/v1/'))data={};await route.fulfill({status:200,headers:cors,body:JSON.stringify(data)});});
 }
 try{
  for(const route of ['home','animal-welfare-appeals','aashram-education-appeals','social-welfare-appeals']){
   await mobilePage.goto(base+'#'+route,{waitUntil:'domcontentloaded',timeout:45000});
   await mobilePage.locator('#app').waitFor({state:'attached',timeout:15000});
   await mobilePage.waitForTimeout(350);
   const file=path.join(out,'screenshots',route+'-mobile.png');
   await mobilePage.screenshot({path:file,fullPage:route!=='home',animations:'disabled'});
   report.screenshots.push(route+'-mobile.png');
  }
 }catch(e){report.mobileScreenshotsUnavailable=e.message;report.errors.push({type:'mobile-screenshot-failed',message:e.message})}
 finally{await mobilePage.close()}
  report.baselineScreenshotUnavailable='Skipped during isolated mock testing to avoid production requests.';
  report.mockBackendRequests=mockBackendRequests;
 fs.writeFileSync(path.join(out,'browser-audit.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify({routeChecks:report.routeChecks.length,errors:report.errors,networkFailures:report.networkFailures,externalBackendFailures:report.externalBackendFailures.length,mockBackend:report.mockBackend,mockBackendRequests:report.mockBackendRequests,screenshots:report.screenshots.length,englishOnlyCheck:report.englishOnlyCheck,menuChecks:report.menuChecks,team:report.team,founderGate:report.founderGate},null,2));
}finally{await browser.close()}
if(report.errors.length||report.networkFailures.length)process.exitCode=1;
