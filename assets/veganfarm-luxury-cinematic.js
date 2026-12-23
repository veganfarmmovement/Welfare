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
function refreshProjectAppealFeed(project,id){
 var host=document.getElementById(id);if(!host||host.dataset.loading==='1'||document.hidden)return;
 var sb=window.vfSupabase;if(!sb){host.innerHTML='<p class="note">Approved public cases are temporarily unavailable.</p>';return;}
 host.dataset.loading='1';
 sb.functions.invoke('veganfarm-public-applications',{body:{action:'list_funding_dashboard'}}).then(function(r){
  if(r.error||!r.data||r.data.ok!==true)throw r.error||new Error('Public cases unavailable');
  var rows=(r.data.appeals||[]).filter(function(x){return String(x.project||x.support_category||'Animal Welfare')===project&&x.publication==='published'&&x.support_completed!==true&&x.completed!==true&&x.appeal_kind!=='Fund Grant';});
  host.innerHTML=rows.length?'<div class="vf-lx-appeal-case-list">'+rows.map(function(c){var updates=Array.isArray(c.updates)?c.updates:[];return '<article>'+(c.photo_url?'<img class="vf-lx-appeal-case-photo" src="'+esc(c.photo_url)+'" alt="'+esc(c.title||'Welfare case')+' — approved case photograph" loading="lazy" decoding="async">':'')+'<span>'+esc(c.location||'Location not publicly specified')+'</span><strong>'+esc(c.title||'Welfare case')+'</strong><small>'+esc(c.case_code||c.reference||'')+' · '+esc(c.status||'Approved')+'</small>'+(Number(c.target_amount)>0?'<small>Founder-approved target: ₹'+Number(c.target_amount).toLocaleString('en-IN')+'</small>':'')+(updates.length?'<div class="vf-lx-public-updates"><b>Public progress updates</b>'+updates.map(function(u){return '<p>'+esc(u.note||'')+' <small>'+esc(String(u.created_at||'').slice(0,10))+'</small></p>';}).join('')+'</div>':'')+'</article>';}).join('')+'</div>':'<p class="note">There are no active public cases in this project at the moment. New cases appear here only after Founder approval and publication.</p>';
 }).catch(function(){host.innerHTML='<p class="note">Approved public cases could not be loaded. Please refresh the page.</p>';}).finally(function(){var current=document.getElementById(id);if(current)current.dataset.loading='0';});
}
function bindProjectAppealRealtime(sb){
 if(window.__vfProjectAppealRealtimeBound||!sb||typeof sb.channel!=='function')return;
 window.__vfProjectAppealRealtimeBound=true;
 try{
  var seen=window.__vfPublicCaseEventVersions||(window.__vfPublicCaseEventVersions=new Set());
  var channel=sb.channel('vf-public-case-feed')
   .on('postgres_changes',{event:'*',schema:'public',table:'case_public_events'},function(payload){
    var row=payload&&payload.new;
    if(!row||row.is_public!==true||!row.id)return;
    var version=String(row.id)+':'+String(row.updated_at||row.created_at||'');
    if(seen.has(version))return;
    seen.add(version);
    if(seen.size>300)seen.delete(seen.values().next().value);
    refreshAllProjectAppealFeeds();
   })
   .subscribe(function(status){if(status==='CHANNEL_ERROR'||status==='TIMED_OUT'||status==='CLOSED'){window.__vfProjectAppealRealtimeBound=false;}});
  window.__vfProjectAppealRealtimeChannel=channel;
 }catch(e){window.__vfProjectAppealRealtimeBound=false;}
}
function refreshAllProjectAppealFeeds(){
 var feeds=window.__vfProjectAppealFeeds||{};
 Object.keys(feeds).forEach(function(id){if(document.getElementById(id))refreshProjectAppealFeed(feeds[id],id);});
}
function projectAppealList(project,id){
 if(!window.__vfProjectAppealFeeds)window.__vfProjectAppealFeeds={};
 window.__vfProjectAppealFeeds[id]=project;
 var sb=window.vfSupabase;
 bindProjectAppealRealtime(sb);
 if(!window.__vfProjectAppealRefreshBound){
  window.__vfProjectAppealRefreshBound=true;
  window.setInterval(refreshAllProjectAppealFeeds,15000);
  document.addEventListener('visibilitychange',function(){if(!document.hidden)refreshAllProjectAppealFeeds();});
 }
 setTimeout(function(){refreshProjectAppealFeed(project,id);},120);
 return '<div class="vf-lx-project-case-feed" id="'+esc(id)+'" aria-live="polite"><p class="note">Loading Founder-approved public cases…</p></div>';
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
 '<section class="vf-lx-education vf-lx-education-editorial"><div class="vf-lx-education-image" aria-hidden="true"><div class="vf-lx-education-monogram">A<span>·</span></div><div class="vf-lx-education-image-caption">MARATHA AASHRAM<br>VIRAR · MAHARASHTRA</div></div><div class="vf-lx-education-copy"><span class="vf-lx-kicker">IN-PERSON LEARNING · VIRAR</span><h2>Learning creates <em>possibility.</em></h2><p>VEGANFARM supports free English-speaking classes conducted in person at Maratha Aashram, Virar. Programme updates are shared when confirmed.</p><a class="vf-lx-link" href="#aashram-education-appeals">Explore the education appeal ↗</a></div></section>'+
 '<section class="vf-lx-final-cta"><div class="vf-lx-shell vf-lx-reveal"><span class="vf-lx-kicker">BE PART OF THE WORK</span><h2>Make compassion <em>practical.</em></h2><p>Support an active appeal, volunteer your time or contact the movement with a question.</p><div class="vf-lx-actions"><a class="vf-lx-btn vf-lx-btn-primary" href="#donate">Support the work ↗</a><a class="vf-lx-btn vf-lx-btn-ghost" href="#volunteer">Volunteer with us ↗</a></div></div></section>'+
 '<p class="vf-lx-photo-note vf-lx-shell">Project information is published when confirmed. Editorial panels are graphic design elements, not documentary photographs.</p></div>';
}
P.appeals=function(){return head('Appeals','Explore the three areas of VEGANFARM Movement. Each initiative has its own purpose and project information.')+S('<div class="vf-lx-appeal-index"><a class="vf-lx-appeal-row" href="#animal-welfare-appeals"><span>01</span><div><small>ANIMAL WELFARE</small><h2>Care when it matters.</h2><p>Explore public rescue cases and case-specific veterinary support.</p></div><b>Explore ↗</b></a><a class="vf-lx-appeal-row" href="#social-welfare-appeals"><span>02</span><div><small>SOCIAL WELFARE</small><h2>Practical community support.</h2><p>Review the initiative and contact the movement about confirmed needs.</p></div><b>Explore ↗</b></a><a class="vf-lx-appeal-row" href="#aashram-education-appeals"><span>03</span><div><small>AASHRAM EDUCATION</small><h2>Learning with opportunity.</h2><p>Support free, in-person English-speaking classes at Maratha Aashram.</p></div><b>Explore ↗</b></a></div>')};
P['animal-welfare-appeals']=function(){var list=projectAppealList('Animal Welfare','vf-lx-animal-cases');return head('Animal Welfare Appeals','Support independent rescuers through case-specific veterinary assistance.')+S('<div class="vf-lx-appeal-detail"><div class="vf-lx-appeal-visual vf-lx-appeal-visual-animal" aria-hidden="true"><span class="vf-lx-appeal-visual-index">01 / 03</span><strong class="vf-lx-appeal-visual-title">ANIMAL<br>WELFARE</strong><small class="vf-lx-appeal-visual-caption">RESCUE · TREATMENT · DIGNITY</small></div><span class="vf-lx-kicker">ANIMAL WELFARE</span><h2>Every case deserves <em>care and clarity.</em></h2><p>VEGANFARM supports genuine independent rescuers when verified veterinary treatment costs are difficult to meet. Public case details and updates are shown only after review.</p><h3>Public rescue cases</h3>'+list+'<p class="note">Treatment support is assessed case by case. Please review the beneficiary and payment disclosure on the Donate page before making a contribution.</p><a class="vf-lx-btn vf-lx-btn-primary" href="#donate" onclick="dcat=\'Animal Welfare\';dtg=\'Animal Medical Assistance\'">Review contribution steps ↗</a></div>')};
P['aashram-education-appeals']=function(){var active=projectAppealList('English Speaking Classes','vf-lx-education-cases');return head('Aashram Education Appeals','Free in-person English-speaking classes at Maratha Aashram, Virar.')+S('<div class="vf-lx-appeal-detail vf-lx-appeal-education"><div class="vf-lx-appeal-visual vf-lx-appeal-visual-education" aria-hidden="true"><span class="vf-lx-appeal-visual-index">03 / 03</span><strong class="vf-lx-appeal-visual-title">LEARNING</strong><small class="vf-lx-appeal-visual-caption">MARATHA AASHRAM · VIRAR</small></div><span class="vf-lx-kicker">EDUCATION · MARATHA AASHRAM</span><h2>Confidence grows through <em>practice.</em></h2><p>VEGANFARM supports free English-speaking classes conducted in person at Maratha Aashram, Virar. The programme is supported through a teaching team and learning activities.</p><div class="vf-lx-appeal-facts"><div><small>FORMAT</small><strong>In person</strong></div><div><small>LOCATION</small><strong>Maratha Aashram, Virar</strong></div><div><small>PROGRAMME</small><strong>Free English-speaking classes</strong></div></div><p>Classroom photographs, participation updates and specific educational requirements will be shared when verified and approved for publication. No student images or personal details are published here without appropriate permission.</p><h3>Current approved education cases</h3>'+active+'<a class="vf-lx-btn vf-lx-btn-primary" href="#donate" onclick="dcat=\'Human Welfare\';dtg=\'Aashram Education Support\'">Review contribution steps ↗</a><a class="vf-lx-link" href="#education">Read education project details ↗</a></div>')};
P['social-welfare-appeals']=function(){var active=projectAppealList('Social Welfare','vf-lx-social-cases');return head('Social Welfare Appeals','Community support and practical welfare initiatives.')+S('<div class="vf-lx-appeal-detail vf-lx-appeal-social"><div class="vf-lx-appeal-visual vf-lx-appeal-visual-social" aria-hidden="true"><span class="vf-lx-appeal-visual-index">02 / 03</span><strong class="vf-lx-appeal-visual-title">COMMUNITY</strong><small class="vf-lx-appeal-visual-caption">PRACTICAL SUPPORT · DIGNITY</small></div><span class="vf-lx-kicker">SOCIAL WELFARE</span><h2>Support that respects <em>people and dignity.</em></h2><p>VEGANFARM shares information about community welfare initiatives and confirmed project requirements. Beneficiary stories, photographs and personal information are published only with appropriate consent.</p><div class="vf-lx-appeal-facts"><div><small>APPROACH</small><strong>Practical support</strong></div><div><small>REPORTING</small><strong>Confirmed updates</strong></div><div><small>PRIVACY</small><strong>Consent-led stories</strong></div></div><p>For current project requirements or collaboration enquiries, contact the movement before making a contribution. Do not assume that funds routed to another legal entity are automatically allocated to this initiative.</p><h3>Current approved social-welfare cases</h3>'+active+'<a class="vf-lx-btn vf-lx-btn-primary" href="#contact">Ask about current needs ↗</a><a class="vf-lx-link" href="#projects">View project information ↗</a></div>')};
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