/* Isolated demonstration backend: deliberately cannot communicate with hosted services. */
(function(){
'use strict';
const failure={data:null,error:{message:'Demo only: remote backend not available'}};
const chain=new Proxy(function(){},{get(_t,k){if(k==='then')return resolve=>resolve(failure);return chain},apply(){return chain}});
window.supabase={createClient(){return {from:(table)=>table==='vf_project_appeals'?{select:()=>({eq:async(key,value)=>({data:(window.vfSyntheticAppeals||[]).filter(r=>r.publication==='published'&&r.project_id===value).map(({id,case_code,project_id,title,status,target_amount})=>({id,case_code,project_id,title,status,target_amount})),error:null})})}:chain,rpc:async()=>failure,functions:{invoke:async()=>failure},storage:{from:()=>chain},auth:{onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),getSession:async()=>({data:{session:null}}),getUser:async()=>({data:{user:null}}),signOut:async()=>({error:null}),signInWithOtp:async()=>failure,signInWithPassword:async()=>failure}}}};
window.open=function(){alert('Preview only: external windows are disabled.');return null};
window.fetch=function(){return Promise.reject(new Error('Offline demonstration: external requests blocked'))};
document.addEventListener('submit',e=>{e.preventDefault();e.stopImmediatePropagation();alert('Demonstration only: real submissions are disabled.');},true);
document.addEventListener('click',e=>{
 const a=e.target.closest('a');if(a&&a.href&&!a.getAttribute('href').startsWith('#')){
 e.preventDefault();e.stopImmediatePropagation();alert('External links are disabled in this offline demonstration.');
 }
},true);
const placeholder='preview-image-unavailable.svg';
function cleanImage(img){
 if(!img||img.nodeName!=='IMG')return;
 const src=img.getAttribute('src')||'',alt=img.getAttribute('alt')||'';
 if(img.dataset.vfPreviewSource===src)return;
 img.dataset.vfPreviewSource=src;
 if(/(?:qr(?:code)?|upi|phonepe|paytm|payment\s*code)/i.test(src+' '+alt)){
  img.remove();return;
 }
 if(!src||/^(?:https?:)?\/\//i.test(src)){
  img.dataset.vfPreviewSource=placeholder;
  img.setAttribute('src',placeholder);
  img.alt='Photograph unavailable in this offline demonstration';
  return;
 }
 if(!img.dataset.vfPreviewErrorBound){
  img.dataset.vfPreviewErrorBound='1';
  img.addEventListener('error',()=>{
   if(img.getAttribute('src')!==placeholder){
    img.dataset.vfPreviewSource=placeholder;
    img.src=placeholder;
    img.alt='Image unavailable in offline demonstration';
   }
  });
 }
}
function scan(node){
 if(!node||node.nodeType!==1)return;
 if(node.matches('img'))cleanImage(node);
 node.querySelectorAll('img').forEach(cleanImage);
}
const observer=new MutationObserver(records=>{
 for(const record of records){
  if(record.type==='attributes'){cleanImage(record.target);continue}
  for(const node of record.addedNodes)scan(node);
 }
});
observer.observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['src']});
document.addEventListener('DOMContentLoaded',()=>scan(document));
})();
