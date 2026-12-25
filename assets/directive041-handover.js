
/* Directive 041 – progressive photographic presentation layer.
   Existing routes, approvals, funding data, forms and role checks are untouched. */
(function(){
'use strict';
const root=document.getElementById('app'); if(!root)return;
const p='assets/directive041/photos/';
const routes={
'about':['About Us','Compassion is a responsibility we choose every day.','about.jpg','Explore the mission behind VEGANFARM Movement.'],
'cases':['Rescue & Appeal Cases','Every approved appeal represents a life worth protecting.','rescue-hero.jpg','See public rescue records and their verified status.'],
'appeals':['Appeal Cases','Explore meaningful ways to support genuine welfare needs.','dog-care.jpg','Choose a project and review its published appeal information.'],
'animal-welfare-appeals':['Animal Welfare','Care for lives that cannot ask for help.','cow-care.jpg','Rescue, treatment and compassionate support for animals.'],
'aashram-education-appeals':['Education','Every opportunity to learn can change a future.','learning.jpg','Education support and in-person learning at Maratha Aashram, Virar.'],
'education':['Education','Learning creates possibility.','learning.jpg','Support dignity through education and individual attention.'],
'social-welfare-appeals':['Social Welfare','A helping hand can restore dignity.','social-food.jpg','Practical and respectful support for people and communities.'],
'projects':['Our Welfare Projects','Three commitments. One movement for compassion.','cow-care.jpg','Animal welfare, education and social support.'],
'impact':['Our Impact','Transparency matters as much as action.','volunteer.jpg','Only verified and approved project records are reflected here.'],
'transparency':['Transparency','Every contribution deserves clarity.','community.jpg','Explore public records without exposing private financial evidence.'],
'donate':['Support Our Work','Give with care. Support with clarity.','support.jpg','Use the existing contribution process; payments require separate confirmation.'],
'fund-grant':['Fund Grant','Meaningful support begins with a clear purpose.','fund-grant-rupees.jpg','Explore available grant assistance information and approved applications.'],
'adoption':['Adoption','A loving home changes everything.','adoption.jpg','Explore approved animals and the existing adoption application process.'],
'volunteer':['Volunteer With Us','Compassion grows when people take part.','volunteer-welfare.jpg','Share your time and skills with animals and communities.'],
'contact':['Contact Us','Every act of kindness starts with a conversation.','about.jpg','Connect with the movement using our existing contact channels.'],
'stories':['Our Stories','Every story begins with someone who cared.','dog-care.jpg','Read public updates and verified stories.'],
'team':['Team Workspace','Support every appeal with care and accountability.','volunteer.jpg','Submit, review and follow up on requests through existing workflows.']
};
const quick=[['Animal Welfare','animal-welfare-appeals'],['Education','aashram-education-appeals'],['Social Welfare','social-welfare-appeals'],['Appeal Cases','appeals'],['Adoption','adoption'],['Volunteer','volunteer'],['Support Our Work','donate'],['Fund Grant','fund-grant'],['About','about'],['Contact','contact']];
const clean=(s)=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const welfareImages={
'fund-grant-rupees.jpg':{local:'assets/directive043/photos/fund-grant-rupees.jpg',remote:'https://images.pexels.com/photos/33813215/pexels-photo-33813215.jpeg?auto=compress&cs=tinysrgb&w=1400',fallback:p+'community.jpg'},
'volunteer-welfare.jpg':{local:'assets/directive043/photos/volunteer-welfare.jpg',remote:'https://images.pexels.com/photos/6646877/pexels-photo-6646877.jpeg?auto=compress&cs=tinysrgb&w=1400',fallback:p+'volunteer.jpg'},
'social-food.jpg':{local:'assets/directive043/photos/social-food.jpg',remote:'https://images.pexels.com/photos/6995220/pexels-photo-6995220.jpeg?auto=compress&cs=tinysrgb&w=1400',fallback:p+'community.jpg'},
'social-stationery.jpg':{local:'assets/directive043/photos/social-stationery.jpg',remote:'https://images.pexels.com/photos/8363564/pexels-photo-8363564.jpeg?auto=compress&cs=tinysrgb&w=1400',fallback:p+'learning.jpg'}
};
const photo=(f,alt,priority)=>{
 const asset=welfareImages[f];
 const path=asset?asset.local:p+f;
 const backup=asset?' onerror="if(!this.dataset.vf43Fallback){this.dataset.vf43Fallback=\'remote\';this.src=\''+asset.remote+'\'}else if(this.dataset.vf43Fallback!==\'local\'){this.dataset.vf43Fallback=\'local\';this.src=\''+asset.fallback+'\'}else{this.classList.add(\'vf41-photo-error\')}"':' onerror="this.classList.add(\'vf41-photo-error\');this.alt=\'Illustrative photo unavailable\'"';
 return '<img src="'+path+'" alt="'+clean(alt)+'" '+(priority?'fetchpriority="high" loading="eager"':'loading="lazy"')+' decoding="async"'+backup+'>';
};
const nav=(items)=>items.map(([text,id])=>'<a href="#'+id+'">'+clean(text)+'</a>').join('');
function home(){
 const home=root.querySelector('.vf-lx-home');
 if(!home||home.querySelector('.vf41-home-quicknav'))return;
 const hero=home.querySelector('.vf-lx-hero-visual-editorial');
 if(hero){
  hero.innerHTML='<figure class="vf41-hero-figure">'+photo('dog-care.jpg','Illustrative photograph of a dog, not an actual VEGANFARM case',true)+'<figcaption>Every life deserves compassion <small>Illustrative licensed photography · not a case record</small></figcaption></figure>';
 }
 const projectPics=['dog-care.jpg','social-food.jpg','learning.jpg'];
 [...home.querySelectorAll('.vf-lx-focus-media')].forEach((media,i)=>{
  if(i<3&&!media.querySelector('img')){
   media.insertAdjacentHTML('afterbegin',photo(projectPics[i],['Illustrative dog portrait','Illustrative community volunteer scene','Illustrative learning scene'][i],false).replace('<img ','<img class="vf41-card-photo" '));
   media.insertAdjacentHTML('beforeend','<span class="vf41-photo-credit">Illustrative photography</span>');
  }
 });
 const trust=home.querySelector('.vf-lx-trustline');
 if(trust)trust.insertAdjacentHTML('afterend','<div class="vf41-home-quicknav" role="navigation" aria-label="Explore all welfare sections">'+nav(quick)+'</div>');
 const focus=home.querySelector('.vf-lx-focus');
 if(focus)focus.insertAdjacentHTML('afterend','<section class="vf41-feature" aria-label="Animal welfare and kindness"><div class="vf41-feature-grid"><figure>'+photo('cow-care.jpg','Illustrative photograph of a cow, representing compassionate animal care',false)+'<figcaption>Illustrative editorial image · not a VEGANFARM project photograph</figcaption></figure><div class="vf41-feature-copy"><span>JEEVDAYA · COMPASSION IN ACTION</span><h2>Every life has <em>immeasurable value.</em></h2><p>From helping an injured street animal receive veterinary attention to supporting dignity and learning, our work begins with the belief that care should be practical, verifiable and humane.</p><p>Explore published appeals and understand what assistance is needed before offering support.</p><a class="vf41-btn" href="#animal-welfare-appeals">Explore animal welfare ↗</a></div></div></section>');
 const close=home.querySelector('.vf-lx-final-cta');
 if(close)close.insertAdjacentHTML('beforebegin','<section class="vf41-gallery" aria-label="Ways to get involved"><div class="vf41-gallery-inner"><div class="vf41-gallery-heading"><div><span class="vf41-page-kicker">CREATE A KINDER TOMORROW</span><h2>Compassion is something we do.</h2></div><p>Choose how to be part of our work. Images are licensed illustrations, not photographs of our beneficiaries.</p></div><div class="vf41-gallery-grid"><a href="#adoption">'+photo('adoption.jpg','Illustrative puppy available for a loving home',true)+'<span><small>OPEN YOUR HEART</small>Adoption ↗</span></a><a href="#volunteer">'+photo('volunteer-welfare.jpg','Illustrative stock photograph of volunteers wearing light T-shirts and carrying aid supplies',true)+'<span><small>GIVE YOUR TIME</small>Volunteering ↗</span></a><a href="#fund-grant">'+photo('fund-grant-rupees.jpg','Illustrative stock photograph of Indian rupee notes representing welfare funding',true)+'<span><small>MAKE SUPPORT MEANINGFUL</small>Fund Grant ↗</span></a></div></div></section>');
 const education=home.querySelector('.vf-lx-education-image');
 if(education&&!education.querySelector('img')){education.style.background='linear-gradient(90deg,#08271d22,#08271d66),url("'+p+'learning.jpg") center/cover';}
}
function other(id){
 const data=id==='team'?null:routes[id];
 if(!data||root.querySelector(':scope > .vf41-page-hero'))return;
 const [title,tagline,file,desc]=data;
 const links=(id==='team')?[['Founder Workspace','admin'],['Appeal Cases','appeals'],['Home','home']]:quick.filter(x=>x[1]!==id).slice(0,3);
 const banner='<section class="vf41-page-hero" aria-label="'+clean(title)+' photographic introduction">'+photo(file,'Illustrative photograph for '+title,true).replace('<img ','<img class="vf41-page-photo" ')+'<div class="vf41-page-copy"><span class="vf41-page-kicker">VEGANFARM MOVEMENT · CARE IN ACTION</span><h1>'+clean(title)+'</h1><p>'+clean(tagline)+'</p><p>'+clean(desc)+'</p><div class="vf41-page-links">'+nav(links)+'</div></div><small class="vf41-page-caption">Licensed illustrative photography · not a project record</small></section>';
 root.insertAdjacentHTML('afterbegin',banner);
 if(id==='volunteer'){
   const hero=root.querySelector(':scope > .vf41-page-hero');
   if(hero)hero.insertAdjacentHTML('beforeend','<div class="vf43-volunteer-mark" aria-label="VEGANFARM Volunteer illustrative apparel branding"><span class="vf43-shirt-icon" aria-hidden="true">♧</span><b>VEGANFARM</b><small>VOLUNTEER · ILLUSTRATIVE UNIFORM CONCEPT</small></div>');
 }
 if(id==='fund-grant'){
   const hero=root.querySelector(':scope > .vf41-page-hero');
   if(hero)hero.insertAdjacentHTML('beforeend','<span class="vf43-fund-mark" aria-label="Indian rupee financial assistance concept">₹ · Financial Assistance</span>');
 }
 if(id==='social-welfare-appeals'){
   const hero=root.querySelector(':scope > .vf41-page-hero');
   if(hero)hero.insertAdjacentHTML('afterend','<section class="vf43-social-photo-strip" aria-label="Social welfare food and stationery photo illustrations"><figure>'+photo('social-food.jpg','Illustrative stock photograph of volunteers providing food supplies',false)+'<figcaption>Food and ration distribution <small>Illustrative stock photography</small></figcaption></figure><figure>'+photo('social-stationery.jpg','Illustrative stock photograph of children with coloured pencils and school supplies',false)+'<figcaption>Stationery and learning support <small>Illustrative stock photography</small></figcaption></figure></section>');
 }
}
let pending=false;
function decorate(){
 pending=false;
 const id=decodeURIComponent((location.hash||'#home').slice(1).split('?')[0]);
 try{if(id==='home')home();else{other(id)}}catch(e){console.warn('Presentation enhancement unavailable',e)}
}
function schedule(){if(!pending){pending=true;setTimeout(decorate,80)}}
const observer=new MutationObserver((records)=>{if(records.some(r=>r.target===root||r.target.parentNode===root))schedule()});
observer.observe(root,{childList:true,subtree:true});
window.addEventListener('hashchange',()=>setTimeout(decorate,90));
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',schedule,{once:true});else schedule();
})();
