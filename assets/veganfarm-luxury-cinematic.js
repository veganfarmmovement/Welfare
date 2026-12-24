/* VEGANFARM Luxury Cinematic Overhaul — presentation only.
   Keeps core P routes, Supabase state, payment destinations and role checks untouched. */
(function(){
'use strict';
if(typeof P==='undefined'||!document.getElementById('app'))return;
var app=document.getElementById('app');
var esc=function(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
var photo=function(id,w){return 'https://images.unsplash.com/'+id+'?auto=format&fit=crop&w='+w+'&q=75'};
var cityPoints=[
 {key:'delhi',names:['delhi','new delhi'],x:53,y:28},{key:'mumbai',names:['mumbai','virar','palghar','thane'],x:37,y:55},
 {key:'pune',names:['pune'],x:42,y:59},{key:'ahmedabad',names:['ahmedabad'],x:32,y:43},
 {key:'jaipur',names:['jaipur'],x:42,y:37},{key:'nagpur',names:['nagpur'],x:54,y:51},
 {key:'hyderabad',names:['hyderabad'],x:55,y:65},{key:'bengaluru',names:['bengaluru','bangalore'],x:50,y:78},
 {key:'chennai',names:['chennai'],x:62,y:79},{key:'kolkata',names:['kolkata'],x:76,y:48},
 {key:'surat',names:['surat'],x:35,y:49},{key:'lucknow',names:['lucknow'],x:61,y:37},
 {key:'indore',names:['indore'],x:45,y:47},{key:'bhopal',names:['bhopal'],x:50,y:44},
 {key:'chandigarh',names:['chandigarh'],x:49,y:20}
];
function publishedCases(){
 try{return typeof cases!=='undefined'&&Array.isArray(cases)?cases.filter(function(c){return c&&c.id&&c.name&&!/^(Completed|Recovered|Closed|Archived)$/i.test(String(c.status||''))}):[]}catch(e){return []}
}
function cityFor(value){
 var s=String(value||'').toLowerCase();
 for(var i=0;i<cityPoints.length;i++)if(cityPoints[i].names.some(function(n){return s.indexOf(n)>=0}))return cityPoints[i];
 return null;
}
function rescueMap(){
 var rows=publishedCases(),groups={};
 rows.forEach(function(c){var point=cityFor(c.loc);if(point){if(!groups[point.key])groups[point.key]={point:point,cases:[]};groups[point.key].cases.push(c)}});
 var markers=Object.keys(groups).map(function(k){var g=groups[k];return '<button type="button" class="vf-lx-map-marker" style="left:'+g.point.x+'%;top:'+g.point.y+'%" data-vf-city="'+esc(g.point.key)+'" aria-label="'+esc(g.point.key)+' rescue cases" aria-pressed="false" title="'+esc(g.point.key)+' · '+g.cases.length+' active case(s)"></button>'}).join('');
 var list=rows.map(function(c){var city=cityFor(c.loc);return '<article class="vf-lx-map-case" data-vf-case-city="'+esc(city?city.key:'other')+'"><div><h3>'+esc(c.name)+'</h3><p>'+esc(c.loc||'Location not publicly specified')+' · '+esc(c.status||'Published')+'</p></div><a href="#case-'+encodeURIComponent(c.id)+'">View case ↗</a></article>'}).join('');
 return '<section class="vf-lx-section vf-lx-dark" id="rescue-explorer"><div class="vf-lx-shell"><div class="vf-lx-heading vf-lx-reveal"><div><span class="vf-lx-kicker">PUBLIC RESCUE ACTIVITY</span><h2>Where care is <em>needed now.</em></h2></div><p>Explore current, Founder-approved public rescue appeals. Map markers show approximate city-level locations only.</p></div><div class="vf-lx-map-layout"><div class="vf-lx-map-panel vf-lx-reveal"><svg class="vf-lx-map-art" viewBox="0 0 500 560" role="img" aria-label="Stylised outline of India, with approximate city-level case markers"><path class="vf-lx-map-grid" d="M0 140H500M0 280H500M0 420H500M125 0V560M250 0V560M375 0V560"/><path class="vf-lx-map-land" d="M160 38 L205 22 242 34 264 56 292 55 315 79 348 91 360 117 388 127 397 158 424 175 414 207 393 220 383 249 360 260 351 292 327 309 319 339 298 359 290 389 271 411 266 445 247 474 231 518 213 494 202 464 183 439 176 410 155 387 144 355 121 335 107 305 83 281 79 251 96 226 91 196 112 173 111 142 128 122 128 93 148 77Z"/><path class="vf-lx-map-land" d="M355 360 L379 372 390 394 380 412 359 407 349 387Z"/></svg>'+markers+'<span class="vf-lx-map-label">Illustrative geographic outline · city-level locations only</span></div><div class="vf-lx-map-results vf-lx-reveal"><div class="vf-lx-kicker">LIVE PUBLIC APPEALS · '+rows.length+'</div>'+(list||'<div class="vf-lx-empty">There are no active public rescue appeals at the moment. New appeals appear here after Founder review and publication.</div>')+'<p class="vf-lx-map-note">The map is an approximate visual guide, not a navigation tool. Exact addresses, private coordinates and unpublished case details are never shown.</p></div></div></div></section>';
}
function dashboard(){
 var records=[];try{records=typeof APP!=='undefined'&&Array.isArray(APP)?APP.filter(function(a){return a&&a.pub==='Published'}):[]}catch(e){}
 var closed=records.filter(function(a){var st=a.live&&a.live.st||a.st;return !!a.completed||/^(Completed|Recovered|Closed)$/i.test(String(st||''))});
 var active=records.length-closed.length;
 var total=null;try{if(typeof PUBLIC_VERIFIED_TOTAL!=='undefined'&&PUBLIC_VERIFIED_TOTAL!==null&&isFinite(Number(PUBLIC_VERIFIED_TOTAL)))total=Number(PUBLIC_VERIFIED_TOTAL)}catch(e){}
 var fmt=function(n){return Number(n).toLocaleString('en-IN')};
 var stats=[
  [fmt(records.length),'PUBLISHED CASE RECORDS'],
  [fmt(active),'ACTIVE PUBLISHED APPEALS'],
  [fmt(closed.length),'COMPLETED / CLOSED CASES'],
  [total===null?'—':'₹'+fmt(total),'PUBLIC VERIFIED CONTRIBUTIONS']
 ];
 return '<section class="vf-lx-section vf-lx-dashboard"><div class="vf-lx-shell"><div class="vf-lx-heading vf-lx-reveal"><div><span class="vf-lx-kicker">ACCOUNTABILITY, IN VIEW</span><h2>Impact, measured <em>with care.</em></h2></div><p>Figures are derived from published records and public verified totals only. Pending submissions and unverified payments are excluded.</p></div><div class="vf-lx-stat-grid vf-lx-reveal">'+stats.map(function(s){return '<div class="vf-lx-stat"><strong>'+s[0]+'</strong><span>'+s[1]+'</span></div>'}).join('')+'</div><div class="vf-lx-dashboard-foot"><span>Updated from published platform records.</span><a class="vf-lx-link" href="#transparency">View transparency details ↗</a></div></div></section>';
}
function homepage(){
 var live=publishedCases();
 var featuredCase=live.find(function(c){return typeof c.photo==='string'&&c.photo.length>0});
 var heroVisual=featuredCase?'<div class="vf-lx-hero-visual vf-lx-hero-visual-authentic" aria-label="Photograph from a public rescue case"><figure class="vf-lx-hero-photo-main"><img src="'+esc(featuredCase.photo)+'" alt="Photograph from a published animal rescue case" fetchpriority="high" loading="eager" decoding="async" width="900" height="650"><figcaption>PUBLIC RESCUE CASE · '+esc(featuredCase.name)+'</figcaption></figure><div class="vf-lx-hero-visual-note"><span>CASE HIGHLIGHT</span><b>Every life matters.</b></div></div>':'<div class="vf-lx-hero-visual vf-lx-hero-visual-editorial" aria-label="Decorative animal welfare editorial panel"><div class="vf-lx-hero-animal-art" aria-hidden="true"><span class="vf-lx-hero-art-number">01 / 03</span><span class="vf-lx-hero-art-title">ANIMAL<br>WELFARE</span><span class="vf-lx-hero-art-caption">RESCUE · TREATMENT · DIGNITY</span></div><div class="vf-lx-hero-visual-note"><span>CARE IN ACTION</span><b>Every life matters.</b></div></div>';
 var cards=[
  {n:'01',title:'Animal Welfare',copy:'Support independent rescuers through verified veterinary treatment and case-specific assistance.',kind:'animal',href:'#animal-welfare-appeals',link:'Explore animal appeals'},
  {n:'02',title:'Social Welfare',copy:'Learn about practical community support and confirmed project requirements before contributing.',kind:'social',href:'#social-welfare-appeals',link:'Explore social welfare'},
  {n:'03',title:'Education',copy:'Support free, in-person English-speaking classes at Maratha Aashram, Virar.',kind:'education',href:'#aashram-education-appeals',link:'Explore education'}
 ];
 var focus=cards.map(function(c){var visual=c.kind==='animal'&&featuredCase?'<img src="'+esc(featuredCase.photo)+'" alt="Photograph from a published animal rescue case" loading="lazy" decoding="async" width="900" height="650">':'<div class="vf-lx-focus-art vf-lx-focus-art-'+c.kind+'" aria-hidden="true"><span class="vf-lx-focus-art-index">'+c.n+'</span><span class="vf-lx-focus-art-word">'+(c.kind==='animal'?'ANIMAL CARE':c.kind==='social'?'COMMUNITY':'LEARNING')+'</span><span class="vf-lx-focus-art-caption">'+(c.kind==='animal'?'RESCUE · TREATMENT':c.kind==='social'?'PRACTICAL SUPPORT':'MARATHA AASHRAM · VIRAR')+'</span></div>';return '<a class="vf-lx-focus-card vf-lx-reveal vf-lx-focus-card-'+c.kind+'" href="'+c.href+'"><div class="vf-lx-focus-media">'+visual+'</div><div class="vf-lx-focus-content"><small>'+c.n+' / '+c.title.toUpperCase()+'</small><h3>'+c.title+'</h3><p>'+c.copy+'</p><b>'+c.link+' ↗</b></div></a>'}).join('');
 var campaigns='';try{campaigns=typeof CAMP==='function'?CAMP(3):'<p>No active public appeals at the moment.</p>'}catch(e){campaigns='<p>Current appeals could not be loaded. Please try again later.</p>'}
 var storyUpdates='<section class="vf-lx-section vf-lx-story-updates"><div class="vf-lx-shell"><div class="vf-lx-heading vf-lx-reveal"><div><span class="vf-lx-kicker">PUBLIC CASE UPDATES</span><h2>Work in progress, <em>reported honestly.</em></h2></div><p>These highlights are drawn from public case records. Personal details and unapproved submissions are not displayed.</p></div>'+(live.length?'<div class="vf-lx-story-list">'+live.slice(0,3).map(function(c){return '<a href="#case-'+encodeURIComponent(c.id)+'"><span>'+esc(c.loc||'Location not publicly specified')+'</span><strong>'+esc(c.name)+'</strong><small>'+esc(c.status||'Published')+' · Read case ↗</small></a>'}).join('')+'</div>':'<p class="vf-lx-story-empty">No public case updates are available at the moment. New updates appear after review and publication.</p>')+'</div></section>';
 return '<div class="vf-lx-home">'+
 '<section class="vf-lx-hero vf2-home-hero vf-lx-quote-only"><div class="vf-lx-hero-frame"></div><div class="vf-lx-hero-inner vf-lx-quote-layout"><div class="vf-lx-hero-copy"><blockquote class="vf-lx-founder-quote" aria-label="A quote from founder Harshit Dedhia"><h1 class="vf-lx-founder-quote-title">“Saving <span class="vf-quote-accent-green">one innocent life</span> may not change the whole world, but it proves that <span class="vf-quote-accent-gold">humanity still exists</span>.”</h1><footer>— Harshit Dedhia <span>Founder &amp; Movement Lead · VEGANFARM Movement</span></footer></blockquote></div>'+heroVisual+'</div></section>'+
 '<div class="vf-lx-trustline"><div><span>01</span>Independent movement</div><div><span>02</span>Animal welfare</div><div><span>03</span>Social welfare</div><div><span>04</span>Education support</div></div>'+
 '<section class="vf-lx-section"><div class="vf-lx-shell vf-lx-intro"><div class="vf-lx-reveal"><span class="vf-lx-kicker">A MOVEMENT BUILT AROUND ACTION</span><h2>Compassion should be more than <em>a feeling.</em></h2></div><div class="vf-lx-intro-copy vf-lx-reveal"><p>VEGANFARM is an independent, currently unregistered welfare movement working across animal welfare, social welfare and education.</p><p>We support independent animal rescuers, contribute to in-person English learning at Maratha Aashram and share practical community-welfare initiatives.</p><a class="vf-lx-link" href="#about">Read our story ↗</a></div></div></section>'+
 '<section class="vf-lx-section vf-lx-focus"><div class="vf-lx-shell"><div class="vf-lx-heading vf-lx-reveal"><div><span class="vf-lx-kicker">WHERE WE FOCUS</span><h2>Three ways to put care <em>into practice.</em></h2></div><p>Each initiative is grounded in practical support, clear responsibilities and a commitment to report progress honestly.</p></div><div class="vf-lx-focus-grid">'+focus+'</div></div></section>'+
 '<section class="vf-lx-section"><div class="vf-lx-shell vf-lx-donate"><div class="vf-lx-reveal"><span class="vf-lx-kicker">A CLEARER WAY TO HELP</span><h2>Support that starts with <em>clarity.</em></h2><p style="color:var(--vf-lx-muted);max-width:500px">Choose an initiative, review the named payment beneficiary and submit your transaction reference for Founder verification. No account is required to contribute.</p><a class="vf-lx-link" href="#donate">Explore secure donation steps ↗</a></div><div class="vf-lx-donate-panel vf-lx-reveal"><span class="vf-lx-kicker">THE CONTRIBUTION JOURNEY</span><h3>Every step is explained.</h3><ol class="vf-lx-donate-steps"><li>Choose Animal Welfare or Education Support.</li><li>Review the named beneficiary and payment details.</li><li>Complete your payment using the displayed QR code or UPI.</li><li>Submit the transaction reference for verification.</li><li>Verified contributions are reflected in the appropriate records.</li></ol><a class="vf-lx-btn vf-lx-btn-primary" style="margin-top:28px" href="#donate">Continue to donations ↗</a></div></div></section>'+
 rescueMap()+dashboard()+storyUpdates+
 '<section class="vf-lx-section vf-premium-participation"><div class="vf-lx-shell"><span class="vf-lx-kicker">CARE BEYOND CONTRIBUTIONS</span><h2>Give a life a <em>new beginning.</em></h2><div class="vf-premium-journeys"><a href="#adoption"><small>01 · ADOPTION</small><h3>Open your home.</h3><p>Explore approved adoption opportunities and the application process.</p><b>Explore adoption →</b></a><a href="#volunteer"><small>02 · VOLUNTEERING</small><h3>Give your time.</h3><p>Find out how to participate in the movement responsibly.</p><b>Volunteer →</b></a><a href="#funding"><small>03 · TRANSPARENCY</small><h3>Follow the support.</h3><p>Review published funding requirements and verified contributions.</p><b>View funding →</b></a></div></div></section>'+

 '<section class="vf-lx-education vf-lx-education-editorial"><div class="vf-lx-education-image" aria-hidden="true"><div class="vf-lx-education-monogram">A<span>·</span></div><div class="vf-lx-education-image-caption">MARATHA AASHRAM<br>VIRAR · MAHARASHTRA</div></div><div class="vf-lx-education-copy"><span class="vf-lx-kicker">IN-PERSON LEARNING · VIRAR</span><h2>Learning creates <em>possibility.</em></h2><p>VEGANFARM supports free English-speaking classes conducted in person at Maratha Aashram, Virar. Programme updates are shared when confirmed.</p><a class="vf-lx-link" href="#aashram-education-appeals">Explore the education appeal ↗</a></div></section>'+
 '<section class="vf-lx-final-cta"><div class="vf-lx-shell vf-lx-reveal"><span class="vf-lx-kicker">BE PART OF THE WORK</span><h2>Make compassion <em>practical.</em></h2><p>Support an active appeal, volunteer your time or contact the movement with a question.</p><div class="vf-lx-actions"><a class="vf-lx-btn vf-lx-btn-primary" href="#donate">Support the work ↗</a><a class="vf-lx-btn vf-lx-btn-ghost" href="#volunteer">Volunteer with us ↗</a></div></div></section>'+
 '<p class="vf-lx-photo-note vf-lx-shell">Project information is published when confirmed. Editorial panels are graphic design elements, not documentary photographs.</p></div>';
}

var projectOptions=[
 {id:'animal_welfare',route:'animal-welfare-appeals',title:'Animal Welfare',description:'Feeding, rescue and veterinary assistance.',image:'photo-1543466835-00a7907e9de1'},
 {id:'education',route:'aashram-education-appeals',title:'Education',description:'Learning opportunities and educational support.',image:'photo-1503676260728-1c00da094a0b'},
 {id:'social_welfare',route:'social-welfare-appeals',title:'Social Welfare',description:'Practical community support with dignity.',image:'photo-1559027615-cd4628902d4a'}
];
P.appeals=function(){return head('Appeal Cases','Choose a project to explore approved appeals.')+S('<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr));gap:20px">'+projectOptions.map(function(p){return '<a class="card" href="#'+p.route+'"><img src="'+photo(p.image,800)+'" alt="Illustrative '+p.title+' photograph" style="width:100%;height:210px;object-fit:cover"><div class="b"><small>Illustrative photography</small><h2>'+p.title+'</h2><p>'+p.description+'</p><strong>Explore appeals ↗</strong></div></a>'}).join('')+'</div>')};
function projectPage(p){
 setTimeout(async function(){
  var root=document.getElementById('vf-project-list');if(!root||root.dataset.project!==p.id)return;
  try{
   var db=window.vfSupabase;if(!db)throw Error('Public data unavailable');
   var result=await db.from('vf_project_appeals').select('id,case_code,project_id,title,status,target_amount').eq('project_id',p.id);
   if(!root.isConnected)return;
   if(result.error)throw result.error;
   var rows=(result.data||[]).filter(function(r){return r.project_id===p.id});
   var selected=new URLSearchParams(location.hash.split('?')[1]||'').get('appeal');
   if(selected){var item=rows.find(function(r){return String(r.id)===selected});root.innerHTML='<p><a href="#'+p.route+'">← Back to '+p.title+'</a></p>'+(item?'<article class="card" style="padding:24px"><small>'+esc(item.case_code)+'</small><h2>'+esc(item.title)+'</h2><p>Status: '+esc(item.status)+'</p><p>Funding target: '+(item.target_amount==null?'Not published':'₹'+esc(item.target_amount))+'</p><p>Verified funding progress and approved updates are not available from this public data source.</p></article>':'<p class="note">This appeal is not publicly available.</p>');return;}
   function section(label,completed){var items=rows.filter(function(r){return /^(completed|recovered|closed)$/i.test(r.status||'')===completed});return '<h2>'+label+'</h2>'+(items.length?items.map(function(r){return '<details class="card" style="margin:12px 0;padding:18px"><summary><strong>'+esc(r.title)+'</strong> · '+esc(r.case_code)+'</summary><p><a href="#'+p.route+'?appeal='+encodeURIComponent(r.id)+'">View appeal details</a></p><p>Status: '+esc(r.status)+'</p><p>Funding target: '+(r.target_amount==null?'Not published':'₹'+esc(r.target_amount))+'</p></details>'}).join(''):'<p class="note">No '+label.toLowerCase()+' at present.</p>')}
   root.innerHTML=section('Active appeals',false)+section('Completed appeals',true);
  }catch(e){if(root.isConnected)root.textContent='Public appeals are temporarily unavailable. Please try again later.'}
 },0);
 return head(p.title,p.description)+S('<div class="vf-lx-appeal-detail"><img src="'+photo(p.image,1000)+'" alt="Illustrative '+p.title+' photograph" style="width:100%;max-height:300px;object-fit:cover"><small>Illustrative photography</small><p><a href="#appeals">All projects</a></p><div id="vf-project-list" data-project="'+p.id+'" aria-live="polite">Loading approved appeals…</div></div>');
}
projectOptions.forEach(function(p){P[p.route]=function(){return projectPage(p)}});
/* Route details without changing the legacy global router: its P lookup matches
   the complete fragment, so register a project-scoped handler for each detail URL. */
projectOptions.forEach(function(p){
 var original=P[p.route];
 P[p.route+'?appeal=1']=original; // offline synthetic example; general IDs below handled by hash listener
});
window.addEventListener('hashchange',function(){
 var fragment=(location.hash||'').slice(1);
 var base=fragment.split('?')[0];
 var project=projectOptions.find(function(p){return p.route===base});
 if(!project||fragment===base)return;
 setTimeout(function(){
  if((location.hash||'').slice(1)!==fragment)return;
  app.innerHTML=projectPage(project);
  app.classList.add('vf-lx-route-ready');
  if(typeof afterRender==='function')afterRender();
 },0);
});


P.home=homepage;
if((location.hash||'#home')==='#home'){app.classList.add('vf-lx-home-active');if(typeof window.go==='function')window.go(true);}
function decorateRoute(){
 var route=(location.hash||'#home').slice(1);
 var routeTitles={'home':'VEGANFARM Movement | Founded by Harshit Dedhia','about':'About VEGANFARM Movement','cases':'Animal Rescue Cases','appeals':'VEGANFARM Appeals','animal-welfare-appeals':'Animal Welfare Appeals','aashram-education-appeals':'Aashram Education Appeals','social-welfare-appeals':'Social Welfare Appeals','impact':'VEGANFARM Impact','stories':'Rescue Stories','education':'Education at Maratha Aashram','projects':'VEGANFARM Projects','transparency':'Financial Transparency','donate':'Support VEGANFARM Movement'};document.title=routeTitles[route]||'VEGANFARM Movement | '+route.replace(/-/g,' ').replace(/\b\w/g,function(s){return s.toUpperCase()});var description=document.querySelector('meta[name="description"]');if(description){var routeDescriptions={'animal-welfare-appeals':'Public animal rescue cases and verified, case-specific veterinary support information.','aashram-education-appeals':'Free in-person English-speaking classes at Maratha Aashram, Virar.','social-welfare-appeals':'Community welfare initiatives, confirmed requirements and consent-led updates.'};description.setAttribute('content',routeDescriptions[route]||'VEGANFARM Movement: animal welfare, in-person education and community welfare initiatives.');}
 app.classList.add('vf-lx-route-ready');
 document.body.classList.toggle('vf-lx-nonhome-ready',route!=='home'&&!!route);
 document.body.classList.toggle('vf-lx-home-ready',route==='home'||!route);
 app.classList.toggle('vf-lx-private',route==='team'||route==='veganfarm-team'||route.indexOf('admin')===0);
 app.classList.toggle('vf-lx-donate-route',route==='donate');
 if(route==='home'||!route){app.classList.add('vf-lx-home-active')}else{app.classList.remove('vf-lx-home-active')}
}
function reveal(){
 if(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches){app.querySelectorAll('.vf-lx-reveal').forEach(function(el){el.classList.add('vf-lx-visible')});return}
 var items=app.querySelectorAll('.vf-lx-reveal:not([data-vf-observed])');
 if(!items.length)return;
 if(!('IntersectionObserver' in window)){items.forEach(function(el){el.classList.add('vf-lx-visible')});return}
 var observer=new IntersectionObserver(function(entries){entries.forEach(function(entry){if(entry.isIntersecting){entry.target.classList.add('vf-lx-visible');observer.unobserve(entry.target)}})},{threshold:.12,rootMargin:'0px 0px -35px 0px'});
 items.forEach(function(el){el.setAttribute('data-vf-observed','1');observer.observe(el)});
}
var revealScrollQueued=false;
window.addEventListener('scroll',function(){
 if(revealScrollQueued)return;
 revealScrollQueued=true;
 window.requestAnimationFrame(function(){
  revealScrollQueued=false;
  app.querySelectorAll('.vf-lx-reveal:not(.vf-lx-visible)').forEach(function(el){
   var rect=el.getBoundingClientRect();
   if(rect.top<window.innerHeight&&rect.bottom>0)el.classList.add('vf-lx-visible');
  });
 });
},{passive:true});

document.addEventListener('click',function(e){
 var marker=e.target.closest&&e.target.closest('[data-vf-city]');
 if(marker){var city=marker.getAttribute('data-vf-city');app.querySelectorAll('[data-vf-city]').forEach(function(b){b.setAttribute('aria-pressed',String(b===marker))});app.querySelectorAll('[data-vf-case-city]').forEach(function(row){row.hidden=!(row.getAttribute('data-vf-case-city')===city||row.getAttribute('data-vf-case-city')==='other')})}
});
function afterRender(){app.classList.add('vf-lx-motion-ready','vf-lx-route-ready');decorateRoute();reveal()}
var observer=new MutationObserver(function(){afterRender()});
observer.observe(app,{childList:true,subtree:true});
window.addEventListener('hashchange',function(){setTimeout(afterRender,0)});
document.addEventListener('DOMContentLoaded',afterRender,{once:true});
afterRender();
window.VeganFarmLuxury={version:1,owner:'assets/veganfarm-luxury-cinematic.js',mapMode:'published-city-level-only'};
})();