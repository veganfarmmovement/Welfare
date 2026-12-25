import { chromium, webkit } from 'playwright';
import assert from 'node:assert/strict';

const base=process.env.VF_BASE_URL||'http://127.0.0.1:4173/';
const engine=process.env.VF_BROWSER==='webkit'?webkit:chromium;
const fixture={
 ok:true,generated_at:'2026-12-25T12:00:00.000Z',
 appeals:[{
  id:'synthetic-case-065',reference:'VF-SYNTHETIC-065',case_code:'VF-SYNTHETIC-065',
  title:'Synthetic animal recovery record',type:'Feeding',animal_type:'Dog',location:'Synthetic test location',
  hospital:'Synthetic clinic',condition:'Synthetic condition',treatment:'Synthetic treatment details',
  description:'Synthetic test record only; never production evidence.',status:'Recovered',outcome:'Recovered in isolated browser test',
  completed:true,support_completed:true,treatment_completed:true,completed_at:'2026-12-24T12:00:00.000Z',
  photo_url:'',photo_is_illustrative:true,completed_gross_amount:5000,completed_project_allocated_amount:4000,
  completed_operating_allocation:1000,completed_expense_total:2500,completed_expense_records:2,
  completed_expense_categories:[{category:'Treatment',amount:2000,records:1},{category:'Transport',amount:500,records:1}],
  completed_balance:1500,completed_balance_status:'balance_remaining',appeal_kind:'Animal Welfare',
  instagram_url:'https://www.instagram.com/reel/DhAt3dwv99p/',
  public_media:[{type:'video',url:'https://veganfarmmovement.github.io/Welfare/assets/synthetic-test.mp4'}]
 }],
 impact_totals:{completed_cases:1,completed_cases_with_approved_expenses:1,aggregate_completed_case_expenditure:2500,maximum_single_completed_case_expenditure:2500},
 monthly_education:{month:'2026-12',status:'approved',approved:true,target_amount:7000,raised_amount:2800,gross_amount:3000,remaining_amount:4200,verified_contributions:2,progress_percent:40,history:[
  {month:'2026-11',target_amount:7000,status:'approved',raised_amount:7000,verified_contributions:4},
  {month:'2026-12',target_amount:7000,status:'approved',raised_amount:2800,verified_contributions:2}
 ]}
};
const browser=await engine.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:390,height:844}});
 await page.addInitScript(data=>{
  window.__vf065Fixture=data;
  const mock={functions:{invoke:async()=>({data:window.__vf065Fixture,error:null})}};
  Object.defineProperty(window,'vfSupabase',{configurable:true,get(){return mock;},set(){}});
 },fixture);
 await page.goto(base+'appeals/aashram-education/',{waitUntil:'domcontentloaded'});
 assert.match(await page.locator('body').innerText(),/₹7,000/);
 assert.ok((await page.locator('a.primary').getAttribute('href')).includes('#education'));
 assert.ok((await page.locator('#share-whatsapp').getAttribute('href')).includes('wa.me'));
 await page.locator('#copy-appeal').click();
 await page.waitForFunction(()=>document.querySelector('#copy-status')?.textContent?.length>0,null,{timeout:4000});
 await page.goto(base+'#education',{waitUntil:'domcontentloaded'});
 await page.locator('#vf065-education-card .vf065-education-stats').waitFor({state:'visible',timeout:20000});
 const education=await page.locator('#vf065-education-card').innerText();
 assert.match(education,/₹7,000/);
 assert.match(education,/₹2,800/);
 assert.match(education,/40%/);
 assert.match(await page.locator('#vf065-education-history').innerText(),/November 2026/);
 assert.match(await page.locator('#vf065-education-history').innerText(),/December 2026/);
 assert.ok((await page.locator('#vf065-whatsapp-share').getAttribute('href')).includes('wa.me'));
 assert.equal(await page.locator('[data-vf065-support]').count(),1);
 await page.context().grantPermissions(['clipboard-read','clipboard-write']).catch(()=>{});
 await page.locator('[data-vf065-copy]').click();
 await page.waitForFunction(()=>document.querySelector('[data-vf065-copy]')?.textContent==='Copied',null,{timeout:4000});
 await page.locator('[data-vf065-support]').click();
 await page.waitForFunction(()=>location.hash==='#donate',null,{timeout:5000});
 await page.locator('#tg').waitFor({state:'visible',timeout:10000});
 await page.waitForFunction(()=>document.getElementById('tg')?.value==='VF-MONTHLY-AASHRAM-TEACHER-2026-12',null,{timeout:5000});
 await page.evaluate(()=>{location.hash='#education';});
 await page.evaluate(()=>{window.__vf065Fixture.monthly_education.status='pending';window.__vf065Fixture.monthly_education.approved=false;location.hash='#home';});
 await page.waitForTimeout(150);
 await page.evaluate(()=>{location.hash='#education';});
 await page.locator('#vf065-month-status').waitFor({state:'visible'});
 await page.waitForFunction(()=>document.querySelector('#vf065-month-status')?.textContent==='Awaiting Founder approval');
 assert.equal(await page.locator('[data-vf065-support]').count(),0);
 await page.evaluate(()=>{window.__vf065Fixture.monthly_education.status='approved';window.__vf065Fixture.monthly_education.approved=true;location.hash='#home';});
 await page.waitForTimeout(120);
 await page.evaluate(()=>{location.hash='#impact';});
 await page.locator('.vf065-case').first().waitFor({state:'visible',timeout:15000});
 assert.equal(await page.locator('.vf065-case').count(),1);
 assert.equal(await page.locator('.vf065-case video[controls]').count(),1);
 assert.ok((await page.locator('.vf065-case a[href*="instagram.com"]').getAttribute('href')).includes('instagram.com'));
 await page.locator('[data-vf065-filter="feeding"]').click();
 assert.equal(await page.locator('.vf065-case').count(),1);
 await page.locator('[data-vf065-filter="treatment"]').click();
 assert.equal(await page.locator('.vf065-case').count(),0);
 await page.locator('[data-vf065-filter="all"]').click();
 await page.locator('.vf065-details summary').click();
 const details=await page.locator('.vf065-details').innerText();
 assert.match(details,/₹5,000/);
 assert.match(details,/₹4,000/);
 assert.match(details,/₹2,500/);
 assert.match(details,/₹1,500/);
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth);
 assert.equal(overflow,false,'Impact page must not cause horizontal scrolling on a 390px viewport');
 console.log('PASS Directive 065 synthetic browser checks: education progress/history, Founder approval gate, case filters, media, Instagram source and case-level financial transparency');
}finally{await browser.close()}
