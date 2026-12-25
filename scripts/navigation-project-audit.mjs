import {chromium} from 'playwright';
const base=process.env.VF_BASE_URL||'http://127.0.0.1:4173/';
const browser=await chromium.launch();
const expected=['Home','About','Appeals','Impact'],more=['Team Access','Admin Access','Adoption','Fund Grant'];
const approved=[
{appeal_kind:'Fund Grant',status:'approved',type:'Animal rescue',title:'Approved rescue assistance',location:'Mumbai'},
{appeal_kind:'Fund Grant',status:'approved',type:'Education',title:'Approved education assistance',location:'Virar'},
{appeal_kind:'Fund Grant',status:'approved',type:'Food / ration assistance',title:'Approved food assistance',location:'Mumbai'},
{appeal_kind:'Fund Grant',status:'pending_review',type:'Education',title:'UNAPPROVED TEST DATA',location:'Hidden'}
];
try{
 const p=await browser.newPage();
 await p.route('**/functions/v1/veganfarm-public-applications',async r=>{
  if(r.request().method()==='OPTIONS')return r.fulfill({status:200,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'POST,OPTIONS'},body:''});
  let body={};try{body=JSON.parse(r.request().postData()||'{}');}catch(_){}
  const image='data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
  const cases=[{case_code:'VF-AD-SYNTH-1',animal_name:'Synthetic Test Animal 1',animal_type:'Dog',animal_location:'Test City',photos:[image]},{case_code:'VF-AD-SYNTH-2',animal_name:'Synthetic Test Animal 2',animal_type:'Cat',animal_location:'Test City',photos:[image]}];
  const payload=body.action==='list_adoptions'?{ok:true,cases}:{ok:true,appeals:approved};
  return r.fulfill({status:200,headers:{'access-control-allow-origin':'*','content-type':'application/json'},body:JSON.stringify(payload)});
 });
 for(const width of [390,768,1440]){
  await p.setViewportSize({width,height:900});
  await p.goto(base+'#home',{waitUntil:'domcontentloaded'});
  await p.waitForSelector('#menu details.more',{state:'attached'});
  const nav=await p.locator('#menu').evaluate(el=>({top:[...el.children].filter(x=>x.tagName==='A').map(x=>x.textContent.trim()),more:[...el.querySelectorAll('details.more .mp a')].map(x=>x.textContent.trim())}));
  if(JSON.stringify(nav.top)!==JSON.stringify(expected)||JSON.stringify(nav.more)!==JSON.stringify(more))throw Error('Wrong navigation '+JSON.stringify(nav));
  if(await p.locator('.vf41-home-quicknav:visible').count())throw Error('Duplicate homepage quick navigation');
  if(await p.locator('.vf2-nav-cta:visible').count())throw Error('Duplicate header CTA remains');
  if(width<1100){
   await p.locator('#mb').click();
   await p.waitForFunction(()=>{const el=document.querySelector('#mb'),menu=document.querySelector('#menu');return el?.getAttribute('aria-expanded')==='true'&&!!menu?.classList.contains('open');},null,{timeout:4000});
   const state=await p.locator('#mb').evaluate(el=>{
    const menu=document.querySelector('#menu');
    return {expanded:el.getAttribute('aria-expanded'),open:!!menu?.classList.contains('open')};
   });
   if(state.expanded!=='true'||!state.open)throw Error('Mobile Menu button did not open navigation '+width+': '+JSON.stringify(state));
   await p.evaluate(()=>{for(let i=0;i<3;i++)window.go(true);});
   const afterRefresh=await p.locator('#mb').evaluate(el=>({expanded:el.getAttribute('aria-expanded'),open:document.querySelector('#menu')?.classList.contains('open')}));
   if(afterRefresh.expanded!=='true'||!afterRefresh.open)throw Error('Background render unexpectedly closed mobile navigation '+width+': '+JSON.stringify(afterRefresh));
  }
  const moreSummary=p.locator('#menu details.more summary');
  await moreSummary.waitFor({state:'attached'});
  const moreState=await p.evaluate(()=>{
   const el=document.querySelector('#menu details.more summary');
   const menu=el?.closest('#menu');
   if(!el||!menu)return {missing:true,menuExists:!!document.querySelector('#menu'),summaryExists:!!el};
   const r=el.getBoundingClientRect(),m=menu.getBoundingClientRect(),cs=getComputedStyle(el),ms=getComputedStyle(menu);
   return {menuClass:menu.className,menuDisplay:ms.display,menuVisibility:ms.visibility,menuRect:{x:m.x,y:m.y,width:m.width,height:m.height},summaryDisplay:cs.display,summaryVisibility:cs.visibility,summaryRect:{x:r.x,y:r.y,width:r.width,height:r.height}};
  });
  console.log('MORE MENU RENDER STATE',width,JSON.stringify(moreState));
  if(moreState.missing||moreState.summaryRect.width<1||moreState.summaryRect.height<1||moreState.summaryVisibility==='hidden'||moreState.menuDisplay==='none'||moreState.menuVisibility==='hidden')throw Error('More menu is not visibly rendered '+width+': '+JSON.stringify(moreState));
  await moreSummary.click();
  await p.waitForFunction(()=>document.querySelector('#menu details.more')?.open===true,null,{timeout:3000});
  if(!(await p.locator('#menu details.more').evaluate(el=>el.open)))throw Error('More does not open '+width);
  if(!(await p.locator('#menu details.more .mp a').count()===4))throw Error('More not four items');
  await p.goto(base+'#appeals');
  await p.locator('.vf-lx-appeal-row').first().waitFor({state:'visible'});
  if(await p.locator('.vf-lx-appeal-index > a').count()!==3)throw Error('Not exactly three project cards');
  await p.locator('.vf-lx-appeal-index figure img').evaluateAll(xs=>xs.forEach(x=>x.loading='eager'));
  await p.waitForFunction(()=>[...document.querySelectorAll('.vf-lx-appeal-index figure img')].length===3&&[...document.querySelectorAll('.vf-lx-appeal-index figure img')].every(x=>x.complete&&x.naturalWidth>0),null,{timeout:20000});
  for(const [route,title] of [['animal-welfare-appeals','Approved rescue assistance'],['aashram-education-appeals','Approved education assistance'],['social-welfare-appeals','Approved food assistance']]){
   await p.goto(base+'#'+route);
   await p.locator('.vf-approved-project-card').first().waitFor({state:'visible',timeout:15000});
   const items=await p.locator('.vf-approved-project-card strong').allTextContents();
   if(items.length!==1||items[0]!==title)throw Error('Incorrect approved routing '+route+': '+items);
   if((await p.locator('#app').innerText()).includes('UNAPPROVED TEST DATA'))throw Error('Unapproved record was exposed');
  }
  await p.goto(base+'#fund-grant');
  const proj=p.locator('#vf-grant-form select[name="project_category"]'),assist=p.locator('#vf-grant-form select[name="assistance_type"]');
  await proj.waitFor({state:'attached'});
  await p.locator('#vf-grant-email-form[data-bound="1"]').waitFor({state:'attached'});
  await p.evaluate(()=>{window.vfSupabase.auth.signInWithOtp=async()=>({data:{},error:null});});
  await p.locator('#vf-grant-email-form input[name=email]').fill('otp-test@example.com');
  await p.locator('#vf-grant-email-form button[type=submit]').click();
  await p.locator('#vf-grant-verify-form input[name=otp]').waitFor({state:'visible'});
  await p.locator('#vf-grant-verify-form input[name=otp]').fill('123');
  await p.evaluate(()=>{for(let i=0;i<5;i++)window.go(true);});
  if(await p.locator('#vf-grant-verify-form input[name=otp]').inputValue()!=='123')throw Error('Background route refresh erased typed OTP');
  await p.locator('#vf-grant-verify-form input[name=otp]').pressSequentially('456');
  if(await p.locator('#vf-grant-verify-form input[name=otp]').inputValue()!=='123456')throw Error('OTP typing interrupted');
  await p.reload({waitUntil:'domcontentloaded'});
  await p.locator('#vf-grant-verify-form input[name=otp]').waitFor({state:'visible'});
  if(await p.locator('#vf-grant-otp-destination').textContent()!=='otp-test@example.com')throw Error('Pending OTP destination lost on reload');
  if(await p.locator('#vf-grant-continue-panel').isVisible())throw Error('OTP restoration bypassed verification');
  await p.locator('#vf-grant-change-email').click();
  if(await p.locator('#vf-grant-verify-form').isVisible())throw Error('Change email did not clear OTP challenge');
  console.log('PASS Fund Grant OTP challenge survives reload without bypass',width);

  for(const [project,choices] of [['Animal Welfare',['Animal medical treatment','Animal rescue']],['Education',['Education']],['Social Welfare',['Medical assistance','Food / ration assistance','Disability support','Other']]]){
   await proj.evaluate((e,project)=>{e.value=project;e.dispatchEvent(new Event('change',{bubbles:true}));},project);
   const opts=await assist.locator('option').allTextContents();
   if(JSON.stringify(opts.slice(1))!==JSON.stringify(choices))throw Error('Wrong form classification '+project+JSON.stringify(opts));
  }
  const start=Date.now();
  await p.goto(base+'#adoption');
  await p.locator('#vf-adoption-list .vf-app-card img').first().waitFor({state:'visible',timeout:15000});
  const thumbnails=await p.locator('#vf-adoption-list .vf-app-card img').evaluateAll(xs=>xs.map(x=>({loading:x.loading,decoding:x.decoding,priority:x.getAttribute('fetchpriority')})));
  if(thumbnails.length!==2||thumbnails[0].loading!=='eager'||thumbnails[1].loading!=='lazy'||thumbnails.some(x=>x.decoding!=='async'))throw Error('Adoption photo priority invalid '+width+': '+JSON.stringify(thumbnails));
  console.log('MEASURE synthetic adoption initial records visible',width,Date.now()-start,'ms');
  if(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1))throw Error('Horizontal overflow '+width);
  console.log('PASS unified navigation, grouped public appeals, project selector',width);
 }
}finally{await browser.close()}
