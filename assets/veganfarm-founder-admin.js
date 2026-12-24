/* VEGANFARM Founder Console — server-verified access, live Supabase records only. */
(function(){
'use strict';
var sb=window.vfSupabase,app=document.getElementById('app');
if(!app||!sb)return;
var KEY='vf_founder_session_v1',data=null,active='admin',busy=false,idleTimer=null,featureData={adoptions:[],grants:[]},featureLoadError='',dataLoadedAt=0,featureLoadedAt=0;
// Never restore Founder access from browser storage: every fresh page load requires the private code.
try{sessionStorage.removeItem(KEY);}catch(e){}
var esc=function(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
var money=function(v){return '₹'+(Number(v)||0).toLocaleString('en-IN',{maximumFractionDigits:2})};
var getToken=function(){try{return sessionStorage.getItem(KEY)||''}catch(e){return ''}};
var setToken=function(v){try{if(v)sessionStorage.setItem(KEY,v);else sessionStorage.removeItem(KEY)}catch(e){}};
function armIdleLock(){if(idleTimer)clearTimeout(idleTimer);if(!getToken())return;idleTimer=setTimeout(function(){logout();alert('Founder dashboard locked after 5 minutes of inactivity. Enter your code to continue.');},5*60*1000);}
['pointerdown','keydown','touchstart','mousemove'].forEach(function(eventName){document.addEventListener(eventName,function(){if(getToken())armIdleLock();},{passive:true});});
var errorText=async function(e){try{var r=e&&e.context;if(r&&r.clone){var j=await r.clone().json();if(j&&j.error)return j.error}}catch(x){}return e&&e.message||'Request failed. Try again.'};
async function api(action,extra){
 var body=Object.assign({action:action,token:getToken()},extra||{});
 var r=await sb.functions.invoke('veganfarm-founder-admin',{body:body});
 if(r.error)throw new Error(await errorText(r.error));
 if(!r.data||r.data.ok!==true)throw new Error(r.data&&r.data.error||'Founder request failed.');
 return r.data;
}
async function apiForm(action,extra,file){
 var form=new FormData();form.append('action',action);form.append('token',getToken());
 Object.keys(extra||{}).forEach(function(k){form.append(k,String(extra[k]));});
 form.append('evidence',file,file.name);
 var r=await sb.functions.invoke('veganfarm-founder-admin',{body:form});
 if(r.error)throw new Error(await errorText(r.error));
 if(!r.data||r.data.ok!==true)throw new Error(r.data&&r.data.error||'Founder request failed.');
 return r.data;
}
async function featureApi(action,extra){var r=await sb.functions.invoke('veganfarm-public-applications',{body:Object.assign({action:action,token:getToken()},extra||{})});if(r.error)throw new Error(await errorText(r.error));if(!r.data||r.data.ok!==true)throw new Error(r.data&&r.data.error||'Application review request failed.');return r.data;}
function login(){
 app.innerHTML='<section class="vf-admin-login"><div class="vf-admin-login-card"><div class="vf-admin-mark">VF</div><span class="vf-admin-kicker">SECURE ADMINISTRATOR ACCESS</span><h1>Administrator Login</h1><p>Sign in with your secure password to open the VEGANFARM administration dashboard.</p><form id="vf-admin-login-form"><label for="vf-admin-pin">Password</label><input id="vf-admin-pin" name="pin" type="password" autocomplete="current-password" required maxlength="100" placeholder="Enter your password"><p id="vf-admin-login-error" role="status" aria-live="polite"></p><button class="vf-admin-primary" type="submit">Sign in</button></form><small>Server-verified access · temporary secure session · private records</small></div></section>';
 document.getElementById('vf-admin-login-form').addEventListener('submit',async function(e){
  e.preventDefault();if(busy)return;busy=true;var btn=this.querySelector('button'),err=document.getElementById('vf-admin-login-error'),pin=this.elements.pin.value;
  btn.disabled=true;btn.textContent='Verifying securely…';err.textContent='';
  try{var r=await sb.functions.invoke('veganfarm-founder-admin',{body:{action:'verify',pin:pin}});if(r.error)throw new Error(await errorText(r.error));if(!r.data||!r.data.ok||!r.data.token)throw new Error(r.data&&r.data.error||'Access denied.');setToken(r.data.token);err.classList.add('is-loading');err.textContent='Access verified. Opening your dashboard…';this.reset();busy=false;await refresh();}
  catch(x){err.textContent=await errorText(x);btn.disabled=false;btn.textContent='Unlock administration';}
  finally{busy=false;}
 });
}
var nav=[['admin','Overview'],['admin-cases','Rescue appeals'],['admin-adoptions','Adoption cases'],['admin-grants','Fund Grant applications'],['admin-donations','Donations'],['admin-finance','Financial command centre'],['admin-expenses','Payment settlement centre'],['admin-volunteers','Volunteers'],['admin-messages','Messages'],['admin-stories','Stories & updates'],['admin-team','Team accounts'],['admin-settings','Website settings'],['admin-security','Security'],['admin-audit','Audit history']];
function shell(route,content){
 app.innerHTML='<div class="vf-admin-shell"><aside class="vf-admin-sidebar"><a class="vf-admin-brand" href="#admin"><span>VF</span><div><b>VEGANFARM</b><small>FOUNDER WORKSPACE</small></div></a><nav>'+nav.map(function(n){return '<a href="#'+n[0]+'" class="'+(route===n[0]?'active':'')+'">'+esc(n[1])+'</a>'}).join('')+'</nav><button class="vf-admin-logout" id="vf-admin-logout">Lock dashboard</button></aside><main class="vf-admin-main"><header class="vf-admin-top"><div><span>VEGANFARM · PRIVATE ADMINISTRATION</span><h1>'+esc(nav.find(function(n){return n[0]===route})?.[1]||'Overview')+'</h1></div><button class="vf-admin-refresh" id="vf-admin-refresh">Refresh data</button></header>'+content+'</main></div>';
 document.getElementById('vf-admin-logout').onclick=logout;
 document.getElementById('vf-admin-refresh').onclick=function(){refresh(true);};
 app.querySelectorAll('[data-vf-action]').forEach(function(el){el.addEventListener('click',handleAction)});
 app.querySelectorAll('[data-vf-doc-kind]').forEach(function(el){el.addEventListener('click',openDocument)});
 app.querySelectorAll('form[data-vf-form]').forEach(function(el){el.addEventListener('submit',handleForm)});
 app.querySelectorAll('form[data-vf-settlement-upload]').forEach(function(el){el.addEventListener('submit',handleSettlementUpload)});
 armIdleLock();
}
function stat(label,value,sub){return '<article class="vf-admin-stat"><small>'+esc(label)+'</small><strong>'+esc(value)+'</strong><span>'+esc(sub||'Live database record')+'</span></article>'}
function overview(){
 var d=data||{},cases=d.cases||[],dons=d.donations||[],expenses=d.expenses||[];
 var pendingCases=cases.filter(x=>['pending_review','draft'].includes(x.publication)).length;
 var pendingDon=dons.filter(x=>x.status==='pending').length;
 var pendingExp=expenses.filter(x=>x.status==='pending').length;
 var verified=dons.filter(x=>x.status==='verified').reduce((a,x)=>a+Number(x.gross_amount==null?x.amount:x.gross_amount),0);
 var pendingVolunteers=(d.volunteers||[]).filter(x=>x.status==='new').length;
 var finance=d.settlement_dashboard||{},financeReady=!!finance.snapshot_at;
 var settlementPending=(finance.approved_unpaid||[]).length,settlementProcessing=(finance.processing||[]).length,settlementFailed=(finance.failed||[]).length;
 var settlementHistory=(finance.settlements||[]).slice(0,4);
 var financeCommand='<section class="vf-admin-panel vf-admin-finance-command"><div class="vf-admin-panel-head"><div><small>AUTHORITATIVE FINANCIAL SNAPSHOT</small><h2>Financial command centre</h2><p class="vf-admin-muted">'+(financeReady?'Last database snapshot · '+esc(finance.snapshot_at):'Live financial snapshot unavailable — refresh or inspect the settlement service')+'</p></div><a class="vf-admin-primary-link" href="#admin-finance">Open financial command centre →</a></div><div class="vf-admin-stats">'+stat('Donations received',financeReady?money(finance.donations_received):'Unavailable','Backend-reported received total')+stat('Verified donations',financeReady?String(Number(finance.donations_verified)||0):'Unavailable','Verified record count')+stat('Available balance',financeReady?money(finance.remaining_available_balance):'Unavailable','Verified allocation less commitments')+stat('Expenses approved',financeReady?money(finance.expenses_approved):'Unavailable','Approved + processing + paid')+stat('Expenses paid',financeReady?money(finance.expenses_paid):'Unavailable','Evidence-backed settled total')+stat('Pending settlements',financeReady?String(settlementPending+settlementProcessing):'Unavailable','Approved unpaid + processing')+stat('Failed payments',financeReady?String(settlementFailed):'Unavailable','Requires Founder review')+'</div><div class="vf-admin-finance-links"><a href="#admin-donations">Review donations</a><a href="#admin-expenses">Payment settlement centre</a><a href="#admin-audit">Financial audit history</a></div>'+(settlementHistory.length?'<div class="vf-admin-finance-recent"><h3>Recent settlement activity</h3>'+settlementHistory.map(function(h){var a=h.attempt||{};return '<div><span class="vf-admin-status '+esc(a.status||'')+'">'+esc(a.status||'unknown')+'</span><b>'+esc(a.payout_reference||('Expense '+String(a.expense_id||'').slice(0,8)))+'</b><small>'+esc(a.updated_at||a.created_at||'')+'</small></div>';}).join('')+'</div>':'<p class="vf-admin-muted">No settlement history returned in this snapshot.</p>')+'</section>';
 var months=new Map(),projects=new Map(),caseFunding=new Map();
 function bucket(map,key){
  key=String(key||'Unassigned');
  if(!map.has(key))map.set(key,{gross:0,project:0,operating:0,expenseRecords:0,approvedExpenseRecords:0,expenses:0});
  return map.get(key);
 }
 function monthKey(value){return String(value||'').slice(0,7)||'Unknown date';}
 var caseLabels=new Map(cases.map(function(c){return [c.id,c.case_code||c.animal_name||c.id]}));
 dons.filter(x=>x.status==='verified').forEach(function(x){
  var gross=Number(x.gross_amount==null?x.amount:x.gross_amount),project=Number(x.amount||0),operating=Number(x.operating_allocation||0);
  var m=bucket(months,monthKey(x.verified_at||x.created_at));m.gross+=gross;m.project+=project;m.operating+=operating;
  var p=bucket(projects,x.category||'Unassigned');p.gross+=gross;p.project+=project;p.operating+=operating;
  var caseKey=x.case_id?(caseLabels.get(x.case_id)||x.case_id):(x.target_label||'General / unlinked');
  var cf=bucket(caseFunding,caseKey);cf.gross+=gross;cf.project+=project;cf.operating+=operating;
 });
 expenses.forEach(function(x){
  var m=bucket(months,monthKey(x.expense_date||x.created_at));m.expenseRecords++;
  var projectKey=x.project||'Unassigned',p=bucket(projects,projectKey);p.expenseRecords++;
  var caseKey=x.case_id?(caseLabels.get(x.case_id)||x.case_id):'Unlinked / general expenses';
  var cf=bucket(caseFunding,caseKey);cf.expenseRecords++;
  if(x.status==='approved'){
   var amount=Number(x.amount||0);m.approvedExpenseRecords++;m.expenses+=amount;
   p.approvedExpenseRecords++;p.expenses+=amount;
   cf.approvedExpenseRecords++;cf.expenses+=amount;
  }
 });
 function summaryRows(map,keyName){
  return Array.from(map.entries()).sort((a,b)=>b[0].localeCompare(a[0])).map(function(entry){
   var v=entry[1],o={};o[keyName]=entry[0];o.gross_received=money(v.gross);o.project_allocation=money(v.project);o.operating_allocation=money(v.operating);o.expense_records=String(v.expenseRecords)+' (approved: '+v.approvedExpenseRecords+')';o.approved_expenses=money(v.expenses);return o;
  });
 }
 var financeNote='<p class="vf-admin-muted">Verified donations only. Gross receipts use gross_amount when present; legacy records without split fields use their recorded amount. Project allocations and operating allocations follow the recorded donation fields. Expenses are included in totals only when approved. These are database records, not audited accounts; expenses not entered in this database are not represented.</p>';
 var monthlyHtml='<section class="vf-admin-panel"><div class="vf-admin-panel-head"><div><small>FINANCIAL TRANSPARENCY</small><h2>Monthly financial summary</h2></div></div>'+genericTable('Monthly summary',summaryRows(months,'month'),['Month','Gross received','Project allocation','Operating allocation','Expense records','Approved expenses'])+financeNote+'</section>';
 var projectHtml='<section class="vf-admin-panel"><div class="vf-admin-panel-head"><div><small>PROJECT ALLOCATION</small><h2>Project-wise income and expenses</h2></div></div>'+genericTable('Project summary',summaryRows(projects,'project'),['Project','Gross received','Project allocation','Operating allocation','Expense records','Approved expenses'])+financeNote+'</section>';
 var caseHtml='<section class="vf-admin-panel"><div class="vf-admin-panel-head"><div><small>CASE TRANSPARENCY</small><h2>Case / target-wise treatment funding</h2></div></div>'+genericTable('Case funding',summaryRows(caseFunding,'case'),['Case','Gross received','Project allocation','Operating allocation','Expense records','Approved expenses'])+financeNote+'</section>';
 return '<section class="vf-admin-welcome"><div><span class="vf-admin-welcome-kicker">FOUNDER CONTROL CENTRE</span><h2>Your movement, in focus.</h2><p>Review rescue work, contributions and operations from one secure workspace.</p></div><div class="vf-admin-session-pill"><i></i> Secure session active</div></section>'+
 '<section class="vf-admin-stats">'+stat('Total case records',cases.length,'All submitted and published cases')+stat('Awaiting case review',pendingCases,'Not visible publicly')+stat('Payments awaiting review',pendingDon,'Not counted as verified')+stat('Verified donations received',money(verified),'Gross received; legacy records use recorded amount')+stat('Expenses awaiting review',pendingExp,'Pending approval')+stat('Volunteer applications',pendingVolunteers,'Awaiting first review')+'</section>'+
 '<section class="vf-admin-panel vf-admin-action-panel"><div class="vf-admin-panel-head"><div><small>FOUNDER ACTION CENTRE</small><h2>Items requiring your review</h2></div><span class="vf-admin-panel-count">'+(pendingCases+pendingDon+pendingExp+pendingVolunteers)+' items to review</span></div><div class="vf-admin-quick">'+[['admin-cases',pendingCases,'Review rescue cases','CASE REVIEW'],['admin-donations',pendingDon,'Verify donations','PAYMENTS'],['admin-expenses',pendingExp,'Approve expenses','FINANCE'],['admin-volunteers',pendingVolunteers,'Review volunteers','COMMUNITY']].map(x=>'<a href="#'+x[0]+'"><small>'+x[3]+'</small><strong>'+x[1]+'</strong><span>'+x[2]+' <b>→</b></span></a>').join('')+'</div></section>'+
 financeCommand+monthlyHtml+projectHtml+caseHtml+
 '<section class="vf-admin-bottom-note"><span class="vf-admin-note-icon">i</span><p><b>Private founder workspace</b><br>This dashboard displays live database records. Unpublished cases, rescuer contact information and supporting documents remain restricted. Public visibility changes only after Founder approval.</p></section>';
}
function overviewFinancePage(){
 var d=data&&data.settlement_dashboard||{},ready=!!d.snapshot_at;
 var rows=(d.settlements||[]).slice(0,12);
 return '<section class="vf-admin-welcome"><div><span class="vf-admin-welcome-kicker">FINANCIAL COMMAND CENTRE</span><h2>Every contribution. Every commitment. Accounted for.</h2><p>Financial figures are supplied by the authorized Founder backend snapshot. This view never infers bank balances or treats approval as payment.</p></div><div class="vf-admin-session-pill"><i></i> Founder-only workspace</div></section>'+
 '<section class="vf-admin-panel vf-admin-finance-command"><div class="vf-admin-panel-head"><div><small>'+(ready?'DATABASE SNAPSHOT':'DATA UNAVAILABLE')+'</small><h2>'+(ready?'Financial position':'Financial data could not be loaded')+'</h2><p class="vf-admin-muted">'+(ready?'Snapshot time · '+esc(d.snapshot_at):'Do not treat unavailable figures as zero. Refresh data or inspect the backend connection.')+'</p></div><a class="vf-admin-primary-link" href="#admin-expenses">Open payment settlement centre →</a></div><div class="vf-admin-stats">'+stat('Donations received',ready?money(d.donations_received):'Unavailable','Backend-reported total')+stat('Verified donations',ready?String(Number(d.donations_verified)||0):'Unavailable','Verified donation count')+stat('Funds allocated',ready?money(d.funds_allocated):'Unavailable','Recorded project allocation')+stat('Expenses approved',ready?money(d.expenses_approved):'Unavailable','Approved, processing and paid')+stat('Expenses paid',ready?money(d.expenses_paid):'Unavailable','Evidence-backed settlement only')+stat('Remaining available balance',ready?money(d.remaining_available_balance):'Unavailable','After committed expense obligations')+stat('Approved but unpaid',ready?String((d.approved_unpaid||[]).length):'Unavailable','Awaiting settlement start')+stat('Processing payments',ready?String((d.processing||[]).length):'Unavailable','Evidence and reference required')+stat('Failed payments',ready?String((d.failed||[]).length):'Unavailable','Retry requires a new attempt')+'</div><div class="vf-admin-finance-links"><a href="#admin-donations">Donation verification queue</a><a href="#admin-expenses">Approved, processing and failed expenses</a><a href="#admin-audit">Audit history</a></div></section>'+
 '<section class="vf-admin-panel"><div class="vf-admin-panel-head"><div><small>RECENT PAYOUT ACTIVITY</small><h2>Settlement history</h2></div></div>'+(rows.length?rows.map(function(h){var a=h.attempt||{};return '<article class="vf-admin-record"><div class="vf-admin-record-head"><div><small>'+esc(a.created_at||'')+' · Attempt '+esc(a.attempt_no||'')+'</small><h3>'+esc(a.payout_reference||'Reference pending')+'</h3><p>Expense '+esc(a.expense_id||'')+' · '+esc(a.status||'')+'</p></div><span class="vf-admin-status '+esc(a.status||'')+'">'+esc(a.status||'')+'</span></div></article>';}).join(''):'<p class="vf-admin-empty">No settlement history returned.</p>')+'</section>';
}
function docsFor(id){return (data.documents||[]).filter(x=>x.case_id===id)}
function caseCards(){
 var rows=data.cases||[];
 if(!rows.length)return '<p class="vf-admin-empty">No case submissions found.</p>';
 return '<div class="vf-admin-record-list">'+rows.map(function(c){
  var p=(data.case_private||[]).find(x=>x.case_id===c.id)||{},docs=docsFor(c.id);
  var docHtml=docs.map(x=>'<button type="button" class="secondary" data-vf-doc-kind="case_document" data-vf-doc-id="'+esc(x.id)+'">'+esc(x.document_type||'Supporting file')+' · Open securely ↗</button>').join('');
  var photo=c.photo_path?'<button type="button" class="secondary" data-vf-doc-kind="case_photo" data-vf-doc-id="'+esc(c.id)+'">Open case photograph ↗</button>':'';
  return '<article class="vf-admin-record"><div class="vf-admin-record-head"><div><small>'+esc(c.case_code||c.id)+' · '+esc(c.kind||'Treatment')+'</small><h3>'+esc(c.animal_name||'Unnamed animal')+' <span>'+esc(c.animal_type||'')+'</span></h3><p>'+esc(c.location||'Location not provided')+' · '+esc(c.created_at||'')+'</p></div><span class="vf-admin-status '+esc(c.publication||'pending')+'">'+esc(c.publication_status||c.publication||'pending_review')+'</span></div><div class="vf-admin-case-body">'+photo+'<div><p>'+esc(c.description||'No description')+'</p><p><b>Hospital / condition:</b> '+esc(c.hospital||'—')+' · '+esc(c.medical_condition||c.condition||'—')+'</p><p><b>Treatment / food:</b> '+esc(c.treatment_required||c.treatment||c.extra?.food_type||'—')+'</p><p><b>Submitted by:</b> '+esc(p.finder_name||'—')+' · '+esc(p.finder_phone||'—')+'</p><p><b>Estimate:</b> '+money(c.target_amount||c.fundraising_target||c.extra?.est||0)+'</p><div class="vf-admin-docs">'+(docHtml||'<span>No supporting documents uploaded</span>')+'</div></div></div><div class="vf-admin-case-controls"><label>Choose Project<select id="project-'+esc(c.id)+'"><option value="">Unclassified — review required</option>'+['animal_welfare','education','social_welfare'].map(function(p){return '<option value="'+p+'" '+(c.project_id===p?'selected':'')+'>'+({animal_welfare:'Animal Welfare',education:'Education',social_welfare:'Social Welfare'}[p])+'</option>'}).join('')+'</select></label><label>Fundraising target (₹)<input type="number" min="0" step="0.01" id="target-'+esc(c.id)+'" value="'+esc(c.target_amount||c.fundraising_target||'')+'"></label><label>Case status<select id="status-'+esc(c.id)+'">'+['Awaiting treatment','Under treatment','Recovery','Completed','Recovered','Closed'].map(function(v){return '<option value="'+esc(v)+'" '+(String(c.status||'Awaiting treatment').toLowerCase()===v.toLowerCase()?'selected':'')+'>'+esc(v)+'</option>'}).join('')+'</select></label><label>Verified completed support amount (₹) — optional<input type="number" min="1" step="0.01" id="completed-amount-'+esc(c.id)+'" value="'+esc(c.extra?.completed_amount||'')+'" placeholder="Leave blank if not verified"></label><label>Founder review note<input id="note-'+esc(c.id)+'" value="'+esc(c.review_note||'')+'" placeholder="Optional note for Team"></label><div class="vf-admin-actions"><button data-vf-action="case-publish" data-id="'+esc(c.id)+'">Approve & publish</button><button class="secondary" data-vf-action="case-save" data-id="'+esc(c.id)+'">Save review</button><button data-vf-action="case-complete" data-id="'+esc(c.id)+'">Complete & move to Impact</button><button class="secondary" data-vf-action="case-correction" data-id="'+esc(c.id)+'">Request corrections</button><button class="danger" data-vf-action="case-reject" data-id="'+esc(c.id)+'">Reject</button><button class="secondary" data-vf-action="case-unpublish" data-id="'+esc(c.id)+'">Unpublish</button></div></div></article>';
 }).join('')+'</div>';
}
function donations(){
 var rows=data.donations||[];
 return '<div class="vf-admin-record-list">'+(rows.length?rows.map(function(x){
  return '<article class="vf-admin-record"><div class="vf-admin-record-head"><div><small>'+esc(x.created_at||'')+'</small><h3>'+esc(x.donor_name||'Donor')+' · '+money(x.gross_amount==null?x.amount:x.gross_amount)+'</h3><p>'+esc(x.category||'General')+' · '+esc(x.target_label||'No target label')+'</p></div><span class="vf-admin-status '+esc(x.status)+'">'+esc(x.status)+'</span></div><div class="vf-admin-record-meta"><span>Contact: '+esc(x.donor_contact||'—')+'</span><span>UPI reference: '+esc(x.upi_reference||'—')+'</span><span>Case ID: '+esc(x.case_id||'General')+'</span>'+(x.gross_amount==null?'<span>Historical record: 80/20 allocation not recorded</span>':'<span>80% appeal share: '+money(x.amount)+'</span><span>20% operating allocation: '+money(x.operating_allocation)+'</span>')+'</div>'+(x.screenshot_path?'<p><button type="button" class="secondary" data-vf-doc-kind="donation_screenshot" data-vf-doc-id="'+esc(x.id)+'">Open payment proof ↗</button></p>':'<p class="vf-admin-muted">No payment screenshot attached.</p>')+'<div class="vf-admin-actions">'+(x.status==='pending'?'<button data-vf-action="donation-verify" data-id="'+esc(x.id)+'">Verify payment</button><button class="danger" data-vf-action="donation-reject" data-id="'+esc(x.id)+'">Reject</button>':x.status==='verified'?'<button class="danger" data-vf-action="donation-reverse" data-id="'+esc(x.id)+'">Reverse verification</button>':'<span class="vf-admin-muted">No further financial status action is available.</span>')+'</div><p class="vf-admin-muted">Verification records the payment as checked; it does not initiate a bank transfer or deduct money. Reversal is refused if it would make allocated funds insufficient.</p></article>';
 }).join(''):'<p class="vf-admin-empty">No donation records found.</p>')+'</div>';
}
function expenses(){
 var d=data.settlement_dashboard||{},approved=d.approved_unpaid||[],processing=d.processing||[],failed=d.failed||[],history=d.settlements||[];
 function stats(){return '<p class="vf-admin-muted">Authoritative database snapshot: '+esc(d.snapshot_at||'Unavailable')+'. Donations received counts Founder-verified contributions only; pending submissions are excluded. Only verified donations fund approvals. Expenses approved includes approved, processing and paid obligations; failed attempts release their reservation.</p><section class="vf-admin-stats">'+stat('Donations received',money(d.donations_received),'Founder-verified receipts; pending excluded')+stat('Donations verified',String(Number(d.donations_verified)||0),'Count of verified donations; pending excluded')+stat('Funds allocated',money(d.funds_allocated),'Recorded 80% project allocation')+stat('Expenses approved',money(d.expenses_approved),'Approved, processing and paid')+stat('Expenses paid',money(d.expenses_paid),'Evidence-backed settlements only')+stat('Remaining available',money(d.remaining_available_balance),'Verified allocation less committed expenses')+'</section>';}
 function expenseCard(x,kind){
  var attempts=history.map(function(h){return h.attempt||{};}).filter(function(a){return a.expense_id===x.id;});
  var attempt=attempts.find(function(a){return a.status==='processing';});
  var controls='';
  if(kind==='approved') controls='<div class="vf-admin-actions"><button data-vf-action="settlement-start" data-id="'+esc(x.id)+'">Start settlement processing</button><button class="secondary" data-vf-action="expense-reject" data-id="'+esc(x.id)+'">Reject</button></div>';
  if(kind==='processing'&&attempt){
   var evidencePanel=attempt.evidence_path?'<p class="vf-admin-status paid">Private evidence uploaded · SHA-256 '+esc(String(attempt.evidence_sha256||'').slice(0,16))+'…</p>':'<form data-vf-settlement-upload data-id="'+esc(attempt.id)+'"><label>Settlement evidence (PDF, JPEG or PNG · max 5 MB)<input name="evidence" type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" required></label><button type="submit">Upload private evidence</button></form>';
   var verifyPanel=attempt.evidence_path?'<label>Bank / payout transaction reference<input id="vf-payout-reference-'+esc(attempt.id)+'" maxlength="160" autocomplete="off" placeholder="Enter actual bank reference"></label><button data-vf-action="settlement-verify" data-id="'+esc(attempt.id)+'">Verify settlement and mark paid</button><button type="button" class="secondary" data-vf-doc-kind="settlement_evidence" data-vf-doc-id="'+esc(attempt.id)+'">Preview evidence securely</button>':'<p class="vf-admin-muted">Paid status is locked until private evidence is uploaded and independently checked.</p>';
   controls='<div class="vf-admin-settlement-workflow"><p><b>Attempt:</b> '+esc(attempt.attempt_no)+' · <b>Id:</b> '+esc(attempt.id)+'</p>'+evidencePanel+'<div class="vf-admin-actions">'+verifyPanel+'<button class="danger" data-vf-action="settlement-fail" data-id="'+esc(attempt.id)+'">Record payment failure</button></div></div>';
  }
  return '<article class="vf-admin-record"><div class="vf-admin-record-head"><div><small>'+esc(x.expense_date||x.created_at||'')+' · '+esc(x.category||'Expense')+'</small><h3>'+money(x.amount)+'</h3><p>'+esc(x.description||'No description')+' · '+esc(x.project||'General')+'</p></div><span class="vf-admin-status '+esc(x.status)+'">'+esc(x.status)+'</span></div>'+(x.receipt_path?'<button type="button" class="secondary" data-vf-doc-kind="expense_receipt" data-vf-doc-id="'+esc(x.id)+'">View expense receipt ↗</button>':'<p class="vf-admin-muted">No expense receipt attached.</p>')+controls+'</article>';
 }
 var approvedHtml='<section class="vf-admin-panel"><h2>Approved but unpaid</h2><p class="vf-admin-muted">Approval reserves available funds. It does not initiate or prove a bank transfer.</p>'+ (approved.length?approved.map(function(x){return expenseCard(x,'approved');}).join(''):'<p class="vf-admin-empty">No approved unpaid expenses.</p>')+'</section>';
 var processingHtml='<section class="vf-admin-panel"><h2>Processing payments</h2><p class="vf-admin-muted">Upload independent settlement evidence and enter the actual payout reference before marking paid.</p>'+(processing.length?processing.map(function(x){return expenseCard(x,'processing');}).join(''):'<p class="vf-admin-empty">No processing payments.</p>')+'</section>';
 var failedHtml='<section class="vf-admin-panel"><h2>Failed payments</h2>'+(failed.length?failed.map(function(x){var h=history.find(function(row){return row.attempt&&row.attempt.expense_id===x.id&&row.attempt.status==='failed';});var ev=h&&(h.events||[]).find(function(event){return event.event_type==='failed';});var reason=ev&&ev.event_detail&&ev.event_detail.reason||'No failure reason recorded';return '<article class="vf-admin-record"><div class="vf-admin-record-head"><div><h3>'+money(x.amount)+'</h3><p>'+esc(x.description||'Expense')+' · '+esc(x.id)+'</p><p>Failure reason: '+esc(reason)+'</p></div><span class="vf-admin-status failed">failed</span></div><button data-vf-action="settlement-start" data-id="'+esc(x.id)+'">Create new retry attempt</button></article>';}).join(''):'<p class="vf-admin-empty">No failed payments.</p>')+'</section>';
 var historyHtml='<section class="vf-admin-panel"><h2>Settlement history</h2>'+(history.length?history.map(function(h){var a=h.attempt||{};return '<article class="vf-admin-record"><div class="vf-admin-record-head"><div><small>'+esc(a.created_at||'')+' · Attempt '+esc(a.attempt_no||'')+'</small><h3>'+esc(a.payout_reference||'No payout reference')+'</h3><p>Expense '+esc(a.expense_id||'')+' · '+esc(a.status||'')+'</p>'+(a.uploaded_at?'<p>Evidence uploaded by '+esc(a.uploaded_by_role||'Founder')+' session · '+esc(a.uploaded_at)+'</p>':'')+(a.verified_at?'<p>Verified by '+esc(a.verified_by_role||'Founder')+' session · '+esc(a.verified_at)+'</p>':'')+'</div><span class="vf-admin-status '+esc(a.status||'')+'">'+esc(a.status||'')+'</span></div>'+(a.evidence_path?'<p>Evidence SHA-256: <code>'+esc(a.evidence_sha256)+'</code></p><button type="button" class="secondary" data-vf-doc-kind="settlement_evidence" data-vf-doc-id="'+esc(a.id)+'">Open private evidence ↗</button>':'')+'<ol>'+((h.events||[]).map(function(ev){return '<li>'+esc(ev.event_type)+' · '+esc(ev.created_at)+' · Founder session '+esc(String(ev.actor_session_hash||'').slice(0,12))+'…</li>';}).join(''))+'</ol></article>';}).join(''):'<p class="vf-admin-empty">No settlement attempts recorded.</p>')+'</section>';
 var rejected=(data.expenses||[]).filter(function(x){return ['pending','rejected','reversed'].includes(x.status);});
 var otherHtml='<section class="vf-admin-panel"><h2>Other expense records</h2>'+(rejected.length?rejected.map(function(x){return '<article class="vf-admin-record"><div class="vf-admin-record-head"><div><h3>'+money(x.amount)+'</h3><p>'+esc(x.description||'Expense')+' · '+esc(x.created_at||'')+'</p></div><span class="vf-admin-status '+esc(x.status)+'">'+esc(x.status)+'</span></div>'+(x.status==='pending'?'<div class="vf-admin-actions"><button data-vf-action="expense-approve" data-id="'+esc(x.id)+'">Approve</button><button class="danger" data-vf-action="expense-reject" data-id="'+esc(x.id)+'">Reject</button></div>':'')+'</article>';}).join(''):'<p class="vf-admin-empty">No pending, rejected or reversed records.</p>')+'</section>';
 return stats()+approvedHtml+processingHtml+failedHtml+historyHtml+otherHtml;
}
function genericTable(title,rows,cols,buttons){
 if(!rows||!rows.length)return '<p class="vf-admin-empty">No '+title.toLowerCase()+' found.</p>';
 return '<div class="vf-admin-table-wrap"><table class="vf-admin-table"><thead><tr>'+cols.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(function(r){return '<tr>'+cols.map(function(k){var v=r[k.toLowerCase().replace(/ /g,'_')];if(v&&typeof v==='object')v=JSON.stringify(v);return k==='Message'?'<td class="vf-admin-message-cell" title="'+esc(v||'')+'">'+esc(v||'—')+'</td>':'<td>'+esc(v||'—')+'</td>'}).join('')+'<td>'+(buttons?buttons(r):'')+'</td></tr>'}).join('')+'</tbody></table></div>';
}
function withPayload(row){
 var payload=row&&row.payload&&typeof row.payload==='object'?row.payload:{};
 var value=function(){for(var i=0;i<arguments.length;i++){var v=payload[arguments[i]];if(v==null||v==='')continue;return Array.isArray(v)?v.join(', '):String(v);}return '';};
 return Object.assign({},row,{
  city:value('city'),
  areas:value('areas'),
  availability:value('avail','availability'),
  message:value('msg','message'),
  handled_status:row&&row.handled?'Handled':'New'
 });
}
function content(route){
 if(route==='admin')return overview();
 if(route==='admin-cases')return caseCards();
 if(route==='admin-adoptions')return adoptionCards();
 if(route==='admin-grants')return grantCards();
 if(route==='admin-donations')return donations();
 if(route==='admin-finance')return overviewFinancePage();
 if(route==='admin-expenses')return expenses();
 if(route==='admin-volunteers')return genericTable('Volunteers',(data.volunteers||[]).map(withPayload),['Name','Email','Phone','City','Areas','Availability','Message','Status','Created at'],r=>'<button data-vf-action="volunteer-review" data-id="'+esc(r.id)+'">Mark reviewed</button> <button data-vf-action="volunteer-approve" data-id="'+esc(r.id)+'">Approve</button> <button class="danger" data-vf-action="volunteer-reject" data-id="'+esc(r.id)+'">Reject</button>');
 if(route==='admin-messages')return genericTable('Messages',(data.messages||[]).map(withPayload),['Name','Email','Phone','Message','Handled status','Created at'],r=>'<button data-vf-action="message-toggle" data-id="'+esc(r.id)+'" data-handled="'+String(!r.handled)+'">'+(r.handled?'Reopen':'Mark handled')+'</button>');
 if(route==='admin-stories')return genericTable('Stories',data.stories||[],['Title','Location','Published','Created at'],r=>'<button data-vf-action="story-toggle" data-id="'+esc(r.id)+'" data-published="'+String(!r.published)+'">'+(r.published?'Unpublish':'Publish')+'</button>');
 if(route==='admin-team')return genericTable('Team accounts',data.profiles||[],['Display name','Email','Role','Status','Created at'],r=>'<select id="role-'+esc(r.id)+'"><option value="team" '+(r.role==='team'?'selected':'')+'>Team</option><option value="founder" '+(r.role==='founder'?'selected':'')+'>Founder</option></select> <select id="status-'+esc(r.id)+'"><option>pending</option><option '+(r.status==='approved'?'selected':'')+'>approved</option><option '+(r.status==='rejected'?'selected':'')+'>rejected</option><option '+(r.status==='suspended'?'selected':'')+'>suspended</option></select> <button data-vf-action="profile-save" data-id="'+esc(r.id)+'">Save</button>');
 if(route==='admin-settings')return '<div class="vf-admin-record-list">'+(data.settings||[]).map(x=>'<form class="vf-admin-record" data-vf-form="setting"><h3>'+esc(x.key)+'</h3><input type="hidden" name="key" value="'+esc(x.key)+'"><textarea name="value" rows="4">'+esc(JSON.stringify(x.value))+'</textarea><button type="submit">Save setting</button></form>').join('')+'</div>';
 if(route==='admin-security')return '<section class="vf-admin-record"><h2>Founder access code</h2><p class="vf-admin-muted">Change the code used to unlock this private dashboard. The new code is stored as a salted password hash and is never saved in the website files.</p><form data-vf-form="change-pin"><label>New Founder code<input name="new_pin" type="password" minlength="8" maxlength="100" autocomplete="new-password" required></label><label>Confirm new Founder code<input name="confirm_pin" type="password" minlength="8" maxlength="100" autocomplete="new-password" required></label><button type="submit">Update Founder code</button></form><p class="vf-admin-muted">Existing sessions remain active until they expire or are locked. Use Lock dashboard after changing the code.</p></section>';
 if(route==='admin-audit')return genericTable('Audit history',data.audit||[],['Created at','Actor role','Module','Action','Record id','Detail']);
 return overview();
}
function adoptionCards(){
 var rows=featureData.adoptions||[],notice=featureLoadError?'<p class="vf-admin-empty">Saved adoption records may be out of date because the latest refresh failed. No records have been deleted. '+esc(featureLoadError)+'</p>':'';
 if(!rows.length)return notice+(featureLoadError?'':'<p class="vf-admin-empty">No adoption submissions found.</p>');
 return notice+'<div class="vf-admin-record-list">'+rows.map(function(x){
  var photos=(x.photo_urls||[]).map(function(u){return '<a target="_blank" rel="noopener" href="'+esc(u)+'"><img class="vf-admin-case-photo" src="'+esc(u)+'" alt="Adoption animal"></a>';}).join('');
  var docs=(x.document_urls||[]).map(function(u,i){return '<a target="_blank" rel="noopener" href="'+esc(u)+'">Supporting document '+(i+1)+' ↗</a>';}).join('');
  return '<article class="vf-admin-record"><div class="vf-admin-record-head"><div><small>'+esc(x.case_code)+' · '+esc(x.created_at)+'</small><h3>'+esc(x.animal_name)+' <span>'+esc(x.animal_type)+'</span></h3><p>'+esc(x.animal_location)+' · '+esc(x.breed||'Breed not specified')+'</p></div><span class="vf-admin-status '+esc(x.publication)+'">'+esc(x.publication)+'</span></div><div class="vf-admin-case-body">'+photos+'<div><p><b>Applicant:</b> '+esc(x.applicant_name)+' · '+esc(x.applicant_phone)+'</p><p><b>Email:</b> '+esc(x.applicant_email||'Not provided')+' · <b>Relationship:</b> '+esc(x.applicant_relationship)+'</p><p><b>Applicant city:</b> '+esc(x.applicant_city)+'</p><p><b>Age / gender:</b> '+esc(x.age_text||'—')+' · '+esc(x.gender||'—')+'</p><p><b>Health:</b> '+esc(x.health_status||'—')+'</p><p><b>Vaccination / sterilisation:</b> '+esc(x.vaccination_status||'—')+' · '+esc(x.sterilisation_status||'—')+'</p><p><b>Reason:</b> '+esc(x.adoption_reason)+'</p><p><b>Home requirements:</b> '+esc(x.home_requirements||'—')+'</p><p><b>Special requirements:</b> '+esc(x.special_requirements||'—')+'</p><p><b>Urgent:</b> '+(x.urgent?'Yes':'No')+' · <b>Adoption fee:</b> '+esc(x.adoption_fee||'—')+'</p><div class="vf-admin-docs">'+(docs||'<span>No supporting documents</span>')+'</div></div></div><div class="vf-admin-case-controls"><label>Internal review note<input id="adopt-note-'+esc(x.id)+'" value="'+esc(x.admin_note||'')+'"></label><label>Message for applicant (for tracking / follow-up)<input id="adopt-message-'+esc(x.id)+'" value="'+esc(x.applicant_message||'')+'"></label><div class="vf-admin-actions"><button data-vf-action="adoption-publish" data-id="'+esc(x.id)+'">Approve & publish</button><button class="secondary" data-vf-action="adoption-verify" data-id="'+esc(x.id)+'">Under verification</button><button class="danger" data-vf-action="adoption-reject" data-id="'+esc(x.id)+'">Reject</button><button class="secondary" data-vf-action="adoption-unpublish" data-id="'+esc(x.id)+'">Unpublish</button><button class="secondary" data-vf-action="adoption-adopted" data-id="'+esc(x.id)+'">Mark adopted</button><button class="secondary" data-vf-action="adoption-closed" data-id="'+esc(x.id)+'">Close case</button></div></div></article>';
 }).join('')+'</div>';
}
function grantCards(){
 var rows=featureData.grants||[],notice=featureLoadError?'<p class="vf-admin-empty">Saved Fund Grant records may be out of date because the latest refresh failed. No applications have been deleted. '+esc(featureLoadError)+'</p>':'';
 if(!rows.length)return notice+(featureLoadError?'':'<p class="vf-admin-empty">No Fund Grant applications found.</p>');
 return notice+'<div class="vf-admin-record-list">'+rows.map(function(x){
  var docs=(x.documents||[]).map(function(d){return d.signed_url?'<a target="_blank" rel="noopener" href="'+esc(d.signed_url)+'">'+esc(d.document_type||'Supporting file')+' · '+esc(d.original_name||'Open file')+' ↗</a>':'';}).join('');
  return '<article class="vf-admin-record"><div class="vf-admin-record-head"><div><small>'+esc(x.reference_code)+' · '+esc(x.created_at)+'</small><h3>'+esc(x.applicant_name)+'</h3><p>'+esc(x.applicant_type)+' · '+esc(x.assistance_type)+' · '+esc(x.city)+', '+esc(x.state)+'</p></div><span class="vf-admin-status '+esc(x.status)+'">'+esc(x.status)+'</span></div><div class="vf-admin-record-meta"><span>Email: '+esc(x.email)+'</span><span>Phone: '+esc(x.phone)+'</span><span>Requested: '+money(x.amount_requested)+'</span><span>Arranged: '+money(x.amount_arranged)+'</span><span>Remaining: '+money(x.amount_pending)+'</span><span>Urgency: '+esc(x.urgency)+'</span><span>Needed by: '+esc(x.needed_by||'—')+'</span></div><p><b>Purpose:</b> '+esc(x.purpose)+'</p><p><b>Beneficiary details:</b> '+esc(x.beneficiary_details)+'</p><p><b>Beneficiary count:</b> '+esc(x.beneficiary_count||'—')+' · <b>Other support:</b> '+esc(x.other_support||'—')+'</p><div class="vf-admin-docs">'+(docs||'<span>No documents uploaded</span>')+'</div><div class="vf-admin-case-controls"><label>Application status<select id="grant-status-'+esc(x.id)+'">'+['pending_review','under_review','more_info_required','approved','rejected','assistance_provided','closed'].map(function(s){return '<option value="'+s+'" '+(x.status===s?'selected':'')+'>'+s.replace(/_/g,' ')+'</option>';}).join('')+'</select></label><label>Internal review note<input id="grant-note-'+esc(x.id)+'" value="'+esc(x.admin_note||'')+'"></label><label>Message for applicant<input id="grant-message-'+esc(x.id)+'" value="'+esc(x.applicant_message||'')+'"></label><div class="vf-admin-actions"><button data-vf-action="grant-save" data-id="'+esc(x.id)+'">Save decision / update</button></div></div></article>';
 }).join('')+'</div>';
}
async function refresh(force){
 if(busy)return;busy=true;
 try{
  if(!getToken()){login();return;}
  var route=(location.hash||'#admin').slice(1);
  if(!nav.some(x=>x[0]===route))route='admin';
  var now=Date.now();
  // Keep the authenticated dashboard snapshot in memory while moving between tabs.
  // Manual refreshes and successful write actions explicitly bypass this short cache.
  if(force===true||!data||!dataLoadedAt||now-dataLoadedAt>30000){
   var r=await api('load');data=r.data;dataLoadedAt=Date.now();
  }
  route=(location.hash||'#admin').slice(1);
  if(!nav.some(x=>x[0]===route))route='admin';
  // The larger adoption / grant queue is fetched only when opened, and is cached briefly.
  if(route==='admin-adoptions'||route==='admin-grants'){
   if(force===true||!featureLoadedAt||Date.now()-featureLoadedAt>30000){
    try{featureData=await featureApi('admin_load');featureLoadError='';featureLoadedAt=Date.now();}
    catch(featureError){console.error('Adoption / Fund Grant queue could not load',featureError);featureLoadError=featureError&&featureError.message||'The database request failed. Retry to load the saved records.';}
   }
  }
  shell(route,content(route));
 }
 catch(e){if(/session expired/i.test(e.message)){setToken('');login();}else{app.innerHTML='<section class="vf-admin-login"><div class="vf-admin-login-card"><h2>Dashboard could not load</h2><p>'+esc(e.message)+'</p><button class="vf-admin-primary" id="vf-admin-retry">Try again</button></div></section>';document.getElementById('vf-admin-retry').onclick=refresh;}}
 finally{busy=false;}
}
async function logout(){try{if(getToken())await api('logout',{});}catch(e){}setToken('');data=null;login();}
async function handleSettlementUpload(e){
 e.preventDefault();var form=e.currentTarget,button=form.querySelector('button[type="submit"]'),file=form.elements.evidence.files&&form.elements.evidence.files[0],id=form.dataset.id;
 if(!file||!id)return;button.disabled=true;
 try{await apiForm('settlement_upload',{settlement_id:id},file);alert('Private settlement evidence uploaded and checksum recorded. Enter the actual payout reference to verify settlement.');await refresh(true);}
 catch(x){alert(await errorText(x));}
 finally{if(button.isConnected)button.disabled=false;}
}
async function handleAction(e){
 var b=e.currentTarget,id=b.dataset.id,action=b.dataset.vfAction;
 if(!action||b.disabled)return;
 b.disabled=true;b.setAttribute('aria-busy','true');
 try{
  if(action.startsWith('case-')){
   var current=(data.cases||[]).find(function(x){return x.id===id;});
   if(action==='case-complete'&&!confirm('Mark this rescue case completed and move it from active appeals to the public Impact page?'))return;
   var publication=action==='case-complete'?'published':action==='case-publish'?'published':action==='case-correction'?'pending_review':action==='case-reject'?'rejected':action==='case-unpublish'?'unpublished':(current&&current.publication)||'pending_review';
   var nextStatus=action==='case-complete'?'Completed':(document.getElementById('status-'+id)?.value||'Awaiting treatment');
   var completedAmount=document.getElementById('completed-amount-'+id)?.value||'';
   await api('case_review',{id:id,correction_requested:action==='case-correction',project_id:document.getElementById('project-'+id)?.value||undefined,publication:publication,target_amount:document.getElementById('target-'+id)?.value||0,status:nextStatus,completed_amount:completedAmount,review_note:document.getElementById('note-'+id)?.value||''});
  }else if(action.startsWith('adoption-')){
   var adoptionPublication=action==='adoption-publish'?'published':action==='adoption-verify'?'under_verification':action==='adoption-reject'?'rejected':action==='adoption-unpublish'?'unpublished':action==='adoption-adopted'?'adopted':'closed';
   await featureApi('adoption_review',{id:id,publication:adoptionPublication,admin_note:document.getElementById('adopt-note-'+id)?.value||'',applicant_message:document.getElementById('adopt-message-'+id)?.value||''});
  }else if(action==='grant-save'){
   await featureApi('grant_review',{id:id,status:document.getElementById('grant-status-'+id).value,admin_note:document.getElementById('grant-note-'+id)?.value||'',applicant_message:document.getElementById('grant-message-'+id)?.value||''});
  }else if(action.startsWith('donation-')){
   var donationStatus=action==='donation-verify'?'verified':action==='donation-reject'?'rejected':action==='donation-reverse'?'reversed':'';
   if(!donationStatus)throw new Error('Unsupported donation action.');
   if(donationStatus==='verified'&&!confirm('Mark this payment as verified after checking the UPI/bank credit?'))return;
   if(donationStatus==='reversed'&&!confirm('Reverse this verification? The server will refuse if allocated funds have already been spent.'))return;
   await api('donation_review',{id:id,status:donationStatus});
  }else if(action==='settlement-start'){
   await api('settlement_start',{id:id,idempotency_key:crypto.randomUUID()});
  }else if(action==='settlement-verify'){
   var reference=document.getElementById('vf-payout-reference-'+id)?.value||'';
   if(!reference.trim())throw new Error('Enter the actual bank or payout transaction reference.');
   if(!confirm('Confirm that the independent bank evidence and transaction reference have been checked. This does not initiate a payment.'))return;
   await api('settlement_verify',{settlement_id:id,payout_reference:reference});
  }else if(action==='settlement-fail'){
   var reason=prompt('Enter the verified payment failure reason:');
   if(!reason||reason.trim().length<3)return;
   await api('settlement_fail',{settlement_id:id,reason:reason.trim()});
  }else if(action.startsWith('expense-')){
   await api('expense_review',{id:id,status:action==='expense-approve'?'approved':'rejected'});
  }else if(action==='volunteer-review'||action==='volunteer-approve'||action==='volunteer-reject'){
   await api('volunteer_review',{id:id,status:action==='volunteer-review'?'reviewed':action==='volunteer-approve'?'approved':'rejected'});
  }else if(action==='message-toggle'){
   await api('message_handled',{id:id,handled:b.dataset.handled==='true'});
  }else if(action==='story-toggle'){
   await api('story_update',{id:id,published:b.dataset.published==='true'});
  }else if(action==='profile-save'){
   await api('profile_update',{id:id,role:document.getElementById('role-'+id).value,status:document.getElementById('status-'+id).value.toLowerCase()});
  }else{
   throw new Error('This dashboard action is not connected yet. Please refresh the dashboard and try again.');
  }
  await refresh(true);
 }catch(x){
  alert(await errorText(x));
 }finally{
  // A cancelled confirmation or failed request must never leave a live button disabled.
  if(b.isConnected){b.disabled=false;b.removeAttribute('aria-busy');}
 }
}
async function handleForm(e){
 e.preventDefault();var f=e.currentTarget;
 try{
  var fd=new FormData(f);
  if(f.dataset.vfForm==='change-pin'){
   var next=String(fd.get('new_pin')||''),confirmPin=String(fd.get('confirm_pin')||'');
   if(next.length<8)throw new Error('Use at least 8 characters.');
   if(next!==confirmPin)throw new Error('The two codes do not match.');
   await api('change_founder_code',{new_pin:next});
   f.reset();alert('Founder access code updated. Lock and sign in again using the new code.');
   return;
  }
  var raw=fd.get('value'),value;try{value=JSON.parse(raw)}catch(x){value=raw}
  await api('setting_update',{key:fd.get('key'),value:value});await refresh(true);
 }catch(x){alert(await errorText(x));}
}
async function openDocument(e){
 var b=e.currentTarget;if(b.disabled)return;
 var kind=b.dataset.vfDocKind,id=b.dataset.vfDocId;
 var popup=window.open('about:blank','_blank');
 if(popup)popup.opener=null;
 b.disabled=true;b.setAttribute('aria-busy','true');
 try{
  var r=await api('document_url',{kind:kind,id:id});
  if(!r.url)throw new Error('The file could not be opened.');
  if(popup)popup.location.href=r.url;
  else throw new Error('Allow pop-ups to open this private file.');
 }catch(x){if(popup)popup.close();alert(await errorText(x));}
 finally{if(b.isConnected){b.disabled=false;b.removeAttribute('aria-busy');}}
}
function route(){
 var h=(location.hash||'#home').slice(1);
 if(h.startsWith('admin')){document.body.classList.add('vf-admin-active');if(getToken())refresh(false);else login();return true;}
 document.body.classList.remove('vf-admin-active');
 if(getToken())logout();
 return false;
}
var originalGo=window.go;
if(typeof originalGo==='function'){
 window.go=function(keep){if(route()){if(!keep)window.scrollTo(0,0);return;}return originalGo(keep);};
}
window.addEventListener('hashchange',function(){route();});
if((location.hash||'#home').slice(1).startsWith('admin'))route();
window.VeganFarmFounderConsole={version:1,refresh:refresh,logout:logout};
})();