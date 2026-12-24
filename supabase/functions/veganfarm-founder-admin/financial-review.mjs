// Shared by the isolated Founder Edge Function and its financial API tests.
// No payment request, bank transfer, or mutation runs outside the gated SQL RPC.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HASH=/^[0-9a-f]{64}$/;
const STATES={
 donation:new Set(['verified','rejected','reversed']),
 expense:new Set(['approved','rejected','reversed'])
};
const RPC={
 donation:'vf_review_donation_atomic',
 expense:'vf_review_expense_atomic'
};
function output(status,error,requestId){
 return {status,body:{error,request_id:requestId}};
}
export function sanitizedFinancialFailure(error,requestId){
 const code=typeof error?.code==='string'?error.code:'';
 if(code==='42501')return output(401,'Founder session has expired. Sign in again.',requestId);
 if(code==='P0002')return output(404,'Financial record not found.',requestId);
 if(code==='22023'||code==='P0001')return output(409,'This financial status transition is not permitted.',requestId);
 if(code==='23514')return output(409,'This action would exceed available funds or violate an integrity rule.',requestId);
 if(code==='23505')return output(409,'This payment or payout reference has already been recorded.',requestId);
 if(code==='PGRST202'||code==='42P01'||code==='42883'||code==='57014'||code.startsWith('08')||code.startsWith('53'))return output(503,'Financial service is temporarily unavailable.',requestId);
 return output(500,'Financial review could not be completed.',requestId);
}
export async function reviewFounderFinancial({rpc,kind,id,status,tokenHash,requestId}){
 const rid=UUID.test(String(requestId||''))?requestId:'unavailable';
 if(!Object.hasOwn(RPC,kind)||!UUID.test(String(id||'')))return output(400,'A valid financial record is required.',rid);
 if(!HASH.test(String(tokenHash||'')))return output(401,'Founder session has expired. Sign in again.',rid);
 if(!STATES[kind].has(status)){
   if((kind==='donation'&&status==='pending')||(kind==='expense'&&['pending','paid'].includes(status)))
     return output(409,'This financial status transition is not supported by the approved workflow.',rid);
   return output(400,'Invalid financial status.',rid);
 }
 try{
   const result=await rpc(RPC[kind],{p_token_hash:tokenHash,p_id:id,p_status:status});
   if(result?.error)return sanitizedFinancialFailure(result.error,rid);
   if(!result?.data||typeof result.data!=='object')return output(503,'Financial service is temporarily unavailable.',rid);
   return {status:200,body:{ok:true,[kind==='donation'?'donation':'expense']:result.data,request_id:rid}};
 }catch{
   return output(503,'Financial service is temporarily unavailable.',rid);
 }
}
