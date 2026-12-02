/* VEGANFARM public funding dashboard — approved appeals and verified allocations only. */
(function(){
  'use strict';
  if(typeof P==='undefined')return;
  var sb=window.vfSupabase,cache=null,loading=false,timer=null,filter='all',bound=false;
  var esc=function(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});};
  var money=function(v){return new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(Number(v)||0);};
  var date=function(v){if(!v)return 'Date not available';var d=new Date(v);return isNaN(d.getTime())?'Date not available':d.toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'});};
  var style=`
  .vf2-menu .vf2-funding-nav{color:#286b36;font-weight:800}\n  .vf-funding-dashboard{max-width:1180px;margin:0 auto;padding:28px 18px 70px;color:#243b2a}
  .vf-funding-intro{max-width:780px;margin:0 auto 28px;text-align:center}
  .vf-funding-intro h2{font-size:clamp(27px,4vw,42px);line-height:1.12;color:#1d4328;margin:8px 0 12px}
  .vf-funding-intro p{color:#66756a;line-height:1.7}
  .vf-funding-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:13px;margin:24px 0}
  .vf-funding-stat{padding:19px;border:1px solid #e3eadc;border-radius:17px;background:linear-gradient(145deg,#fff,#f6f9f0)}
  .vf-funding-stat strong{display:block;color:#245b30;font-size:clamp(20px,3vw,29px);line-height:1.2}
  .vf-funding-stat span{display:block;margin-top:7px;color:#718071;font-size:10px;letter-spacing:.1em;font-weight:800;text-transform:uppercase}
  .vf-funding-allocation{padding:17px 20px;border-radius:15px;background:#f6f8f0;border:1px solid #e5eadc;color:#58695a;line-height:1.65;font-size:13px}
  .vf-funding-toolbar{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin:32px 0 16px}
  .vf-funding-filters{display:flex;gap:8px;flex-wrap:wrap}
  .vf-funding-filter,.vf-funding-refresh{border:1px solid #dce5d5;background:#fff;color:#315b38;border-radius:999px;padding:9px 14px;font:inherit;font-size:12px;font-weight:750;cursor:pointer}
  .vf-funding-filter[aria-pressed="true"]{background:#286b36;color:#fff;border-color:#286b36}
  .vf-funding-refresh{background:#f2f6eb}
  .vf-funding-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(265px,1fr));gap:17px}
  .vf-funding-card{border:1px solid #e4e9df;border-radius:19px;overflow:hidden;background:#fff;box-shadow:0 10px 28px rgba(31,55,35,.055);display:flex;flex-direction:column}
  .vf-funding-card-image{height:190px;background:#f0f3e9;overflow:hidden}
  .vf-funding-card-image img{width:100%;height:100%;object-fit:cover;display:block}
  .vf-funding-card-body{padding:18px;display:flex;flex-direction:column;gap:10px;flex:1}
  .vf-funding-meta{font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#748272;font-weight:800}
  .vf-funding-card h3{font-size:20px;line-height:1.25;color:#21452b;margin:0}
  .vf-funding-card p{font-size:13px;line-height:1.6;color:#647267;margin:0}
  .vf-funding-row{display:flex;justify-content:space-between;gap:12px;font-size:12px;color:#68766b}
  .vf-funding-row strong{color:#274b30;text-align:right}
  .vf-funding-progress{height:8px;border-radius:99px;background:#edf1e8;overflow:hidden}
  .vf-funding-progress span{display:block;height:100%;background:linear-gradient(90deg,#8ebd42,#286b36);border-radius:99px}
  .vf-funding-card-foot{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:auto;padding-top:8px}
  .vf-funding-status{font-size:10px;text-transform:uppercase;letter-spacing:.08em;font-weight:800;color:#397044}
  .vf-funding-support{display:inline-flex;align-items:center;justify-content:center;padding:10px 15px;background:#286b36;color:#fff;border-radius:999px;text-decoration:none;font-size:12px;font-weight:800}
  .vf-funding-empty,.vf-funding-error{padding:24px;border:1px dashed #d8e2d2;border-radius:16px;color:#68766b;background:#fafbf8;line-height:1.6}
  .vf-funding-feed{display:grid;gap:10px;margin-top:16px}
  .vf-funding-donation{display:flex;justify-content:space-between;gap:14px;align-items:flex-start;padding:14px 16px;border:1px solid #e7ebe2;border-radius:14px;background:#fff}
  .vf-funding-donation b{display:block;color:#2a4d31;font-size:14px}
  .vf-funding-donation small{display:block;color:#778277;margin-top:4px;font-size:11px;line-height:1.5}
  .vf-funding-donation-amount{text-align:right;white-space:nowrap}
  .vf-funding-donation-amount strong{display:block;color:#245b30}
  .vf-funding-donation-amount small{color:#788479}
  .vf-funding-section-title{font-size:25px;color:#1d4328;margin:40px 0 8px}
  .vf-funding-last-updated{font-size:11px;color:#819083}
  @media(max-width:650px){.vf-funding-stats{grid-template-columns:repeat(2,minmax(0,1fr))}.vf-funding-stat{padding:15px}.vf-funding-donation{flex-direction:column}.vf-funding-donation-amount{text-align:left}.vf-funding-card-image{height:175px}}
  `;
  if(!document.getElementById('vf-funding-style')){var st=document.createElement('style');st.id='vf-funding-style';st.textContent=style;document.head.appendChild(st);}
  function markup(){
    return '<section class="vf-funding-dashboard">'+
      '<div class="vf-funding-intro"><span class="vf-app-eyebrow">PUBLIC ACCOUNTABILITY · LIVE APPROVED APPEALS</span><h2>Funding Dashboard</h2><p>Browse appeals reviewed and approved by VEGANFARM. Only donations manually verified by the Founder are included in the funding figures. Pending appeals and unverified payments are excluded.</p></div>'+
      '<div id="vf-funding-stats" class="vf-funding-stats" aria-live="polite"><div class="vf-funding-stat"><strong>—</strong><span>Total received</span></div><div class="vf-funding-stat"><strong>—</strong><span>80% appeal allocation</span></div><div class="vf-funding-stat"><strong>—</strong><span>20% operating allocation</span></div></div>'+
      '<div class="vf-funding-allocation"><b>How every verified donation is allocated</b><br>80% is credited to the selected appeal or project. 20% is allocated to VEGANFARM Movement operating expenses. The full donation is paid to the beneficiary account displayed on the Donate page. The public dashboard reports the split transparently; it does not imply that the 20% is deducted by a bank or payment gateway.</div>'+
      '<div class="vf-funding-toolbar"><div class="vf-funding-filters" role="group" aria-label="Filter funding appeals">'+[['all','All appeals'],['treatment','Treatment'],['feeding','Feeding'],['education','Education'],['grants','Fund grants']].map(function(x){return '<button type="button" class="vf-funding-filter" data-vf-funding-filter="'+x[0]+'" aria-pressed="'+(x[0]==='all'?'true':'false')+'">'+x[1]+'</button>';}).join('')+'</div><button type="button" id="vf-funding-refresh" class="vf-funding-refresh">Refresh dashboard</button></div>'+
      '<p id="vf-funding-last-updated" class="vf-funding-last-updated" aria-live="polite">Loading live approved appeals…</p><div id="vf-funding-appeals" class="vf-funding-cards"><div class="vf-funding-empty">Loading approved appeals…</div></div>'+
      '<h3 class="vf-funding-section-title">Recent verified donations</h3><p class="vf-funding-last-updated">Amounts below show the total payment, 20% operating allocation and 80% credited to the selected appeal/project. Donor names appear only when public display was authorised.</p><div id="vf-funding-donations" class="vf-funding-feed"><div class="vf-funding-empty">Loading verified donations…</div></div>'+
      '<p class="vf-funding-last-updated" style="margin-top:18px">This dashboard refreshes automatically while open. Approval and donation verification remain Founder-controlled.</p></section>';
  }
  function typeMatch(a){
    var t=String(a.type||'').toLowerCase();
    if(filter==='all')return true;
    if(filter==='grants')return a.appeal_kind==='Fund Grant';
    if(filter==='education')return /education|school|learning/.test(t);
    if(filter==='feeding')return /feeding|food|ration/.test(t);
    if(filter==='treatment')return /treatment|medical|rescue|animal/.test(t)&&!/feeding|food|ration/.test(t);
    return true;
  }
  function render(){
    if(!cache)return;
    var t=cache.totals||{},stats=document.getElementById('vf-funding-stats');
    if(stats)stats.innerHTML='<div class="vf-funding-stat"><strong>'+money(t.gross_amount)+'</strong><span>Total verified received</span></div><div class="vf-funding-stat"><strong>'+money(t.appeal_amount)+'</strong><span>80% appeal / project allocation</span></div><div class="vf-funding-stat"><strong>'+money(t.operating_allocation)+'</strong><span>20% operating allocation</span></div><div class="vf-funding-stat"><strong>'+money(t.legacy_verified_amount)+'</strong><span>Historical verified · allocation not recorded</span></div>';
    var appeals=document.getElementById('vf-funding-appeals');
    if(appeals){
      var rows=(cache.appeals||[]).filter(typeMatch);
      appeals.innerHTML=rows.length?rows.map(function(a){
        var target=Number(a.target_amount)||0,raised=Number(a.raised_amount)||0,pct=target>0?Math.min(100,Math.round(raised/target*100)):0;
        var isGrant=a.appeal_kind==='Fund Grant';
        var selected=String(a.reference||'').replace(/\\/g,'\\\\').replace(/'/g,"\\'");
        return '<article class="vf-funding-card">'+(a.photo_url?'<div class="vf-funding-card-image"><img src="'+esc(a.photo_url)+'" alt="'+esc(a.title)+'" loading="lazy" decoding="async"></div>':'')+
          '<div class="vf-funding-card-body"><div class="vf-funding-meta">'+esc(a.appeal_kind||a.type||'Approved appeal')+(a.appeal_kind?' · '+esc(a.type||''):'')+' · '+esc(a.reference||'')+'</div><h3>'+esc(a.title||'Approved appeal')+'</h3><p>'+esc(a.description||'This appeal has been reviewed and approved by VEGANFARM.')+'</p>'+
          (a.location?'<div class="vf-funding-row"><span>Location</span><strong>'+esc(a.location)+'</strong></div>':'')+
          '<div class="vf-funding-row"><span>Target / requested</span><strong>'+(target?money(target):'Not specified')+'</strong></div><div class="vf-funding-row"><span>Verified donation allocation recorded</span><strong>'+money(raised)+'</strong></div>'+(Number(a.pending_amount)>0?'<div class="vf-funding-row"><span>Remaining requirement (latest case update)</span><strong>'+money(a.pending_amount)+'</strong></div>':'')+''+
          '<div class="vf-funding-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+pct+'"><span style="width:'+pct+'%"></span></div>'+
          '<div class="vf-funding-row"><span>20% operating allocation</span><strong>'+money(a.operating_allocation)+'</strong></div>'+(Number(a.legacy_amount)>0?'<div class="vf-funding-row"><span>Historical verified support (pre 80/20)</span><strong>'+money(a.legacy_amount)+'</strong></div>':'')+
          '<div class="vf-funding-card-foot"><span class="vf-funding-status">'+(a.completed?'Assistance provided':a.status==='assistance_provided'?'Assistance provided':'Admin approved')+'</span><a class="vf-funding-support" href="#donate" '+(isGrant?'onclick="window.vfFundingSelected=\''+esc(selected)+'\'"':'')+'>Support this appeal</a></div></div></article>';
      }).join(''):'<div class="vf-funding-empty">No approved appeals in this category are currently available. New appeals appear here after Founder approval.</div>';
    }
    var feed=document.getElementById('vf-funding-donations');
    if(feed){var dons=cache.donations||[];feed.innerHTML=dons.length?dons.map(function(d){return '<article class="vf-funding-donation"><div><b>'+esc(d.donor||'Anonymous')+'</b><small>'+esc(d.category||'Verified contribution')+' · '+esc(d.target_label||'General support')+' · '+date(d.created_at)+'</small></div><div class="vf-funding-donation-amount"><strong>'+money(d.gross_amount)+' received</strong><small>'+(d.allocation_status==='80_20_applied'?'20%: '+money(d.operating_allocation)+' · 80%: '+money(d.appeal_amount):'Historical record · 80/20 allocation was not recorded')+'</small></div></article>';}).join(''):'<div class="vf-funding-empty">No verified donations have been published yet.</div>';}
    var updated=document.getElementById('vf-funding-last-updated');if(updated)updated.textContent='Last updated '+new Date(cache.generated_at||Date.now()).toLocaleTimeString('en-IN')+' · Automatically refreshes every 30 seconds.';
    document.querySelectorAll('[data-vf-funding-filter]').forEach(function(b){b.setAttribute('aria-pressed',b.getAttribute('data-vf-funding-filter')===filter?'true':'false');});
    window.vfApprovedGrantOptions=(cache.appeals||[]).filter(function(a){return a.appeal_kind==='Fund Grant';}).map(function(a){return {reference:a.reference,label:a.type+' · '+a.location};});
  }
  async function load(){
    if(loading||location.hash!=='#funding')return;loading=true;
    var area=document.getElementById('vf-funding-appeals');
    try{
      if(!sb)throw new Error('The live data service is not available. Please refresh the page.');
      var r=await sb.functions.invoke('veganfarm-public-applications',{body:{action:'list_funding_dashboard'}});
      if(r.error)throw r.error;if(!r.data||r.data.ok!==true)throw new Error(r.data&&r.data.error||'The funding dashboard could not be loaded.');
      cache=r.data;render();
    }catch(e){if(area)area.innerHTML='<div class="vf-funding-error">The live funding dashboard could not be loaded. Please use Refresh dashboard to try again.</div>';console.error('VEGANFARM funding dashboard:',e);}
    finally{loading=false;}
  }
  function loadGrantOptions(){
    if(location.hash!=='#donate')return;
    var select=document.getElementById('tg');if(!select)return;
    function append(){
      var opts=window.vfApprovedGrantOptions||[];
      opts.forEach(function(g){if(!g.reference||Array.prototype.some.call(select.options,function(o){return o.value===g.reference;}))return;var o=document.createElement('option');o.value=g.reference;o.textContent='Approved Fund Grant · '+g.reference+(g.label?' · '+g.label:'');select.appendChild(o);});
      if(window.vfFundingSelected){select.value=window.vfFundingSelected;}
    }
    if(window.vfApprovedGrantOptions){append();return;}
    sb.functions.invoke('veganfarm-public-applications',{body:{action:'list_funding_dashboard'}}).then(function(r){if(r.data&&r.data.ok){window.vfApprovedGrantOptions=(r.data.appeals||[]).filter(function(a){return a.appeal_kind==='Fund Grant';}).map(function(a){return {reference:a.reference,label:a.type+' · '+a.location};});append();}}).catch(function(){});
  }
  P.funding=function(){setTimeout(load,120);if(!bound){bound=true;document.addEventListener('click',function(e){var f=e.target.closest('[data-vf-funding-filter]');if(f){filter=f.getAttribute('data-vf-funding-filter');render();}if(e.target.closest('#vf-funding-refresh'))load();});document.addEventListener('change',function(e){if(e.target&&e.target.name==='cat')setTimeout(loadGrantOptions,80);});window.addEventListener('hashchange',function(){if(location.hash==='#funding'){setTimeout(load,100);if(timer)clearInterval(timer);timer=setInterval(load,30000);}else{if(timer){clearInterval(timer);timer=null;}if(location.hash==='#donate')setTimeout(loadGrantOptions,150);}});document.addEventListener('visibilitychange',function(){if(!document.hidden&&location.hash==='#funding')load();});}
    if(timer)clearInterval(timer);timer=setInterval(load,30000);return markup();};
  if(typeof P.donate==='function'){var originalDonate=P.donate;P.donate=function(){var out=originalDonate.apply(this,arguments);setTimeout(loadGrantOptions,150);return out;};}
  if(location.hash==='#funding'&&typeof go==='function')go(true);
})();