import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const base=process.env.VF_BASE_URL||'http://127.0.0.1:4173/';
const browser=await chromium.launch({headless:true});
const captured={volunteer:null,contact:null,donation:null,screenshotUpload:null,projectCases:[]};
const cors={
  'access-control-allow-origin':'*',
  'access-control-allow-methods':'GET,POST,PATCH,DELETE,OPTIONS',
  'access-control-allow-headers':'*',
  'access-control-expose-headers':'content-range,location',
  'content-type':'application/json'
};
async function newMockedPage(){
  const page=await browser.newPage({viewport:{width:1440,height:1000}});
  await page.routeWebSocket('wss://isijlklxfdqhrlpjxadj.supabase.co/**',ws=>ws.close({code:1000,reason:'Realtime disabled in isolated mock test'}));
  await page.route('https://isijlklxfdqhrlpjxadj.supabase.co/**',async route=>{
    const request=route.request(),url=new URL(request.url()),method=request.method(),path=url.pathname;
    if(method==='OPTIONS'){await route.fulfill({status:200,headers:cors,body:''});return;}
    if(path==='/functions/v1/veganfarm-public-applications'){
      await route.fulfill({status:200,headers:cors,body:JSON.stringify({ok:true,appeals:[]})});return;
    }
    if(path.startsWith('/storage/v1/object/donation-screenshots/')){
      captured.screenshotUpload=path;
      await route.fulfill({status:200,headers:cors,body:JSON.stringify({Key:path.replace('/storage/v1/object/','')})});return;
    }
    if(path==='/rest/v1/volunteer_applications'&&method==='POST'){
      const body=JSON.parse(request.postData()||'{}');captured.volunteer=Array.isArray(body)?body[0]:body;
      await route.fulfill({status:201,headers:cors,body:''});return;
    }
    if(path==='/rest/v1/contact_messages'&&method==='POST'){
      const body=JSON.parse(request.postData()||'{}');captured.contact=Array.isArray(body)?body[0]:body;
      await route.fulfill({status:201,headers:cors,body:''});return;
    }
    if(path==='/rest/v1/donations'&&method==='POST'){
      const body=JSON.parse(request.postData()||'{}');captured.donation=Array.isArray(body)?body[0]:body;
      await route.fulfill({status:201,headers:cors,body:''});return;
    }
    if(path==='/rest/v1/public_financial_totals'){
      await route.fulfill({status:200,headers:cors,body:JSON.stringify([{verified_donations:0,approved_expenses:0}])});return;
    }
    await route.fulfill({status:200,headers:cors,body:'[]'});
  });
  return page;
}

try{
  // Volunteer application: verify the public form writes a real-shaped row to Supabase.
  {
    const page=await newMockedPage();
    await page.goto(new URL('#volunteer',base).toString(),{waitUntil:'domcontentloaded'});
    const form=page.locator('#app form').first();
    await form.waitFor({state:'visible',timeout:10000});
    await form.locator('[name="name"]').fill('Audit Volunteer');
    await form.locator('[name="email"]').fill('audit-volunteer@example.test');
    await form.locator('[name="phone"]').fill('9999999999');
    await form.locator('[name="city"]').fill('Virar');
    await form.locator('[name="areas"]').first().check();
    await form.locator('[name="avail"]').selectOption({label:'Weekends'});
    await form.locator('[name="msg"]').fill('Automated form check only. No real application.');
    await form.locator('button[type="submit"],button:not([type])').last().click();
    await page.getByText('Thank you.',{exact:false}).waitFor({state:'visible',timeout:10000});
    assert.equal(captured.volunteer.name,'Audit Volunteer');
    assert.equal(captured.volunteer.email,'audit-volunteer@example.test');
    assert.equal(captured.volunteer.status,undefined); // Database default is status='new'.
    assert.equal(captured.volunteer.payload.city,'Virar');
    assert.ok(captured.volunteer.payload.areas.includes('Animal rescue support'));
    await page.close();
  }

  // Contact message: verify message body and contact identity reach the database payload.
  {
    const page=await newMockedPage();
    await page.goto(new URL('#contact',base).toString(),{waitUntil:'domcontentloaded'});
    const form=page.locator('#app form').first();
    await form.waitFor({state:'visible',timeout:10000});
    await form.locator('[name="name"]').fill('Audit Contact');
    await form.locator('[name="email"]').fill('audit-contact@example.test');
    await form.locator('[name="msg"]').fill('Automated contact-form check only.');
    await form.locator('button[type="submit"],button:not([type])').last().click();
    await page.getByText('Thank you.',{exact:false}).waitFor({state:'visible',timeout:10000});
    assert.equal(captured.contact.name,'Audit Contact');
    assert.equal(captured.contact.email,'audit-contact@example.test');
    assert.equal(captured.contact.payload.msg,'Automated contact-form check only.');
    assert.equal(captured.contact.handled,undefined); // Database default is handled=false.
    await page.close();
  }

  // Donation: verify screenshot upload and pending 80/20 allocation fields without creating a real donation.
  {
    const page=await newMockedPage();
    await page.goto(new URL('#donate',base).toString(),{waitUntil:'domcontentloaded'});
    const form=page.locator('#app form').first();
    await form.waitFor({state:'visible',timeout:10000});
    await form.locator('[name="cat"][value="Animal Welfare"]').check();
    await form.locator('[name="name"]').fill('Audit Donor');
    await form.locator('[name="contact"]').fill('9999999999');
    await form.locator('[name="amt"]').fill('100');
    await form.locator('[name="ref"]').fill('AUDIT-UPI-20261214');
    await form.locator('[name="pub"][value="anon"]').check();
    await form.locator('[name="shot"]').setInputFiles({
      name:'audit.png',
      mimeType:'image/png',
      buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/pXcAAAAASUVORK5CYII=','base64')
    });
    await form.locator('button[type="submit"],button:not([type])').last().click();
    await page.getByText(/Submission D-/).waitFor({state:'visible',timeout:15000});
    const donation=captured.donation;
    assert.equal(donation.donor_name,'Audit Donor');
    assert.equal(donation.donor_contact,'9999999999');
    assert.equal(Number(donation.gross_amount),100);
    assert.equal(Number(donation.amount),80);
    assert.equal(Number(donation.operating_allocation),20);
    assert.equal(donation.status,'pending');
    assert.equal(donation.show_name,false);
    assert.ok(donation.screenshot_path);
    assert.ok(captured.screenshotUpload);
    await page.close();
  }

  // Three project submissions: synthetic Team session and mocked Edge Function only.
  for(const [index,project] of ['Animal Welfare','English Speaking Classes','Social Welfare'].entries()){
    const page=await newMockedPage();
    await page.addInitScript(()=>sessionStorage.setItem('vf_team_gate_session_v1','a'.repeat(64)));
    await page.route('https://isijlklxfdqhrlpjxadj.supabase.co/functions/v1/veganfarm-team-gate',async route=>{
      const body=route.request().postData()||'';
      if(body.includes('my_submissions')){
        await route.fulfill({status:200,headers:cors,body:JSON.stringify({ok:true,submissions:[],notifications:[{case_code:'VF-NOTIFY-SYNTH',event:'Case approved',created_at:'2026-12-23T12:00:00Z'}]})});
        return;
      }
      captured.projectCases.push(body);
      await route.fulfill({status:200,headers:cors,body:JSON.stringify({ok:true,case_id:'synthetic-case-'+index,case_code:'VF-SYNTH-00'+(index+1),project:project,status:'pending_review',message:'Synthetic case submitted for Founder review.'})});
    });
    await page.goto(new URL('#veganfarm-team',base).toString(),{waitUntil:'domcontentloaded'});
    await page.locator('#vf-team-case-form').waitFor({state:'attached',timeout:10000});
    await page.getByText('Case approved',{exact:true}).waitFor({state:'visible',timeout:10000});
    assert.ok((await page.locator('#vf-team-live-summary').innerText()).includes('VF-NOTIFY-SYNTH'),'Team notification must render safe synthetic status event');
    await page.evaluate(()=>window.showTeamCaseForm('Project'));
    let form=page.locator('#vf-team-case-form form.vf-case-form');
    await form.locator('[name="project"]').selectOption(project);
    form=page.locator('#vf-team-case-form form.vf-case-form');
    await form.locator('[name="n"]').fill('Synthetic '+project+' activity');
    await form.locator('[name="loc"]').fill('Test City, India');
    await form.locator('[name="desc"]').fill('Synthetic test activity. No real beneficiary information.');
    await form.locator('[name="vname"]').fill('Synthetic Team Tester');
    await form.locator('[name="vphone"]').fill('9999999999');
    await form.locator('[name="photo"]').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/pXcAAAAASUVORK5CYII=','base64')});
    if(project==='Animal Welfare'){
      await form.locator('[name="animal_type"]').selectOption({label:'Dog'});
      await form.locator('[name="fn"]').fill('1');
      await form.locator('[name="food_type"]').fill('Dry food');
      await form.locator('[name="frequency"]').selectOption({label:'Once daily'});
      await form.locator('[name="fdaily"]').fill('100');
    }else{
      await form.locator('[name="activity_type"]').fill(project==='Social Welfare'?'Stationery distribution':'English speaking class');
      await form.locator('[name="beneficiary_count"]').fill('12');
    }
    await form.locator('button[type="submit"]').click();
    await page.getByText(/VF-SYNTH-00/).waitFor({state:'visible',timeout:10000});
    const payload=captured.projectCases[index]||'';
    assert.ok(payload.includes(project),project+' project missing from multipart payload');
    assert.ok(payload.includes('Synthetic '+project+' activity'),project+' title missing from payload');
    assert.ok(payload.includes('kind'),project+' activity kind missing from payload');
    await page.close();
  }

  // Public project feeds: mock approved, pending, rejected and completed records.
  // This validates frontend visibility rules only; it does not execute the Edge Function.
  {
    const page=await newMockedPage();
    const projects=['Animal Welfare','English Speaking Classes','Social Welfare'];
    const publicAppeals=[];
    for(const [index,project] of projects.entries()){
      publicAppeals.push({id:'approved-'+index,publication:'published',project,support_category:project,appeal_kind:project,title:'Synthetic approved '+project+' case',case_code:'VF-APPROVED-'+index,location:'Test City',status:'Approved',target_amount:100,photo_url:'https://example.test/approved-active-photo.png',photo_is_illustrative:false,completed:false,support_completed:false,updates:[{note:'Synthetic public progress note.',created_at:'2026-12-23T10:00:00Z'}]});
      publicAppeals.push({id:'pending-'+index,publication:'pending_review',project,support_category:project,appeal_kind:project,title:'Synthetic pending '+project+' case',case_code:'VF-PENDING-'+index,completed:false,support_completed:false});
      publicAppeals.push({id:'rejected-'+index,publication:'rejected',project,support_category:project,appeal_kind:project,title:'Synthetic rejected '+project+' case',case_code:'VF-REJECTED-'+index,completed:false,support_completed:false});
      publicAppeals.push({id:'completed-'+index,publication:'archived',project,support_category:project,appeal_kind:project,title:'Synthetic completed '+project+' case',case_code:'VF-COMPLETED-'+index,status:'Completed',completed:true,support_completed:true,description:'Synthetic public summary.',outcome:'Synthetic verified outcome.',photo_url:'https://example.test/synthetic-approved-photo-'+index+'.png',photo_is_illustrative:false,completed_amount:100,updates:[{note:'Synthetic completed progress update.',created_at:'2026-12-23T11:00:00Z'}]});
    }
    await page.route('https://isijlklxfdqhrlpjxadj.supabase.co/functions/v1/veganfarm-public-applications',async route=>{
      await route.fulfill({status:200,headers:cors,body:JSON.stringify({ok:true,appeals:publicAppeals,donations:[],totals:{}})});
    });
    for(const project of projects){
      const routeName=project==='Animal Welfare'?'animal-welfare-appeals':project==='English Speaking Classes'?'aashram-education-appeals':'social-welfare-appeals';
      await page.goto(new URL('#'+routeName,base).toString(),{waitUntil:'domcontentloaded'});
      await page.getByText('Synthetic approved '+project+' case',{exact:true}).waitFor({state:'visible',timeout:10000});
      const body=await page.locator('#app').innerText();
      assert.ok(body.includes('VF-APPROVED-'+projects.indexOf(project)));
      assert.ok(!body.includes('VF-PENDING-'+projects.indexOf(project)),'Pending case must not render in '+project);
      assert.ok(!body.includes('VF-REJECTED-'+projects.indexOf(project)),'Rejected case must not render in '+project);
      assert.ok(!body.includes('VF-COMPLETED-'+projects.indexOf(project)),'Completed case must leave active appeal feed for '+project);
      assert.ok(body.includes('Synthetic public progress note.'),'Approved public progress update missing from '+project);
      assert.equal(await page.locator('#app .vf-lx-project-case-feed img[alt*="approved case photograph"]').count(),1,'Approved case photo missing from '+project+' appeal feed');
    }
    await page.goto(new URL('#impact',base).toString(),{waitUntil:'domcontentloaded'});
    await page.getByText('Synthetic verified outcome.',{exact:false}).first().waitFor({state:'visible',timeout:10000});
    const impact=await page.locator('#vf-impact-live').innerText();
    for(let i=0;i<projects.length;i++){
      assert.ok(impact.includes('VF-COMPLETED-'+i),'Completed '+projects[i]+' case missing from Impact');
      assert.ok(impact.includes(projects[i]),'Project label missing from Impact');
      assert.ok(impact.includes('Synthetic completed progress update.'),'Completed progress update missing from Impact');
    }
    assert.ok(!impact.includes('VF-APPROVED-'),'Active approved cases must not appear in Impact');
    assert.ok(!impact.includes('VF-PENDING-'),'Pending cases must not appear in Impact');
    assert.ok(!impact.includes('VF-REJECTED-'),'Rejected cases must not appear in Impact');
    assert.ok(await page.locator('#vf-impact-live img[alt*="approved case photograph"]').count()>=3,'Approved completed photos must render in Impact');
    await page.close();
  }

  // Mocked pending -> approved -> progress -> completed lifecycle with automatic polling.
  {
    const page=await newMockedPage();
    await page.clock.install();
    let lifecycle='pending';
    const caseCode='VF-LIFECYCLE-SYNTH';
    await page.route('https://isijlklxfdqhrlpjxadj.supabase.co/functions/v1/veganfarm-public-applications',async route=>{
      let row={id:'synthetic-lifecycle',publication:'pending_review',project:'Social Welfare',support_category:'Social Welfare',appeal_kind:'Social Welfare',title:'Synthetic lifecycle case',case_code:caseCode,status:'Awaiting review',completed:false,support_completed:false};
      if(lifecycle==='approved')row={...row,publication:'published',status:'Approved'};
      if(lifecycle==='progress')row={...row,publication:'published',status:'Approved',updates:[{note:'Synthetic progress update recorded.',created_at:'2026-12-23T12:00:00Z'}]};
      if(lifecycle==='completed')row={...row,publication:'archived',status:'Completed',completed:true,support_completed:true,outcome:'Synthetic verified completion outcome.',description:'Synthetic completed case summary.',photo_url:'https://example.test/lifecycle-approved-photo.png',photo_is_illustrative:false,completed_amount:100,updates:[{note:'Synthetic progress update recorded.',created_at:'2026-12-23T12:00:00Z'}]};
      await route.fulfill({status:200,headers:cors,body:JSON.stringify({ok:true,appeals:[row],donations:[],totals:{}})});
    });
    await page.goto(new URL('#social-welfare-appeals',base).toString(),{waitUntil:'domcontentloaded'});
    await page.clock.fastForward(120);
    assert.ok(!(await page.locator('#vf-lx-social-cases').innerText()).includes(caseCode),'Pending case must remain hidden');
    lifecycle='approved';
    await page.clock.fastForward(15000);
    await page.getByText('Synthetic lifecycle case',{exact:true}).waitFor({state:'visible',timeout:10000});
    lifecycle='progress';
    await page.clock.fastForward(15000);
    await page.getByText('Synthetic progress update recorded.',{exact:false}).waitFor({state:'visible',timeout:10000});
    lifecycle='completed';
    await page.clock.fastForward(15000);
    await page.waitForFunction(code=>!(document.getElementById('vf-lx-social-cases')?.innerText||'').includes(code),caseCode,{timeout:10000});
    await page.evaluate(()=>{location.hash='#impact';});
    await page.clock.fastForward(120);
    await page.getByText('Synthetic verified completion outcome.',{exact:false}).waitFor({state:'visible',timeout:10000});
    const lifecycleImpact=await page.locator('#vf-impact-live').innerText();
    assert.ok(lifecycleImpact.includes(caseCode),'Completed case must appear in Impact after automatic refresh');
    assert.ok(lifecycleImpact.includes('Synthetic verified completion outcome.'),'Impact must include verified outcome');
    await page.close();
  }

  console.log(JSON.stringify({
    passed:true,
    checks:['volunteer database submission (mock)','contact database submission (mock)','donation screenshot upload (mock)','pending donation insert (mock)','80/20 allocation preview and submission (mock)','Animal Welfare, English Speaking Classes and Social Welfare case submission payloads (mock)','approved active appeal visibility and completed-only Impact rendering (mock)','pending-to-completed lifecycle with 15-second automatic polling (mock)'],
    realDatabaseWrites:0,
    captured:{volunteer:true,contact:true,donation:true,screenshotUpload:true,projectCases:captured.projectCases.length===3}
  },null,2));
}catch(error){
  console.error('Public form smoke test failed:',error);
  console.error(JSON.stringify({
    volunteer:!!captured.volunteer,
    contact:!!captured.contact,
    donation:!!captured.donation,
    screenshotUpload:!!captured.screenshotUpload,
    projectCases:captured.projectCases.length
  },null,2));
  process.exitCode=1;
}finally{
  await browser.close();
}
