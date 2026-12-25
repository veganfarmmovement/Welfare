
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
'social-welfare-appeals':['Social Welfare','A helping hand can restore dignity.','community.jpg','Practical and respectful support for people and communities.'],
'projects':['Our Welfare Projects','Three commitments. One movement for compassion.','cow-care.jpg','Animal welfare, education and social support.'],
'impact':['Our Impact','Transparency matters as much as action.','volunteer.jpg','Only verified and approved project records are reflected here.'],
'transparency':['Transparency','Every contribution deserves clarity.','community.jpg','Explore public records without exposing private financial evidence.'],
'donate':['Support Our Work','Give with care. Support with clarity.','support.jpg','Use the existing contribution process; payments require separate confirmation.'],
'fund-grant':['Fund Grant','Meaningful support begins with a clear purpose.','community.jpg','Explore available grant assistance information and approved applications.'],
'adoption':['Adoption','A loving home changes everything.','adoption.jpg','Explore approved animals and the existing adoption application process.'],
'volunteer':['Volunteer With Us','Compassion grows when people take part.','volunteer.jpg','Share your time and skills with animals and communities.'],
'contact':['Contact Us','Every act of kindness starts with a conversation.','about.jpg','Connect with the movement using our existing contact channels.'],
'stories':['Our Stories','Every story begins with someone who cared.','dog-care.jpg','Read public updates and verified stories.'],
'team':['Team Workspace','Support every appeal with care and accountability.','volunteer.jpg','Submit, review and follow up on requests through existing workflows.']
};
const quick=[['Animal Welfare','animal-welfare-appeals'],['Education','aashram-education-appeals'],['Social Welfare','social-welfare-appeals'],['Appeal Cases','appeals'],['Adoption','adoption'],['Volunteer','volunteer'],['Support Our Work','donate'],['Fund Grant','fund-grant'],['About','about'],['Contact','contact']];
const clean=(s)=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const photo=(f,alt,priority)=>'<img src="'+p+f+'" alt="'+clean(alt)+'" '+(priority?'fetchpriority="high" loading="eager"':'loading="lazy"')+' decoding="async" onerror="this.classList.add(\'vf41-photo-error\');this.alt=\'Illustrative photo unavailable\'">';
const nav=(items)=>items.map(([text,id])=>'<a href="#'+id+'">'+clean(text)+'</a>').join('');
function home(){
 const home=root.querySelector('.vf-lx-home');
 if(!home||home.querySelector('.vf41-home-quicknav'))return;
 const hero=home.querySelector('.vf-lx-hero-visual-editorial');
 if(hero){
  hero.innerHTML='<figure class="vf41-hero-figure">'+photo('dog-care.jpg','Illustrative photograph of a dog, not an actual VEGANFARM case',true)+'<figcaption>Every life deserves compassion <small>Illustrative licensed photography · not a case record</small></figcaption></figure>';
 }
 const projectPics=['dog-care.jpg','community.jpg','learning.jpg'];
 [...home.querySelectorAll('.vf-lx-focus-media')].forEach((media,i)=>{
  if(i<3&&!media.querySelector('.vf41-card-photo')){
   media.insertAdjacentHTML('afterbegin',photo(projectPics[i],['Illustrative dog portrait','Illustrative community volunteer scene','Illustrative learning scene'][i],false).replace('<img ','<img class="vf41-card-photo" '));
   media.insertAdjacentHTML('beforeend','<span class="vf41-photo-credit">Illustrative photography</span>');
  }
 });
 const trust=home.querySelector('.vf-lx-trustline');
 if(trust)trust.insertAdjacentHTML('afterend','<nav class="vf41-home-quicknav" aria-label="Explore all welfare sections">'+nav(quick)+'</nav>');
 const focus=home.querySelector('.vf-lx-focus');
 if(focus)focus.insertAdjacentHTML('afterend','<section class="vf41-feature" aria-label="Animal welfare and kindness"><div class="vf41-feature-grid"><figure>'+photo('cow-care.jpg','Illustrative photograph of a cow, representing compassionate animal care',false)+'<figcaption>Illustrative editorial image · not a VEGANFARM project photograph</figcaption></figure><div class="vf41-feature-copy"><span>JEEVDAYA · COMPASSION IN ACTION</span><h2>Every life has <em>immeasurable value.</em></h2><p>From helping an injured street animal receive veterinary attention to supporting dignity and learning, our work begins with the belief that care should be practical, verifiable and humane.</p><p>Explore published appeals and understand what assistance is needed before offering support.</p><a class="vf41-btn" href="#animal-welfare-appeals">Explore animal welfare ↗</a></div></div></section>');
 const close=home.querySelector('.vf-lx-final-cta');
 if(close)close.insertAdjacentHTML('beforebegin','<section class="vf41-gallery" aria-label="Ways to get involved"><div class="vf41-gallery-inner"><div class="vf41-gallery-heading"><div><span class="vf41-page-kicker">CREATE A KINDER TOMORROW</span><h2>Compassion is something we do.</h2></div><p>Choose how to be part of our work. Images are licensed illustrations, not photographs of our beneficiaries.</p></div><div class="vf41-gallery-grid"><a href="#adoption">'+photo('adoption.jpg','Illustrative puppy available for a loving home',true)+'<span><small>OPEN YOUR HEART</small>Adoption ↗</span></a><a href="#volunteer">'+photo('volunteer.jpg','Illustrative people taking part in community activities',true)+'<span><small>GIVE YOUR TIME</small>Volunteering ↗</span></a><a href="#fund-grant">'+photo('community.jpg','Illustrative community welfare support',true)+'<span><small>MAKE SUPPORT MEANINGFUL</small>Fund Grant ↗</span></a></div></div></section>');
 const education=home.querySelector('.vf-lx-education-image');
 if(education){education.style.background='linear-gradient(90deg,#08271d22,#08271d66),url("'+p+'learning.jpg") center/cover';}
}
function other(id){
 const data=routes[id]||(id.startsWith('case-')?['Appeal Details','Every public case deserves an accurate, respectful account.','dog-care.jpg','Details are shown only when approved for publication.']:null);
 if(!data||root.querySelector(':scope > .vf41-page-hero'))return;
 const [title,tagline,file,desc]=data;
 const links=(id==='team')?[['Founder Workspace','admin'],['Appeal Cases','appeals'],['Home','home']]:quick.filter(x=>x[1]!==id).slice(0,3);
 const banner='<section class="vf41-page-hero" aria-label="'+clean(title)+' photographic introduction">'+photo(file,'Illustrative photograph for '+title,true).replace('<img ','<img class="vf41-page-photo" ')+'<div class="vf41-page-copy"><span class="vf41-page-kicker">VEGANFARM MOVEMENT · CARE IN ACTION</span><h1>'+clean(title)+'</h1><p>'+clean(tagline)+'</p><p>'+clean(desc)+'</p><div class="vf41-page-links">'+nav(links)+'</div></div><small class="vf41-page-caption">Licensed illustrative photography · not a project record</small></section>';
 root.insertAdjacentHTML('afterbegin',banner);
}
function staff(id){
 if(!/^admin(?:-|$)/.test(id))return;
 const host=root.querySelector('#vf-preview-demo-root .vf-demo-main')||root;
 if(host.querySelector('.vf41-admin-ribbon'))return;
 const navs=[['Overview','admin'],['Financial Command Centre','admin-finance'],['Donations','admin-donations'],['Settlement Centre','admin-expenses'],['Audit History','admin-audit'],['Appeals','admin-cases'],['Team Workspace','team']];
 const el='<div class="vf41-admin-ribbon" role="navigation" aria-label="Founder workspace quick navigation"><strong>Founder Workspace · Financial & Appeal Operations</strong><div class="vf41-quicklinks">'+nav(navs)+'</div></div>';
 host.insertAdjacentHTML('afterbegin',el);
}
function restoreProjectEditorial(id){
 // Only replace decorative stock photos in the project-directory templates.
 // Genuine case photographs and uploaded evidence remain completely untouched.
 const projectFiles={'animal-welfare-appeals':'cow-care.jpg','aashram-education-appeals':'learning.jpg','social-welfare-appeals':'community.jpg'};
 if(projectFiles[id]){
   const img=root.querySelector('.vf-lx-appeal-detail > img');
   if(img&&!img.dataset.vf41Localized){img.dataset.vf41Localized='1';img.removeAttribute('srcset');img.src=p+projectFiles[id];img.alt='Licensed illustrative '+id.replace(/-/g,' ')+' photograph, not a VEGANFARM project record';}
 }
 if(id==='appeals'){
   root.querySelectorAll('a.card > img').forEach(img=>{
     if(img.dataset.vf41Localized)return;
     const href=img.closest('a')?.getAttribute('href')||'';
     let name=href.includes('animal-welfare')?'dog-care.jpg':href.includes('social-welfare')?'community.jpg':'learning.jpg';
     img.dataset.vf41Localized='1';img.removeAttribute('srcset');img.src=p+name;img.alt='Licensed illustrative welfare project photograph, not a VEGANFARM project record';
   });
 }
}
let pending=false;
function decorate(){
 pending=false;
 const id=decodeURIComponent((location.hash||'#home').slice(1).split('?')[0]);
 try{if(id==='home')home();else{other(id);staff(id)}restoreProjectEditorial(id)}catch(e){console.warn('Presentation enhancement unavailable',e)}
}
function schedule(){if(!pending){pending=true;setTimeout(decorate,80)}}
const observer=new MutationObserver((records)=>{if(records.some(r=>r.target===root||r.target.parentNode===root))schedule()});
observer.observe(root,{childList:true,subtree:true});
window.addEventListener('hashchange',()=>setTimeout(decorate,90));
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',schedule,{once:true});else schedule();
})();
