/* Initial navigation dictionary only; untranslated content remains English. */
(function(){
'use strict';
const languages={en:['English','Home','Appeals','Donate','Volunteer','More'],hi:['हिन्दी','मुखपृष्ठ','अपील','दान करें','स्वयंसेवक','अधिक'],mr:['मराठी','मुखपृष्ठ','आवाहने','देणगी','स्वयंसेवक','अधिक'],gu:['ગુજરાતી','મુખ્ય પૃષ્ઠ','અપીલો','દાન કરો','સ્વયંસેવક','વધુ'],sd:['سنڌي','مکيه صفحو','اپيلون','عطيو','رضاڪار','وڌيڪ'],ur:['اردو','صفحہ اول','اپیلیں','عطیہ','رضاکار','مزید'],fr:['Français','Accueil','Appels','Faire un don','Bénévolat','Plus'],es:['Español','Inicio','Campañas','Donar','Voluntariado','Más'],ko:['한국어','홈','지원 요청','기부','자원봉사','더 보기'],ar:['العربية','الرئيسية','النداءات','تبرع','تطوع','المزيد']};
const keys=['Home','Appeals','Donate','Volunteer','More'];
let current='en';try{current=localStorage.getItem('vf-language')||'en'}catch(e){}
if(!languages[current])current='en';
const original=new WeakMap();
function apply(){
 document.documentElement.lang=current;document.documentElement.dir=['ar','ur','sd'].includes(current)?'rtl':'ltr';
 document.querySelectorAll('nav a,nav button').forEach(el=>{
 if(el.children.length)return;
 let key=original.get(el)||el.textContent.trim();let i=keys.indexOf(key);if(i<0)return;original.set(el,key);el.textContent=languages[current][i+1];
 });
 let select=document.getElementById('vf-language-selector');
 if(!select){let nav=document.querySelector('nav');if(!nav)return;let label=document.createElement('label');label.className='vf-language-control';label.textContent='Language ';select=document.createElement('select');select.id='vf-language-selector';select.setAttribute('aria-label','Language (navigation preview)');for(const [code,values] of Object.entries(languages)){let option=document.createElement('option');option.value=code;option.textContent=values[0];select.append(option)}label.append(select);nav.append(label);select.addEventListener('change',()=>{current=select.value;try{localStorage.setItem('vf-language',current)}catch(e){}apply()});}
 select.value=current;
}
window.addEventListener('hashchange',()=>setTimeout(apply,100));apply();
})();
