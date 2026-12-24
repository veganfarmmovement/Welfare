// Isolated HTTP integration harness: production financial review adapter + real
// PostgreSQL 16 RPCs. Not the deployed Deno/Supabase HTTP gateway.
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createServer} from 'node:http';
import {randomUUID} from 'node:crypto';
import {reviewFounderFinancial} from '../supabase/functions/veganfarm-founder-admin/financial-review.mjs';
const execute=promisify(execFile);
const hash='a'.repeat(64),badHash='c'.repeat(64);
const dbIds={
 verify:'10000000-0000-0000-0000-000000000007',
 reject:'10000000-0000-0000-0000-000000000008',
 concurrent:'10000000-0000-0000-0000-000000000009',
 expense:'20000000-0000-0000-0000-000000000030',
 drawdown:'20000000-0000-0000-0000-000000000031',
 missing:'10000000-0000-0000-0000-000000000099',
 funded:'10000000-0000-0000-0000-000000000006'
};
async function sql(command){
 const {stdout}=await execute('psql',['-X','-q','-A','-t','-v','ON_ERROR_STOP=1','-v','VERBOSITY=sqlstate','-c',command],{timeout:12000});
 return stdout.trim();
}
async function pgRpc(name,args){
 if(!['vf_review_donation_atomic','vf_review_expense_atomic'].includes(name))throw Error('Test-only invalid RPC');
 for(const value of [args.p_token_hash,args.p_id,args.p_status])
  if(!/^[A-Za-z0-9_-]+$/.test(value))throw Error('Unsafe test argument');
 try{
  const value=await sql(`set role service_role; select public.${name}('${args.p_token_hash}','${args.p_id}','${args.p_status}')::text;`);
  return {data:JSON.parse(value),error:null};
 }catch(e){
  const code=String(e.stderr||'').match(/ERROR:\s*([A-Z0-9]{5})/)?.[1]||'XX000';
  return {data:null,error:{code,message:'Synthetic database exception (not returned to the client)'}};
 }
}
async function scalar(query){return await sql(query);}
await sql(`insert into public.donations(id,amount,status,upi_reference) values
 ('${dbIds.verify}',100,'pending','HTTP-SYNTHETIC-VERIFY'),
 ('${dbIds.reject}',40,'pending','HTTP-SYNTHETIC-REJECT'),
 ('${dbIds.concurrent}',60,'pending','HTTP-SYNTHETIC-CONCURRENT');
 insert into public.expenses(id,amount,status,payout_reference) values
 ('${dbIds.expense}',30,'pending','HTTP-EXPENSE-001');`);
const initial=JSON.parse(await scalar('select row_to_json(t)::text from (select verified_donations,approved_expenses,verified_gross_received from public.public_financial_totals where id=true) t;'));
let offline=false;
const server=createServer(async(req,res)=>{
 const requestId=randomUUID();
 res.setHeader('Content-Type','application/json');
 res.setHeader('X-Request-ID',requestId);
 if(req.method!=='POST'){res.statusCode=405;res.end(JSON.stringify({error:'Method not allowed.',request_id:requestId}));return;}
 let chunks='';for await(const part of req){chunks+=part;if(chunks.length>8192){res.statusCode=413;res.end(JSON.stringify({error:'Request too large.',request_id:requestId}));return;}}
 let body;try{body=JSON.parse(chunks);}catch{res.statusCode=400;res.end(JSON.stringify({error:'Invalid request.',request_id:requestId}));return;}
 const result=await reviewFounderFinancial({
  rpc:offline?async()=>{throw Error('synthetic database credentials')}:pgRpc,
  kind:body.kind,id:body.id,status:body.status,tokenHash:body.tokenHash,requestId
 });
 res.statusCode=result.status;
 res.end(JSON.stringify(result.body));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const url=`http://127.0.0.1:${server.address().port}`;
let assertions=0;
async function send(kind,id,status,tokenHash=hash){
 const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({kind,id,status,tokenHash})});
 const body=await r.json();assert.equal(r.headers.get('X-Request-ID'),body.request_id);assert.match(body.request_id,/^[a-f0-9-]{36}$/i);assert.doesNotMatch(JSON.stringify(body),/synthetic database credentials|private SQL|stack trace/);assertions++;
 return {status:r.status,body};
}
try{
 assert.equal((await send('donation',dbIds.verify,'verified')).status,200);
 assert.equal((await send('donation',dbIds.verify,'verified')).status,200);
 assert.equal((await scalar(`select count(*) from public.audit_log where module='Donations' and record_id='${dbIds.verify}'`)),'1');assertions++;
 assert.equal((await send('donation',dbIds.reject,'rejected')).status,200);
 assert.equal((await send('donation',dbIds.reject,'rejected')).status,200);
 assert.equal((await send('donation',dbIds.missing,'verified')).status,404);
 assert.equal((await send('donation',dbIds.verify,'verified',badHash)).status,401);
 assert.equal((await send('donation',dbIds.verify,'pending')).status,409);
 const same=await Promise.all([send('donation',dbIds.concurrent,'verified'),send('donation',dbIds.concurrent,'verified')]);
 assert.ok(same.every(x=>x.status===200));
 assert.equal((await scalar(`select count(*) from public.audit_log where module='Donations' and record_id='${dbIds.concurrent}'`)),'1');assertions++;
 // Force a genuine spent-funds scenario regardless of preceding fixture donations.
 const available=Number(await scalar('select verified_donations-approved_expenses from public.public_financial_totals where id=true'));
 const fundedAmount=Number(await scalar(`select amount from public.donations where id='${dbIds.funded}'`));
 const drawdown=Math.max(1,Math.floor(available-fundedAmount)+1);
 assert.ok(drawdown<=available,'Synthetic drawdown must be fundable');
 await sql(`insert into public.expenses(id,amount,status,payout_reference) values ('${dbIds.drawdown}',${drawdown},'pending','HTTP-DRAWDOWN-TEST')`);
 assert.equal((await send('expense',dbIds.drawdown,'approved')).status,200);
 assert.equal((await send('donation',dbIds.funded,'reversed')).status,409);
 assert.equal((await send('expense',dbIds.drawdown,'reversed')).status,200);
 assert.equal((await send('donation',dbIds.verify,'reversed')).status,200);
 assert.equal((await send('donation',dbIds.concurrent,'reversed')).status,200);
 assert.equal((await send('expense',dbIds.expense,'approved')).status,200);
 assert.equal((await send('expense',dbIds.expense,'approved')).status,200);
 assert.equal((await send('expense',dbIds.expense,'reversed')).status,200);
 assert.equal((await send('expense',dbIds.expense,'paid')).status,409);
 offline=true;
 assert.equal((await send('donation',dbIds.verify,'verified')).status,503);
 offline=false;
 const final=JSON.parse(await scalar('select row_to_json(t)::text from (select verified_donations,approved_expenses,verified_gross_received from public.public_financial_totals where id=true) t;'));
 assert.deepEqual(final,initial);assertions++;
 assert.equal((await scalar(`select count(*) from public.public_donation_feed where donation_id in ('${dbIds.verify}','${dbIds.concurrent}','${dbIds.reject}')`)),'0');assertions++;
 console.log(`Passed ${assertions} HTTP + database integration assertions, unchanged financial aggregates`);
}finally{server.close();}
