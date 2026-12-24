/* Preview-only demonstration surface. Never import into production website. */
(function(){
'use strict';
const app=document.getElementById('app');
if(!app)return;
const money='<span class="vf-demo-blank">Not connected — no real financial records</span>';
const founderNav=[['admin','Overview'],['admin-cases','Rescue cases'],['admin-adoptions','Adoption'],['admin-grants','Fund grants'],['admin-donations','Donation review'],['admin-expenses','Expense ledger'],['admin-volunteers','Volunteers'],['admin-messages','Messages'],['admin-stories','Stories'],['admin-team','Team management'],['admin-settings','Settings'],['admin-security','Security'],['admin-audit','Audit history']];
const sectionTitles=Object.fromEntries(founderNav);
const aside='<aside class="vf-demo-side"><div class="vf-demo-logo"><span class="vf-demo-mark">VF</span><div><b>VEGANFARM</b><small>FOUNDER DEMONSTRATION</small></div></div><p class="vf-demo-side-note">Offline preview · synthetic examples only</p><nav aria-label="Founder demonstration sections">'+founderNav.map(x=>'<a href="#'+x[0]+'">'+x[1]+'</a>').join('')+'</nav><a class="vf-demo-home" href="#home">← Back to public website</a></aside>';
function founder(route){
const name=sectionTitles[route]||'Overview';
const tiles='<div class="vf-demo-metrics"><article><small>Verified contributions</small><strong>—</strong><span>Real financial records unavailable</span></article><article><small>Published rescue cases</small><strong>—</strong><span>Live backend disconnected</span></article><article><small>Pending reviews</small><strong>—</strong><span>Requires secure Founder access</span></article><article><small>Approved expenses</small><strong>—</strong><span>No live ledger in preview</span></article></div>';
const overview='<section class="vf-demo-panel"><h2>Review your welfare work at a glance</h2><p>In production this workspace securely loads donations, rescue records, grant requests and activity history. This isolated presentation shows layout only. No private or financial records are present.</p><div class="vf-demo-shortcuts"><a href="#admin-donations">Donation review <span>↗</span></a><a href="#admin-cases">Rescue management <span>↗</span></a><a href="#admin-grants">Fund-grant requests <span>↗</span></a><a href="#admin-audit">Audit trail <span>↗</span></a></div></section>';
const review='<section class="vf-demo-panel"><div class="vf-demo-flex"><div><span class="vf-demo-eyebrow">Workflow illustration</span><h2>'+name+'</h2></div><span class="vf-demo-chip">DEMO · NO REAL RECORDS</span></div><label class="vf-demo-filter">Filter records <input type="search" placeholder="Search would run against authorized records" disabled></label><div class="vf-demo-record"><div><small>ILLUSTRATIVE ROW · NOT A REAL CASE OR PAYMENT</small><h3>Example review item</h3><p>In the live service, authenticated Founder review and audit procedures run server-side.</p></div><span class="vf-demo-status">No real data</span></div><div class="vf-demo-row"><button disabled>Approve (disabled)</button><button disabled>Request information (disabled)</button><button disabled>Reject (disabled)</button></div><p class="vf-demo-footnote">All decisions, uploads, user records and financial actions are disabled in this preview.</p></section>';
return '<div class="vf-demo-app" id="vf-preview-demo-root" data-route="'+route+'">'+aside+'<main class="vf-demo-main"><header class="vf-demo-header"><div><span class="vf-demo-eyebrow">VEGANFARM · SECURE WORKSPACE PREVIEW</span><h1>'+name+'</h1><p>Founder management interface — view-only demonstration</p></div><span class="vf-demo-chip">PREVIEW / SYNTHETIC</span></header>'+tiles+(route==='admin'?overview:review)+'<div class="vf-demo-support">Original Founder authentication and production permissions are not bypassed: this is an isolated visual preview.</div></main></div>';
}
function team(){
return '<div id="vf-preview-demo-root" data-route="team" class="vf-demo-team"><div class="vf-demo-team-heading"><span class="vf-demo-eyebrow">VEGANFARM MOVEMENT · TEAM PORTAL</span><h1>Give every rescue the attention it deserves.</h1><p>Shared-code team dashboard demonstration. No real team session or private record is accessible.</p><span class="vf-demo-chip">DEMO · NOT AUTHENTICATED</span></div><div class="vf-demo-team-grid"><section class="vf-demo-panel"><span class="vf-demo-eyebrow">SUBMISSION TRACKING</span><h2>Rescue assistance, documented</h2><div class="vf-demo-record"><div><small>SYNTHETIC EXAMPLE · NOT A REAL ANIMAL CASE</small><h3>Sample submission</h3><p>Case ID: DEMO-ONLY-001 · Veterinary review workflow illustration</p></div><span class="vf-demo-status">Example: pending</span></div><p>Production access uses the existing shared Team code and the server-verified gate.</p><button disabled>Create live submission — disabled</button></section><section class="vf-demo-panel"><span class="vf-demo-eyebrow">CASE DOCUMENTATION</span><h2>Maintain a clear case record</h2><div class="vf-demo-steps"><span>01 · Create rescue case</span><span>02 · Attach treatment records</span><span>03 · Submit for Founder review</span><span>04 · Track review decision</span></div><button disabled>Upload photograph — disabled</button><button disabled>Upload document — disabled</button></section></div><div class="vf-demo-support">Secure logout, file uploads and submissions are available only in the authenticated application. No credentials should be entered here.</div><a class="vf-demo-return" href="#home">← Return to public site</a></div>';
}
function donate(){
return '<div id="vf-preview-demo-root" data-route="donate" class="vf-demo-donate"><span class="vf-demo-eyebrow">VEGANFARM · CONTRIBUTION JOURNEY</span><h1>Compassion begins with confidence.</h1><p class="vf-demo-lead">Explore how the donation process works. This demonstration intentionally contains no payment QR code, bank account, UPI address or working checkout.</p><div class="vf-demo-steps-block"><article><span>01</span><h2>Choose your purpose</h2><p>Explore animal welfare, education or a verified published case.</p><a href="#animal-welfare-appeals">View animal welfare appeals →</a></article><article><span>02</span><h2>Review beneficiary details</h2><p>Real beneficiary/payment information is hidden in demonstration mode.</p></article><article><span>03</span><h2>Founder verification</h2><p>Actual records are reviewed before verified contributions appear in public reporting.</p></article></div><div class="vf-demo-payment-off"><strong>PAYMENTS AND SUBMISSIONS DISABLED</strong><p>No QR code, payment details, payment links, live uploads or application processing exist in this preview.</p><button disabled>Continue to payment — disabled</button></div><a class="vf-demo-return" href="#home">← Return to homepage</a></div>';
}
function routeName(){return decodeURIComponent(location.hash.slice(1).split('?')[0]||'home')}
window.vfSyntheticAppeals=[];
function simulation(route){
 if(route==='team')return '<section class="vf-demo-panel"><h2>Local synthetic appeal simulation</h2><label>Project <select id="vf-sim-project"><option value="education">Education</option><option value="animal_welfare">Animal Welfare</option><option value="social_welfare">Social Welfare</option></select></label><button type="button" data-vf-sim="submit">Simulate submission</button><p>No real data or uploads.</p></section>';
 if(route!=='admin-cases')return '';
 return '<section class="vf-demo-panel"><h2>Synthetic Founder review</h2>'+window.vfSyntheticAppeals.map(r=>'<article><h3>'+r.title+'</h3><p>'+r.publication+' · '+r.project_id+' · '+r.status+'</p><label>Project <select id="vf-sim-'+r.id+'">'+['education','animal_welfare','social_welfare'].map(p=>'<option '+(p===r.project_id?'selected':'')+'>'+p+'</option>').join('')+'</select></label>'+['approve','reassign','complete','unpublish'].map(a=>'<button type="button" data-vf-sim="'+a+'" data-id="'+r.id+'">'+a+'</button>').join('')+'</article>').join('')+'</section>';
}
app.addEventListener('click',e=>{
 const b=e.target.closest('[data-vf-sim]');if(!b)return;
 const a=b.dataset.vfSim;
 if(a==='submit'){const p=document.getElementById('vf-sim-project').value;window.vfSyntheticAppeals.push({id:String(window.vfSyntheticAppeals.length+1),case_code:'DEMO-'+(window.vfSyntheticAppeals.length+1),title:'Synthetic '+p+' appeal',project_id:p,publication:'pending_review',status:'Pending review',target_amount:1000});}
 else {const r=window.vfSyntheticAppeals.find(x=>x.id===b.dataset.id);if(!r)return;r.project_id=document.getElementById('vf-sim-'+r.id).value;if(a==='approve')r.publication='published';if(a==='complete')r.status='Completed';if(a==='unpublish')r.publication='unpublished';}
 app.querySelector('#vf-preview-demo-root')?.remove();mount();
});
let changing=false;
function mount(){
const route=routeName(),demo=route==='team'||route==='donate'||route==='admin'||route.startsWith('admin-');
if(!demo||changing)return;
const existing=app.querySelector(':scope > #vf-preview-demo-root');
if(existing&&existing.dataset.route===route)return;
changing=true;app.innerHTML=route==='team'?team():route==='donate'?donate():founder(route);app.querySelector('#vf-preview-demo-root')?.insertAdjacentHTML('beforeend',simulation(route));changing=false;
}
new MutationObserver(mount).observe(app,{childList:true});
addEventListener('hashchange',()=>setTimeout(mount,100));
document.addEventListener('DOMContentLoaded',()=>setTimeout(mount,100));
setTimeout(mount,400);
})();
