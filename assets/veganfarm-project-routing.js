/* Directive 044: read-only classification of Founder-approved Fund Grant appeals.
   Uses the existing public endpoint, never reads pending/private cases, and does not modify payment or auth. */
(function(){
'use strict';
var projects={'animal-welfare-appeals':'Animal Welfare','aashram-education-appeals':'Education','social-welfare-appeals':'Social Welfare'};
var cache=null,cacheTime=0,loading=null,timer=0,app=document.getElementById('app');
if(!app)return;
function category(value){
 var v=String(value||'').toLowerCase();
 if(/animal|rescue|veterinary|pet/.test(v))return 'Animal Welfare';
 if(/educat|school|learning|stationery|student|aashram/.test(v))return 'Education';
 return 'Social Welfare';
}
function element(tag,cls,value){
 var x=document.createElement(tag);if(cls)x.className=cls;if(value!==undefined)x.textContent=String(value);return x;
}
async function getPublished(){
 if(cache&&Date.now()-cacheTime<60000)return cache;
 if(loading)return loading;
 loading=(async function(){
  var sb=window.vfSupabase;
  if(!sb||!sb.functions)throw new Error('Public data service unavailable');
  var response=await sb.functions.invoke('veganfarm-public-applications',{body:{action:'list_funding_dashboard'}});
  if(response.error||!response.data||response.data.ok!==true)throw new Error('Approved appeal list unavailable');
  cache=(Array.isArray(response.data.appeals)?response.data.appeals:[]).filter(function(a){
   return a&&a.appeal_kind==='Fund Grant'&&['approved','assistance_provided'].includes(String(a.status||'').toLowerCase());
  });
  cacheTime=Date.now();return cache;
 })();
 try{return await loading;}finally{loading=null;}
}
async function render(){
 var route=decodeURIComponent((location.hash||'#home').slice(1).split('?')[0]),project=projects[route];
 if(!project)return;
 var detail=app.querySelector('.vf-lx-appeal-detail');if(!detail||detail.querySelector('.vf-approved-project-cases'))return;
 var panel=element('section','vf-approved-project-cases');panel.setAttribute('aria-label','Founder-approved Fund Grant appeals');
 panel.dataset.vfProject=project;
 panel.appendChild(element('h3','', 'Founder-approved assistance requests'));
 panel.appendChild(element('p','vf-approved-note','Only requests approved through the existing Founder review process appear here. Personal documents stay private.'));
 var body=element('div','vf-approved-project-grid');body.setAttribute('aria-live','polite');body.appendChild(element('p','vf-approved-note','Checking approved requests…'));panel.appendChild(body);
 detail.appendChild(panel);
 try{
  var rows=(await getPublished()).filter(function(a){return category(a.type||a.title)===project;});
  if(!panel.isConnected||projects[decodeURIComponent((location.hash||'#home').slice(1))]!==project)return;
  body.replaceChildren();
  if(!rows.length){body.appendChild(element('p','vf-approved-note','No Founder-approved Fund Grant appeals are currently listed for this project.'));return;}
  rows.forEach(function(a){
   var card=element('article','vf-approved-project-card');
   card.appendChild(element('strong','',a.title||a.type||'Approved assistance request'));
   card.appendChild(element('p','', [String(a.location||''),String(a.status||'approved').replace(/_/g,' ')].filter(Boolean).join(' · ')));
   var link=element('a','','View verified funding details');link.href='#funding';card.appendChild(link);body.appendChild(card);
  });
 }catch(error){if(panel.isConnected){body.replaceChildren(element('p','vf-approved-note','Approved requests could not be loaded. Please revisit this project page.'));}}
}
function schedule(){clearTimeout(timer);timer=setTimeout(render,180);}
new MutationObserver(function(records){if(records.some(function(r){return r.target===app;}))schedule();}).observe(app,{childList:true});
window.addEventListener('hashchange',schedule);
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',schedule,{once:true});else schedule();
})();
