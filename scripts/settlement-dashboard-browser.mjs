import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';

const browser = await chromium.launch();
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/__settlement_test.html', route => route.fulfill({
    status: 200, contentType: 'text/html',
    body: '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="app"></div></body></html>'
  }));
  await page.goto('http://127.0.0.1:4173/__settlement_test.html');
  await page.evaluate(() => {
    const expenseApproved = { id:'70000000-0000-0000-0000-000000000036', amount:100, status:'approved', description:'Synthetic approved expense', category:'Animal Welfare', created_at:'2026-12-24T10:00:00Z' };
    const expenseProcessing = { id:'70000000-0000-0000-0000-000000000037', amount:200, status:'processing', description:'Synthetic processing expense', category:'Animal Welfare', created_at:'2026-12-24T10:00:00Z' };
    const expenseFailed = { id:'70000000-0000-0000-0000-000000000038', amount:50, status:'failed', description:'Synthetic failed expense', category:'Animal Welfare', created_at:'2026-12-24T10:00:00Z' };
    window.__mockData = {
      expenses:[expenseApproved,expenseProcessing,expenseFailed], donations:[], cases:[], volunteers:[], messages:[], stories:[], team:[], audit:[],
      settlement_dashboard:{
        snapshot_at:'2026-12-24T10:00:00Z', donations_received:1000, donations_verified:900, funds_allocated:720,
        expenses_approved:350, expenses_paid:100, remaining_available_balance:370,
        approved_unpaid:[expenseApproved], processing:[expenseProcessing], failed:[expenseFailed],
        settlements:[
          {attempt:{id:'80000000-0000-0000-0000-000000000037',expense_id:expenseProcessing.id,attempt_no:1,status:'processing',evidence_path:null,evidence_sha256:null,created_at:'2026-12-24T10:00:00Z'},events:[]},
          {attempt:{id:'80000000-0000-0000-0000-000000000038',expense_id:expenseFailed.id,attempt_no:1,status:'failed',failure_reason:'Synthetic bank decline',created_at:'2026-12-24T09:00:00Z'},events:[{event_type:'failed',event_detail:{reason:'Synthetic bank decline'},actor_session_hash:'a'.repeat(64),created_at:'2026-12-24T09:01:00Z'}]}
        ]
      }
    };
    window.__mockCalls=[];
    window.vfSupabase={functions:{invoke:async(name,options)=>{
      const body=options.body;
      const action=body instanceof FormData?body.get('action'):body.action;
      window.__mockCalls.push(action);
      if(action==='verify')return {data:{ok:true,token:'a'.repeat(64)}};
      if(action==='load')return {data:{ok:true,data:window.__mockData}};
      if(action==='settlement_upload'){
        const id=body.get('settlement_id');
        const h=window.__mockData.settlement_dashboard.settlements.find(x=>x.attempt.id===id);
        h.attempt.evidence_path='synthetic/private/evidence.pdf';h.attempt.evidence_sha256='b'.repeat(64);
        return {data:{ok:true,settlement:h.attempt}};
      }
      if(action==='settlement_verify'){
        const id=body.settlement_id;
        const h=window.__mockData.settlement_dashboard.settlements.find(x=>x.attempt.id===id);
        h.attempt.status='paid';h.attempt.payout_reference=body.payout_reference;h.attempt.verified_by_role='founder';h.attempt.verified_at='2026-12-24T10:30:00Z';
        window.__mockData.settlement_dashboard.processing=[];
        window.__mockData.settlement_dashboard.expenses_paid=300;
        window.__mockData.settlement_dashboard.expenses_approved=350;
        window.__mockData.expenses.find(x=>x.id===h.attempt.expense_id).status='paid';
        h.events.push({event_type:'settled',actor_session_hash:'a'.repeat(64),created_at:'2026-12-24T10:30:00Z'});
        return {data:{ok:true,settlement:h.attempt}};
      }
      if(action==='settlement_fail'){
        const id=body.settlement_id;
        const h=window.__mockData.settlement_dashboard.settlements.find(x=>x.attempt.id===id);
        h.attempt.status='failed';h.attempt.failure_reason=body.reason;
        window.__mockData.settlement_dashboard.processing=[];
        window.__mockData.settlement_dashboard.failed.push(window.__mockData.expenses.find(x=>x.id===h.attempt.expense_id));
        h.events.push({event_type:'failed',event_detail:{reason:body.reason},actor_session_hash:'a'.repeat(64),created_at:'2026-12-24T10:40:00Z'});
        return {data:{ok:true,settlement:h.attempt}};
      }
      if(action==='settlement_start'){
        const id=body.id;
        const expense=window.__mockData.expenses.find(x=>x.id===id);
        expense.status='processing';
        window.__mockData.settlement_dashboard.approved_unpaid=window.__mockData.settlement_dashboard.approved_unpaid.filter(x=>x.id!==id);
        window.__mockData.settlement_dashboard.failed=window.__mockData.settlement_dashboard.failed.filter(x=>x.id!==id);
        window.__mockData.settlement_dashboard.processing.push(expense);
        const attempt={id:'80000000-0000-0000-0000-000000000039',expense_id:id,attempt_no:2,status:'processing',evidence_path:null,evidence_sha256:null,created_at:'2026-12-24T10:45:00Z'};
        window.__mockData.settlement_dashboard.settlements.unshift({attempt,events:[]});
        return {data:{ok:true,settlement:attempt}};
      }
      if(action==='document_url')return {data:{ok:true,url:'https://example.invalid/signed-evidence'}};
      if(action==='logout')return {data:{ok:true}};
      return {data:{ok:true}};
    }}};
    location.hash='#admin-expenses';
  });
  await page.addStyleTag({ path: 'preview-build/assets/veganfarm-founder-admin.css' });
  await page.addScriptTag({ path: 'preview-build/assets/veganfarm-founder-admin.js' });
  await page.locator('#vf-admin-pin').fill('synthetic-only');
  await page.locator('#vf-admin-login-form button[type="submit"]').click();
  await page.getByText('Approved but unpaid').waitFor();
  for(const label of ['Donations received','Donations verified','Funds allocated','Expenses approved','Expenses paid','Remaining available']) {
    if(!await page.getByText(label,{exact:false}).count())throw new Error('Missing authoritative dashboard figure: '+label);
  }
  if(!await page.getByText('Synthetic bank decline').count())throw new Error('Failed payment reason is not visible');
  await page.evaluate(()=>location.hash='#admin-finance');
  await page.waitForTimeout(150);
  await page.getByText('Financial position').waitFor();
  for(const value of ['₹1,000','₹720','₹370','₹350','₹100'])if(!await page.getByText(value,{exact:false}).count())throw new Error('Financial command centre missing backend snapshot value '+value);
  await page.screenshot({path:'preview-evidence/financial-command-centre-desktop.png',fullPage:true,animations:'disabled'});
  await page.setViewportSize({width:390,height:844});
  const financeMobile=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth}));
  if(financeMobile.scrollWidth>financeMobile.width+1)throw new Error('Financial command centre mobile overflow '+JSON.stringify(financeMobile));
  await page.screenshot({path:'preview-evidence/financial-command-centre-mobile.png',fullPage:true,animations:'disabled'});
  await page.setViewportSize({width:1440,height:1000});
  await page.evaluate(()=>location.hash='#admin-expenses');
  await page.waitForTimeout(150);
  await page.getByText('Approved but unpaid').waitFor();
  if(!await page.locator('form[data-vf-settlement-upload] input[type=file]').count())throw new Error('Evidence upload control missing');
  if(!await page.locator('[data-vf-action="settlement-fail"]').count())throw new Error('Failure action must be available before evidence upload');

  // Upload evidence and verify an actual synthetic settlement in the UI state machine.
  await page.locator('form[data-vf-settlement-upload] input[type=file]').setInputFiles({
    name:'synthetic-bank-proof.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.7 synthetic proof')
  });
  page.once('dialog', dialog => dialog.accept());
  await page.locator('form[data-vf-settlement-upload] button[type=submit]').click();
  await page.getByText('Verify settlement and mark paid').waitFor();
  await page.locator('input[id^="vf-payout-reference-"]').fill('SYNTHETIC-UI-REF');
  page.once('dialog', dialog => dialog.accept());
  await page.locator('[data-vf-action="settlement-verify"]').click();
  await page.getByText('Verified by founder session').waitFor();
  if(!await page.getByText('SYNTHETIC-UI-REF').count())throw new Error('Verified payout reference missing from settlement history');

  // Start a new attempt from an approved expense and record failure without evidence.
  await page.getByText('Start settlement processing').first().click();
  await page.locator('[data-vf-action="settlement-fail"]').first().waitFor();
  page.once('dialog', dialog => dialog.accept('Synthetic payment declined'));
  await page.locator('[data-vf-action="settlement-fail"]').first().click();
  await page.getByText('Synthetic payment declined').waitFor();

  await page.setViewportSize({width:390,height:844});
  const mobile=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,overflow:[...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&(r.left< -1||r.right>innerWidth+1)}).slice(0,12).map(e=>({tag:e.tagName,id:e.id,cls:typeof e.className==='string'?e.className:'',left:Math.round(e.getBoundingClientRect().left),right:Math.round(e.getBoundingClientRect().right),width:Math.round(e.getBoundingClientRect().width)}))}));
  if(mobile.scrollWidth>mobile.width+1)throw new Error('Founder settlement dashboard overflows at mobile width: '+JSON.stringify(mobile));
  await page.setViewportSize({width:1440,height:1000});
  const desktop=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth}));
  if(desktop.scrollWidth>desktop.width+1)throw new Error('Founder settlement dashboard overflows at desktop width');
  const calls=await page.evaluate(()=>window.__mockCalls);
  if(!calls.includes('settlement_upload')||!calls.includes('settlement_verify'))throw new Error('Settlement dashboard did not call upload and verify actions');
  if(errors.length)throw new Error(errors.join('; '));
  console.log('Founder settlement dashboard browser assertions passed at 390px and 1440px',JSON.stringify({calls,mobile,desktop}));
} finally {
  await browser.close();
}
