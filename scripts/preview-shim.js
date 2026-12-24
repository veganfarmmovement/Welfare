/* Offline-only client. Never performs network operations. */
(function(){
const result={data:null,error:{message:'Demonstration: backend unavailable'}};
const chain=new Proxy(function(){},{get(_t,k){if(k==='then')return resolve=>resolve(result);return chain},apply(){return chain}});
window.supabase={createClient(){return {from:()=>chain,rpc:async()=>result,functions:{invoke:async()=>result},storage:{from:()=>chain},auth:{onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),getSession:async()=>({data:{session:null}}),getUser:async()=>({data:{user:null}}),signOut:async()=>({error:null}),signInWithOtp:async()=>result,signInWithPassword:async()=>result}}}};
document.addEventListener('submit',e=>{e.preventDefault();e.stopImmediatePropagation();alert('Demonstration only: submissions disabled.');},true);
document.addEventListener('click',e=>{const a=e.target.closest('a');if(a&&a.href&&!a.getAttribute('href').startsWith('#')){e.preventDefault();e.stopImmediatePropagation();}},true);
})();
