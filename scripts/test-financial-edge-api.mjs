import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {reviewFounderFinancial,sanitizedFinancialFailure} from '../supabase/functions/veganfarm-founder-admin/financial-review.mjs';
const tokenHash='a'.repeat(64);
const requestId='12345678-1234-1234-1234-123456789abc';
const id='10000000-0000-0000-0000-000000000006';
const call=(kind,status,other={})=>reviewFounderFinancial({
 rpc:async(name,args)=>({data:{id,status},error:null}),
 kind,status,id,tokenHash,requestId,...other
});
test('donation verification uses exactly one secure atomic RPC',async()=>{
 const invocations=[];
 const r=await call('donation','verified',{rpc:async(n,args)=>{invocations.push([n,args]);return {data:{id,status:'verified'},error:null}}});
 assert.equal(r.status,200);assert.equal(r.body.ok,true);
 assert.deepEqual(invocations,[['vf_review_donation_atomic',{p_token_hash:tokenHash,p_id:id,p_status:'verified'}]]);
 assert.equal(r.body.request_id,requestId);
});
test('expense approval uses its own atomic RPC',async()=>{
 const invocations=[];
 const r=await call('expense','approved',{rpc:async(n,args)=>{invocations.push([n,args]);return {data:{id,status:'approved'},error:null}}});
 assert.equal(r.status,200);assert.equal(invocations.length,1);
 assert.equal(invocations[0][0],'vf_review_expense_atomic');
});
test('rejection, reversal and retry statuses remain supported',async()=>{
 for(const [kind,status] of [['donation','rejected'],['donation','reversed'],['expense','rejected'],['expense','reversed']]){
   assert.equal((await call(kind,status)).status,200);
 }
});
test('unsupported historical pending and paid transitions are safely refused before RPC',async()=>{
 for(const [kind,status] of [['donation','pending'],['expense','pending'],['expense','paid']]){
  let invoked=0;
  const r=await call(kind,status,{rpc:async()=>{invoked++;return {data:{}}}});
  assert.equal(r.status,409);assert.equal(invoked,0);
 }
});
test('invalid record, session and status never invoke RPC',async()=>{
 for(const change of [{id:'nonsense'},{tokenHash:'bad'},{status:'paid'},{kind:'unknown'}]){
   let invoked=0;
   const r=await call('donation','verified',{rpc:async()=>{invoked++;return {data:{}}},...change});
   assert.ok([400,401].includes(r.status));assert.equal(invoked,0);
 }
});
test('missing record maps to 404 without leaking SQL',async()=>{
 const r=await call('donation','verified',{rpc:async()=>({error:{code:'P0002',message:'private SQL physical table path /secret'}})});
 assert.equal(r.status,404);assert.doesNotMatch(JSON.stringify(r.body),/physical|secret|SQL/i);
});
test('duplicate reference, insufficient balance and invalid transitions map to 409',async()=>{
 for(const code of ['23505','23514','22023','P0001']){
   const r=await call('expense','approved',{rpc:async()=>({error:{code,message:'raw stack trace secret'}})});
   assert.equal(r.status,409);assert.doesNotMatch(JSON.stringify(r.body),/raw stack|secret/);
 }
});
test('invalidated session maps to 401 and backend unavailable to 503',async()=>{
 assert.equal(sanitizedFinancialFailure({code:'42501'},requestId).status,401);
 for(const code of ['PGRST202','42P01','42883','57014','08006','53100'])
   assert.equal(sanitizedFinancialFailure({code},requestId).status,503);
});
test('unknown database errors and thrown exceptions never reach clients',async()=>{
 const unknown=await call('donation','verified',{rpc:async()=>({error:{code:'XX000',message:'private credentials'}})});
 assert.equal(unknown.status,500);assert.doesNotMatch(JSON.stringify(unknown.body),/credentials/);
 const thrown=await call('donation','verified',{rpc:async()=>{throw Error('server session token')}});assert.equal(thrown.status,503);
 assert.doesNotMatch(JSON.stringify(thrown.body),/token/);
});
test('Founder Edge routes financial decisions only through the audited RPC adapter',()=>{
 const source=readFileSync(new URL('../supabase/functions/veganfarm-founder-admin/index.ts',import.meta.url),'utf8');
 assert.match(source,/reviewFounderFinancial\(/);
 assert.match(source,/tokenHash:await sha\(session\)/);
 assert.doesNotMatch(source,/\.from\("donations"\)\.update\(/);
 assert.doesNotMatch(source,/\.from\("expenses"\)\.update\(/);
 assert.doesNotMatch(source,/\.from\("public_donation_feed"\)\.(upsert|delete)\(/);
 assert.match(source,/X-Request-ID/);
 const founderUi=readFileSync(new URL('../assets/veganfarm-founder-admin.js',import.meta.url),'utf8');
 assert.doesNotMatch(founderUi,/donation-pending|Return to pending/);
 assert.match(founderUi,/donation-reverse/);
 assert.match(founderUi,/status==='verified'\?'<button class="danger" data-vf-action="donation-reverse"/);
 assert.match(founderUi,/status:donationStatus/);

});
