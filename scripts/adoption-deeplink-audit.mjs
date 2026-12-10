import { chromium, webkit, devices } from 'playwright';
import assert from 'node:assert/strict';

const base=process.env.VF_BASE_URL||'http://127.0.0.1:4173/';
const cases=[
  {case_code:'VF-DL-001',animal_name:'Other Test Animal',animal_type:'Cat',animal_location:'Mumbai, Maharashtra',breed:'Indie',age_text:'2 years',gender:'Female',adoption_reason:'Second test case.',health_status:'Healthy',vaccination_status:'Fully vaccinated',sterilisation_status:'Sterilised',photos:[]},
  {case_code:'VF-DL-002',animal_name:'Milo Test Animal',animal_type:'Dog',animal_location:'Virar, Maharashtra',breed:'Indie',age_text:'1 year',gender:'Male',adoption_reason:'Milo needs a safe and responsible home.',health_status:'Recovering well',vaccination_status:'Partially vaccinated',sterilisation_status:'Not sterilised',photos:['data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/pXcAAAAASUVORK5CYII=']}
];
const useWebKit=process.env.VF_BROWSER==='webkit';
const browser=await (useWebKit?webkit:chromium).launch({headless:true});
const page=await browser.newPage(useWebKit?{...devices['iPhone 13'],viewport:{width:390,height:844}}:{viewport:{width:390,height:844}});
const apiCalls=[];
const pageErrors=[];
page.on('pageerror',error=>pageErrors.push(error.message));
await page.addInitScript(()=>{
  Object.defineProperty(navigator,'share',{configurable:true,value:async payload=>{window.__vfSharePayload=payload;}});
});
await page.route('**/functions/v1/veganfarm-public-applications**',async route=>{
  const request=route.request();
  if(request.method()==='OPTIONS'){
    await route.fulfill({status:200,headers:{
      'access-control-allow-origin':'*',
      'access-control-allow-headers':'authorization, apikey, content-type, x-client-info',
      'access-control-allow-methods':'POST, OPTIONS'
    },body:''});
    return;
  }
  let body={};
  try{body=request.postDataJSON()||{};}catch{}
  apiCalls.push(body.action||'unknown');
  await route.fulfill({status:200,headers:{
    'access-control-allow-origin':'*',
    'access-control-allow-headers':'authorization, apikey, content-type, x-client-info',
    'access-control-allow-methods':'POST, OPTIONS',
    'content-type':'application/json'
  },body:JSON.stringify({ok:true,cases:apiCalls.length===2?[]:cases})});
});
async function assertSingleCaseView(expectedName){
  await page.locator('#vf-adoption-case-VF-DL-002').waitFor({state:'visible',timeout:15000});
  assert.equal(await page.locator('#vf-adoption-form').isVisible(),false,'Adoption submission form must be hidden on a case link');
  assert.equal(await page.locator('#vf-adoption-submit-panel').isVisible(),false,'Submission panel must be hidden on a case link');
  assert.equal(await page.locator('#vf-adoption-case-VF-DL-001').isVisible(),false,'Other adoption cases must not appear on a case link');
  assert.equal(await page.locator('#vf-adoption-case-VF-DL-002').isVisible(),true,'The selected adoption case must be visible');
  assert.equal(await page.locator('#vf-adoption-list .vf-app-card:visible').count(),1,'Exactly one animal card must be visible');
  const card=page.locator('#vf-adoption-case-VF-DL-002');
  const text=await card.innerText();
  assert.match(text,/Milo Test Animal/);
  assert.match(text,/Virar, Maharashtra/);
  assert.match(text,/Milo needs a safe and responsible home/);
  assert.match(text,/Recovering well/);
  assert.match(text,/Vaccination: Partially vaccinated/);
  assert.match(text,new RegExp(expectedName));
  // Startup callbacks also run at 180ms, 500ms and 1000ms. The selected case
  // must remain visible after all of them have completed.
  await page.waitForTimeout(1300);
  assert.equal(await page.locator('#vf-adoption-case-VF-DL-002').isVisible(),true,'Later startup callbacks must not hide the selected case');
  assert.equal(await page.locator('#vf-adoption-list .vf-app-card:visible').count(),1,'The selected case must remain the only visible animal card');
}

try{
  const listingUrl=new URL('#adoption',base).toString();
  await page.goto(listingUrl,{waitUntil:'domcontentloaded'});
  await page.locator('#vf-adoption-case-VF-DL-002').waitFor({state:'visible',timeout:15000});
  await page.locator('[data-share-adoption="VF-DL-002"]').click();
  await page.waitForFunction(()=>!!window.__vfSharePayload);
  const payload=await page.evaluate(()=>window.__vfSharePayload);
  assert.match(payload.title,/Milo Test Animal/,'Share title must include the animal name');
  assert.match(payload.text,/Milo Test Animal/,'Share message must include the animal name');
  assert.match(payload.text,/Virar, Maharashtra/,'Share message must include the animal location');
  const urls=payload.text.match(/https?:\/\/[^\s]+/g)||[];
  assert.equal(urls.length,1,'Share message must contain exactly one link');
  const sharedUrl=new URL(urls[0]);
  assert.equal(sharedUrl.searchParams.get('a'),'VF-DL-002','Share link must identify the selected case');
  assert.equal(sharedUrl.hash,'#adoption','Share link must open the adoption route');
  await page.goto(sharedUrl.toString(),{waitUntil:'domcontentloaded'});
  await assertSingleCaseView('Virar');
  assert.ok(apiCalls.includes('list_adoptions'),'Adoption list must be requested from the public endpoint');
  assert.equal(apiCalls.length,3,'A transient empty first response for a direct link should trigger one automatic retry, without manual refresh');
  const photo=page.locator('#vf-adoption-case-VF-DL-002 img');
  await photo.waitFor({state:'visible'});
  await page.waitForFunction(()=>{const img=document.querySelector('#vf-adoption-case-VF-DL-002 img');return !!img&&img.complete&&img.naturalWidth>0;});
  assert.deepEqual(pageErrors,[],'No JavaScript page errors should occur');
  console.log(JSON.stringify({passed:true,shareMessage:payload.text,sharedUrl:sharedUrl.toString(),apiCalls,visibleAnimalCards:1,formHidden:true,otherCasesHidden:true,pageErrors},null,2));
}catch(error){
  console.error('Adoption deep-link audit failed:',error);
  console.error(JSON.stringify({apiCalls,pageErrors},null,2));
  process.exitCode=1;
}finally{
  await browser.close();
}
