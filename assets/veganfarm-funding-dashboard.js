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
  .vf-funding-share{display:inline-flex;align-items:center;justify-content:center;padding:10px 14px;border:1px solid #d9e5d2;border-radius:999px;color:#286b36;text-decoration:none;font-size:12px;font-weight:800;background:#f7faF3}
  .vf-funding-raised{font-size:15px;color:#244c2d;font-weight:800}
  .vf-funding-donors{border-top:1px solid #edf0e9;padding-top:10px;margin-top:2px}
  .vf-funding-donors b{font-size:12px;color:#385b3e}
  .vf-funding-donor{display:flex;justify-content:space-between;gap:10px;font-size:12px;color:#68766b;padding:5px 0}
  .vf-funding-donor strong{color:#315a38}
  .vf-funding-card-actions{display:flex;gap:8px;flex-wrap:wrap}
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
      '<div class="vf-funding-intro"><span class="vf-app-eyebrow">PUBLIC · FOUNDER-APPROVED APPEALS</span><h2>Funding Dashboard</h2><p>Browse appeals reviewed and approved by VEGANFARM. Only approved appeals are displayed.</p></div>'+
      '<div class="vf-funding-toolbar"><div class="vf-funding-filters" role="group" aria-label="Filter funding appeals">'+[['all','All appeals'],['treatment','Treatment'],['feeding','Feeding'],['education','Education'],['grants','Fund grants']].map(function(x){return '<button type="button" class="vf-funding-filter" data-vf-funding-filter="'+x[0]+'" aria-pressed="'+(x[0]==='all'?'true':'false')+'">'+x[1]+'</button>';}).join('')+'</div><button type="button" id="vf-funding-refresh" class="vf-funding-refresh">Refresh appeals</button></div>'+
      '<p id="vf-funding-last-updated" class="vf-funding-last-updated" aria-live="polite">Loading approved appeals…</p><div id="vf-funding-appeals" class="vf-funding-cards"><div class="vf-funding-empty">Loading approved appeals…</div></div>'+
      '<p class="vf-funding-last-updated" style="margin-top:18px">New appeals appear here after Founder approval.</p></section>';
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
    var appeals=document.getElementById('vf-funding-appeals');
    if(appeals){
      var rows=(cache.appeals||[]).filter(function(a){return !a.completed&&typeMatch(a);});
      appeals.innerHTML=rows.length?rows.map(function(a){
        var target=Number(a.target_amount)||0;
        var raised=Number(a.raised_amount)||0;
        var remaining=Math.max(0,target-raised);
        var donors=Array.isArray(a.donors)?a.donors:[];
        var category=a.support_category||(/education|school|learning/i.test(String(a.type||''))?'Human Welfare':'Animal Welfare');
        var targetLabel=String(a.target_label||a.reference||'');
        var shareMessage='Please support '+String(a.title||'this VEGANFARM appeal')+'. Need: '+money(target)+'. Raised: '+money(raised)+'. Remaining: '+money(remaining)+'. '+(a.location?'Location: '+a.location+'. ':'')+'See the appeal and contribute: https://veganfarmmovement.github.io/Welfare/#funding';
        var shareHref='https://wa.me/?text='+encodeURIComponent(shareMessage);
        var progress=target?Math.min(100,Math.round(raised/target*100)):0;
        return '<article class="vf-funding-card">'+(a.photo_url?'<div class="vf-funding-card-image"><img src="'+esc(a.photo_url)+'" alt="'+esc(a.title)+'" loading="lazy" decoding="async"></div>':'')+
          '<div class="vf-funding-card-body"><div class="vf-funding-meta">'+esc(a.appeal_kind||a.type||'Approved appeal')+(a.monthly?' · '+esc(a.month||'Current month'):'')+'</div><h3>'+esc(a.title||'Approved appeal')+'</h3>'+
          (a.description?'<p>'+esc(a.description)+'</p>':'')+
          (a.location?'<div class="vf-funding-row"><span>Location</span><strong>'+esc(a.location)+'</strong></div>':'')+
          (target?'<div class="vf-funding-row"><span>Monthly goal</span><strong>'+money(target)+'</strong></div>':'')+
          '<div class="vf-funding-row"><span>Raised</span><strong class="vf-funding-raised">'+money(raised)+'</strong></div>'+
          (target?'<div class="vf-funding-progress" role="progressbar" aria-label="Funding progress" aria-valuemin="0" aria-valuemax="'+target+'" aria-valuenow="'+Math.min(target,raised)+'"><span style="width:'+progress+'%"></span></div><div class="vf-funding-row"><span>Remaining</span><strong>'+money(remaining)+'</strong></div>':'')+
          (donors.length?'<div class="vf-funding-donors"><b>Verified supporters</b>'+donors.map(function(d){return '<div class="vf-funding-donor"><span>'+esc(d.donor||'Anonymous')+'</span><strong>'+money(d.amount)+'</strong></div>';}).join('')+'</div>':'')+
          '<div class="vf-funding-card-actions"><a class="vf-funding-support" href="#donate" data-vf-funding-support data-category="'+esc(category)+'" data-target="'+esc(targetLabel)+'" data-label="'+esc(a.title||'Appeal')+'">Support this appeal</a><a class="vf-funding-share" href="'+esc(shareHref)+'" target="_blank" rel="noopener noreferrer">Share on WhatsApp</a></div><div class="vf-funding-status">Founder approved · Verified donations only</div></div></article>';
      }).join(''):'<div class="vf-funding-empty">There are no open approved appeals at the moment. Completed cases are shown under Past Work.</div>';
    }
    var updated=document.getElementById('vf-funding-last-updated');if(updated)updated.textContent='Updated '+new Date(cache.generated_at||Date.now()).toLocaleTimeString('en-IN')+' · Refreshes automatically.';
    document.querySelectorAll('[data-vf-funding-filter]').forEach(function(b){b.setAttribute('aria-pressed',b.getAttribute('data-vf-funding-filter')===filter?'true':'false');});
    window.vfApprovedGrantOptions=(cache.appeals||[]).filter(function(a){return a.appeal_kind==='Fund Grant'&&!a.completed;}).map(function(a){return {reference:a.reference,label:a.type+' · '+a.location};});
  }
  async function load(){
    if(loading||location.hash!=='#funding')return;loading=true;
    var area=document.getElementById('vf-funding-appeals');
    try{
      if(!sb)throw new Error('The live data service is not available. Please refresh the page.');
      var r=await sb.functions.invoke('veganfarm-public-applications',{body:{action:'list_funding_dashboard'}});
      if(r.error)throw r.error;if(!r.data||r.data.ok!==true)throw new Error(r.data&&r.data.error||'The funding dashboard could not be loaded.');
      if(!Array.isArray(r.data.appeals))throw new Error('Invalid funding response');
      if(r.data.appeals.some(function(a){return a.raised_amount==null||!Number.isFinite(Number(a.raised_amount));}))throw new Error('Unverified funding amount');
      cache=r.data;render();
    }catch(e){cache=null;window.vfApprovedGrantOptions=[];var updated=document.getElementById('vf-funding-last-updated');if(updated)updated.textContent='Live data unavailable';if(area)area.innerHTML='<div class="vf-funding-error">The live funding dashboard could not be loaded. Please use Refresh dashboard to try again.</div>';console.error('VEGANFARM funding dashboard:',e);}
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
  P.funding=function(){setTimeout(load,120);if(!bound){bound=true;document.addEventListener('click',function(e){var f=e.target.closest('[data-vf-funding-filter]');if(f){filter=f.getAttribute('data-vf-funding-filter');render();}if(e.target.closest('#vf-funding-refresh'))load();});document.addEventListener('change',function(e){if(e.target&&e.target.name==='cat')setTimeout(loadGrantOptions,80);});window.addEventListener('hashchange',function(){if(location.hash==='#funding'){setTimeout(load,100);if(timer)clearInterval(timer);timer=setInterval(load,30000);}else{if(timer){clearInterval(timer);timer=null;}if(location.hash==='#donate')setTimeout(loadGrantOptions,150);}});document.addEventListener('visibilitychange',function(){if(!document.hidden&&location.hash==='#funding')load();});
  document.addEventListener('click',function(e){
    var support=e.target&&e.target.closest?e.target.closest('[data-vf-funding-support]'):null;
    if(!support)return;
    e.preventDefault();
    var category=support.getAttribute('data-category')||'Animal Welfare';
    var target=support.getAttribute('data-target')||'';
    var label=support.getAttribute('data-label')||'Selected appeal';
    location.hash='#donate';
    function selectAppeal(){
      var radio=document.querySelector('input[name="cat"][value="'+category+'"]');
      if(radio&&!radio.checked){radio.checked=true;radio.dispatchEvent(new Event('change',{bubbles:true}));}
      var select=document.getElementById('tg');
      if(!select)return;
      if(target&&!Array.prototype.some.call(select.options,function(o){return o.value===target;})){
        var option=document.createElement('option');option.value=target;option.textContent=label;select.appendChild(option);
      }
      if(target)select.value=target;
    }
    setTimeout(selectAppeal,350);
    setTimeout(selectAppeal,750);
  });}
    if(timer)clearInterval(timer);timer=setInterval(load,30000);return markup();};
  if(typeof P.donate==='function'){var originalDonate=P.donate;P.donate=function(){var out=originalDonate.apply(this,arguments);setTimeout(loadGrantOptions,150);return out;};}
  if(location.hash==='#funding'&&typeof go==='function')go(true);
})();