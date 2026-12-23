import { createClient } from "npm:@supabase/supabase-js@2";

const URL = Deno.env.get("SUPABASE_URL") ?? "";
const KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const ORIGIN = "https://veganfarmmovement.github.io";
const headers = {
  "Access-Control-Allow-Origin": ORIGIN,
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Vary": "Origin",
};
const db = URL && KEY ? createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
const reply = (data: Record<string, unknown>, status=200) => new Response(JSON.stringify(data), {
  status, headers: { ...headers, "Content-Type":"application/json", "Cache-Control":"no-store" }
});
const sha = async (v:string) => {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v));
  return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("");
};
const token = () => [...crypto.getRandomValues(new Uint8Array(32))].map(x=>x.toString(16).padStart(2,"0")).join("");
const ip = (r:Request) => r.headers.get("cf-connecting-ip") || r.headers.get("x-real-ip") || r.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
const safe = (v:unknown,max=4000) => typeof v==="string" ? v.trim().slice(0,max) : "";
async function audit(module:string,action:string,id:string,detail:string,sessionToken:string) {
  const sessionFingerprint=(await sha(sessionToken)).slice(0,16);
  await db!.from("audit_log").insert({actor:null,actor_role:"founder",module,action,record_id:id,record_ref:id,detail:detail+" Shared Founder-session fingerprint: "+sessionFingerprint});
}
async function valid(tokenValue:string) {
  if(!/^[0-9a-f]{64}$/.test(tokenValue)) return false;
  const {data,error}=await db!.rpc("vf_founder_gate_session_valid",{p_token_hash:await sha(tokenValue)});
  return !error && data===true;
}
async function syncPublicCaseEvents(caseId:string,isPublic:boolean,eventType?:string,eventKey?:string,resetHistory=true) {
  // A review transition resets old event visibility before publishing the new state.
  // This prevents a completed event from becoming public again when a case is reopened.
  if(resetHistory||!isPublic) {
    const {error:updateError}=await db!.from("case_public_events").update({is_public:false,updated_at:new Date().toISOString()}).eq("case_id",caseId);
    if(updateError) console.warn("Public case event visibility could not be synchronized:",updateError.message);
  }
  if(isPublic&&eventType) {
    const {error:insertError}=await db!.from("case_public_events").upsert({
      case_id:caseId,
      event_type:eventType,
      event_key:eventKey||caseId+":"+eventType,
      is_public:true,
      updated_at:new Date().toISOString()
    },{onConflict:"event_key"});
    if(insertError) console.warn("Public case event could not be recorded:",insertError.message);
  }
}
async function signed(bucket:string,path:string) {
  if(!path) return null;
  const {data,error}=await db!.storage.from(bucket).createSignedUrl(path,900);
  return error ? null : data?.signedUrl || null;
}
async function signedCasePhoto(p:string) {
  const c:Record<string,unknown>={};
  if(p.startsWith("rescue-case-photos/")) c.photo_url=await signed("rescue-case-photos",p.slice("rescue-case-photos/".length));
  else if(p.startsWith("case-photos/")) c.photo_url=await signed("case-photos",p.slice("case-photos/".length));
  else if(p) c.photo_url=await signed("case-photos",p)||await signed("rescue-case-photos",p);
  return typeof c.photo_url==="string"?c.photo_url:null;
}
async function load() {
  const names = [
    ["cases",db!.from("rescue_cases").select("*").order("created_at",{ascending:false})],
    ["case_private",db!.from("case_private").select("*")],
    ["documents",db!.from("case_documents").select("*").order("created_at",{ascending:false})],
    ["donations",db!.from("donations").select("*").order("created_at",{ascending:false})],
    ["expenses",db!.from("expenses").select("*").order("created_at",{ascending:false})],
    ["volunteers",db!.from("volunteer_applications").select("*").order("created_at",{ascending:false})],
    ["messages",db!.from("contact_messages").select("*").order("created_at",{ascending:false})],
    ["stories",db!.from("stories").select("*").order("created_at",{ascending:false})],
    ["settings",db!.from("site_settings").select("*").order("key")],
    ["audit",db!.from("audit_log").select("*").order("created_at",{ascending:false}).limit(250)],
    ["profiles",db!.from("profiles").select("id,email,display_name,role,status,created_at").order("created_at",{ascending:false})],
  ] as const;
  const result:Record<string,unknown>={};
  const loaded=await Promise.all(names.map(async ([name,query])=>{
    const {data,error}=await query;
    if(error) throw new Error("Could not load "+name+": "+error.message);
    return [name,data||[]] as const;
  }));
  for(const [name,rows] of loaded) result[name]=rows;
  const caseById=new Map((result.cases as Record<string,unknown>[]).map(row=>[String(row.id),row]));
  const notificationActions=new Set(["Case submitted","Case approved","Case rejected","Public progress update","Case completed"]);
  result.notifications=(result.audit as Record<string,unknown>[])
    .filter(row=>notificationActions.has(String(row.action||"")))
    .slice(0,100)
    .map(row=>{
      const linked=caseById.get(String(row.record_id||""));
      return {case_code:linked?.case_code||safe(row.record_ref,80)||"Case",event:safe(row.action,80),actor_role:safe(row.actor_role,40)||"unknown",created_at:row.created_at};
    });
  const docs=result.documents as Record<string,unknown>[];
  const donations=result.donations as Record<string,unknown>[];
  const expenses=result.expenses as Record<string,unknown>[];
  const cases=result.cases as Record<string,unknown>[];
  // Private file URLs are created only on explicit Founder request, not during dashboard loading.
  return result;
}
Deno.serve(async (req:Request)=>{
  if(req.method==="OPTIONS") return new Response("ok",{headers});
  if(req.method!=="POST") return reply({error:"Method not allowed."},405);
  const origin=req.headers.get("origin");
  if(origin && origin!==ORIGIN) return reply({error:"Origin not allowed."},403);
  if(!db) return reply({error:"Founder service is not configured."},500);
  let body:Record<string,unknown>;
  try { body=await req.json(); } catch { return reply({error:"Invalid request."},400); }
  const action=safe(body.action,50);
  if(action==="verify") {
    const pin=safe(body.pin,100);
    if(!pin) return reply({error:"Enter the Founder access code."},401);
    const session=token(), tokenHash=await sha(session), ipHash=await sha(ip(req));
    const {data,error}=await db.rpc("vf_founder_gate_verify",{p_pin:pin,p_token_hash:tokenHash,p_ip_hash:ipHash});
    if(error) { console.error("Founder gate error",error.message); return reply({error:"Founder access could not be verified."},500); }
    if(data!==true) return reply({error:"Incorrect Founder code or temporary lockout."},401);
    return reply({ok:true,token:session,expires_in:28800});
  }
  if(action==="verify_auth") return reply({error:"Founder access code is required."},401);
  const session=safe(body.token,200);
  if(!await valid(session)) return reply({error:"Founder session expired. Sign in again."},401);
  if(action==="load") {
    try { return reply({ok:true,data:await load()}); }
    catch(e) { console.error("Founder dashboard load failed",e); return reply({error:e instanceof Error?e.message:"Dashboard data could not be loaded."},500); }
  }
  if(action==="document_url") {
    const kind=safe(body.kind,40), id=safe(body.id,80);
    if(!id) return reply({error:"A valid document record is required."},400);
    let bucket="", path="";
    if(kind==="case_document") {
      const {data,error}=await db.from("case_documents").select("file_path").eq("id",id).maybeSingle();
      if(error||!data) return reply({error:"Case document not found."},404);
      bucket="case-documents"; path=safe(data.file_path,1000);
    } else if(kind==="donation_screenshot") {
      const {data,error}=await db.from("donations").select("screenshot_path").eq("id",id).maybeSingle();
      if(error||!data) return reply({error:"Donation record not found."},404);
      bucket="donation-screenshots"; path=safe(data.screenshot_path,1000);
    } else if(kind==="expense_receipt") {
      const {data,error}=await db.from("expenses").select("receipt_path").eq("id",id).maybeSingle();
      if(error||!data) return reply({error:"Expense record not found."},404);
      bucket="expense-receipts"; path=safe(data.receipt_path,1000);
    } else if(kind==="case_photo") {
      const {data,error}=await db.from("rescue_cases").select("photo_path").eq("id",id).maybeSingle();
      if(error||!data) return reply({error:"Case photograph not found."},404);
      path=safe(data.photo_path,1000);
      const url=path?await signedCasePhoto(path):null;
      if(!url) return reply({error:"Case photograph is unavailable."},404);
      return reply({ok:true,url});
    } else return reply({error:"Unsupported document type."},400);
    if(!path) return reply({error:"No file is attached to this record."},404);
    const url=await signed(bucket,path);
    if(!url) return reply({error:"The private file could not be opened."},404);
    return reply({ok:true,url});
  }
  if(action==="logout") {
    const {error}=await db.rpc("vf_founder_gate_revoke",{p_token_hash:await sha(session)});
    if(error)return reply({error:"Could not revoke the Founder session."},500);
    return reply({ok:true});
  }
  if(action==="case_review") {
    const id=safe(body.id,80), publication=safe(body.publication,30);
    if(!id || !["published","rejected","unpublished","archived","pending_review"].includes(publication)) return reply({error:"Invalid case review request."},400);
    const patch:Record<string,unknown>={publication,publication_status:publication==="published"?"Published":publication==="rejected"?"Rejected":publication==="archived"?"Archived":publication==="unpublished"?"Unpublished":"Pending",updated_at:new Date().toISOString()};
    if(body.target_amount!==undefined) {
      const n=Number(body.target_amount);
      if(!Number.isFinite(n)||n<0) return reply({error:"Enter a valid fundraising target."},400);
      patch.target_amount=n; patch.fundraising_target=n;
    }
    if(body.status!==undefined) {
      const nextStatus=safe(body.status,100);
      patch.status=nextStatus; patch.treatment_status=nextStatus;
      const isComplete=/^(completed|recovered|closed)$/i.test(nextStatus);
      const {data:current,error:currentError}=await db.from("rescue_cases").select("extra,photo_path,photo_url").eq("id",id).maybeSingle();
      if(currentError||!current) return reply({error:"Case not found."},404);
      const extra=(current.extra&&typeof current.extra==="object")?{...current.extra}:{};
      if(body.public_description!==undefined) extra.public_description=safe(body.public_description,1500);
      if(body.public_outcome!==undefined) extra.public_outcome=safe(body.public_outcome,1000);
      if(isComplete) {
        if(!safe(extra.public_outcome,1000)) return reply({error:"Add the verified outcome before completing this case."},400);
        if(!safe(current.photo_path,1000) && !safe(current.photo_url,1000)) return reply({error:"An approved case photograph is required before completing this case."},400);
        const rawCompletedAmount=body.completed_amount;
        const hasCompletedAmount=rawCompletedAmount!==undefined && rawCompletedAmount!==null && String(rawCompletedAmount).trim()!=="";
        if(hasCompletedAmount) {
          const completedAmount=Number(rawCompletedAmount);
          if(!Number.isFinite(completedAmount)||completedAmount<=0) return reply({error:"Enter a valid verified completed support amount, or leave it blank."},400);
          extra.completed_amount=completedAmount;
        } else {
          delete extra.completed_amount;
        }
        extra.completed=true; extra.completed_at=new Date().toISOString();
        // Keep case photographs in private storage. The public API issues a short-lived
        // signed URL only after approval; medical reports and supporting documents stay private.
      } else {
        delete extra.completed; delete extra.completed_amount; delete extra.completed_at;
      }
      patch.extra=extra;
    }
    if(body.review_note!==undefined) patch.review_note=safe(body.review_note,2000);
    if(body.urgent!==undefined) { patch.urgent=body.urgent===true; patch.is_urgent=body.urgent===true; }
    const {data,error}=await db.rpc("vf_founder_case_review",{
      p_token_hash:await sha(session),
      p_case_id:id,
      p_patch:patch
    });
    if(error||!data) return reply({error:error?.message||"Case not found."},400);
    const reviewed=data as Record<string,unknown>;
    const reviewedExtra=(reviewed.extra&&typeof reviewed.extra==="object")?reviewed.extra as Record<string,unknown>:{};
    const completed=reviewedExtra.completed===true;
    const publicVisible=(reviewed.publication==="published"&&!completed)||(reviewed.publication==="archived"&&completed);
    const caseEvent=completed?"Case completed":publication==="published"?"Case approved":publication==="rejected"?"Case rejected":"Case status updated";
    await syncPublicCaseEvents(id,publicVisible,completed?"completed":publication==="published"?"approved":undefined);
    await audit("Rescue Appeals",caseEvent,id,"Founder changed the case review state.",session);
    return reply({ok:true,case:data});
  }
  if(action==="donation_review") {
    const id=safe(body.id,80), status=safe(body.status,20);
    if(!id||!["verified","rejected","reversed","pending"].includes(status)) return reply({error:"Invalid donation review."},400);
    const {data:old,error:readError}=await db.from("donations").select("*").eq("id",id).maybeSingle();
    if(readError||!old) return reply({error:"Donation not found."},404);
    const donationPatch:Record<string,unknown>={status,verified_by:null,verified_at:status==="verified"?new Date().toISOString():null,fund_grant_application_id:null};
    if(status==="verified" && !old.case_id) {
      const target=safe(old.target_label,120);
      if(target) {
        const {data:caseMatch}=await db.from("rescue_cases").select("id").eq("case_code",target).eq("publication","published").maybeSingle();
        if(caseMatch?.id) donationPatch.case_id=caseMatch.id;
        else {
          const {data:grantMatch}=await db.from("fund_grant_applications").select("id").eq("reference_code",target).in("status",["approved","assistance_provided"]).maybeSingle();
          if(grantMatch?.id) donationPatch.fund_grant_application_id=grantMatch.id;
        }
      }
    }
    const {data,error}=await db.from("donations").update(donationPatch).eq("id",id).select("*").single();
    if(error) return reply({error:error.message},400);
    if(status==="verified") {
      const {error:feedError}=await db.from("public_donation_feed").upsert({
        donation_id:id, donor:old.show_name?old.donor_name:"Anonymous", amount:old.amount,
        category:old.category||"Animal Welfare", case_id:old.case_id||null,
        created_at:old.created_at, target_label:old.target_label||null
      },{onConflict:"donation_id"});
      if(feedError) return reply({error:"Donation status saved, but public feed update failed: "+feedError.message},500);
    } else {
      await db.from("public_donation_feed").delete().eq("donation_id",id);
    }
    await audit("Donations","Donation "+status,id,"Founder reviewed payment as "+status,session);
    return reply({ok:true,donation:data});
  }
  if(action==="expense_review") {
    const id=safe(body.id,80),status=safe(body.status,20);
    if(!id||!["pending","approved","rejected","paid"].includes(status)) return reply({error:"Invalid expense review."},400);
    const patch:Record<string,unknown>={status,approved_by:null};
    if(body.description!==undefined) patch.description=safe(body.description,1000);
    if(body.amount!==undefined) { const n=Number(body.amount); if(!Number.isFinite(n)||n<=0)return reply({error:"Enter a valid expense amount."},400); patch.amount=n; }
    const {data,error}=await db.from("expenses").update(patch).eq("id",id).select("*").maybeSingle();
    if(error||!data)return reply({error:error?.message||"Expense not found."},400);
    await audit("Expenses","Expense "+status,id,"Founder updated expense status to "+status,session);
    return reply({ok:true,expense:data});
  }
  if(action==="case_update") {
    const id=safe(body.case_id,80),note=safe(body.note,2000);
    if(!id||!note)return reply({error:"Enter a case update."},400);
    const {data:createdUpdate,error}=await db.from("case_updates").insert({case_id:id,note,public_visible:body.public_visible===true,created_by:null}).select("id").single();
    if(error||!createdUpdate)return reply({error:error?.message||"The case update could not be saved."},400);
    if(body.public_visible===true) {
      const {data:caseRow}=await db.from("rescue_cases").select("publication,status,extra").eq("id",id).maybeSingle();
      const extra=(caseRow?.extra&&typeof caseRow.extra==="object")?caseRow.extra as Record<string,unknown>:{};
      const completed=extra.completed===true;
      const closed=["closed","completed","recovered"].includes(String(caseRow?.status||"").toLowerCase());
      const isPublic=!!caseRow&&((caseRow.publication==="published"&&!completed&&!closed)||(caseRow.publication==="archived"&&completed));
      await syncPublicCaseEvents(id,isPublic,isPublic?"progress":undefined,isPublic?"progress:"+String(createdUpdate.id):undefined,false);
    }
    await audit("Rescue Appeals",body.public_visible===true?"Public progress update":"Private case note added",id,body.public_visible===true?"Founder published a public progress update.":"Founder added a private case note.",session);
    return reply({ok:true});
  }
  if(action==="message_handled") {
    const id=safe(body.id,80);
    const {error}=await db.from("contact_messages").update({handled:body.handled===true}).eq("id",id);
    if(error)return reply({error:error.message},400);
    await audit("Messages","Message status updated",id,"Founder updated contact message status",session);
    return reply({ok:true});
  }
  if(action==="volunteer_review") {
    const id=safe(body.id,80),status=safe(body.status,20);
    if(!id||!["new","reviewed","approved","rejected"].includes(status))return reply({error:"Invalid volunteer review."},400);
    const {error}=await db.from("volunteer_applications").update({status,reviewed_at:new Date().toISOString(),reviewed_by:null}).eq("id",id);
    if(error)return reply({error:error.message},400);
    await audit("Volunteers","Volunteer "+status,id,"Founder reviewed volunteer application",session);
    return reply({ok:true});
  }
  if(action==="story_update") {
    const id=safe(body.id,80);
    const patch:Record<string,unknown>={};
    if(body.published!==undefined)patch.published=body.published===true;
    if(body.title!==undefined)patch.title=safe(body.title,180);
    if(body.body!==undefined)patch.body=safe(body.body,5000);
    if(body.location!==undefined)patch.location=safe(body.location,180);
    const {error}=await db.from("stories").update(patch).eq("id",id);
    if(error)return reply({error:error.message},400);
    await audit("Stories","Story updated",id,"Founder updated a story",session);
    return reply({ok:true});
  }
  if(action==="setting_update") {
    const key=safe(body.key,100);
    if(!key||body.value===undefined)return reply({error:"Invalid setting."},400);
    const {error}=await db.from("site_settings").upsert({key,value:body.value,updated_at:new Date().toISOString()},{onConflict:"key"});
    if(error)return reply({error:error.message},400);
    await audit("Website","Setting updated",key,"Founder updated website setting",session);
    return reply({ok:true});
  }
  if(action==="profile_update") {
    const id=safe(body.id,80),status=safe(body.status,20),role=safe(body.role,20);
    if(!id||!["pending","approved","rejected","suspended"].includes(status)||!["founder","team"].includes(role))return reply({error:"Invalid team account update."},400);
    const {error}=await db.from("profiles").update({status,role}).eq("id",id);
    if(error)return reply({error:error.message},400);
    await audit("Team","Team profile updated",id,"Founder updated Team account status and role",session);
    return reply({ok:true});
  }
  if(action==="change_founder_code") {
    const newPin=safe(body.new_pin,100);
    if(newPin.length<8)return reply({error:"Use at least 8 characters for the Founder code."},400);
    const {data,error}=await db.rpc("vf_founder_pin_change",{p_new_pin:newPin});
    if(error||data!==true)return reply({error:error?.message||"Founder code could not be changed."},400);
    await audit("Security","Founder access code changed","founder","Founder rotated the server-side access code",session);
    return reply({ok:true});
  }
  return reply({error:"Unknown action."},400);
});