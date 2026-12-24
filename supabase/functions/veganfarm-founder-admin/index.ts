import { createClient } from "npm:@supabase/supabase-js@2";
import { reviewFounderFinancial } from "./financial-review.mjs";

const URL = Deno.env.get("SUPABASE_URL") ?? "";
const KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const ORIGIN = "https://veganfarmmovement.github.io";
const headers = {
  "Access-Control-Allow-Origin": ORIGIN,
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Vary": "Origin",
};
const timeoutFetch: typeof fetch = (input,init={}) => fetch(input,{...init,signal:init.signal ?? AbortSignal.timeout(8000)});
const db = URL && KEY ? createClient(URL, KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: timeoutFetch },
}) : null;
const reply = (data: Record<string, unknown>, status=200, requestId?:string) => new Response(JSON.stringify(data), {
  status, headers: { ...headers, "Content-Type":"application/json", "Cache-Control":"no-store", ...(requestId ? {"X-Request-ID":requestId} : {}) }
});
const sha = async (v:string) => {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v));
  return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("");
};
const token = () => [...crypto.getRandomValues(new Uint8Array(32))].map(x=>x.toString(16).padStart(2,"0")).join("");
const ip = (r:Request) => r.headers.get("cf-connecting-ip") || r.headers.get("x-real-ip") || r.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
const safe = (v:unknown,max=4000) => typeof v==="string" ? v.trim().slice(0,max) : "";
async function audit(module:string,action:string,id:string,detail:string) {
  await db!.from("audit_log").insert({actor:null,actor_role:"founder",module,action,record_id:id,record_ref:id,detail});
}
async function valid(tokenValue:string):Promise<"valid"|"invalid"|"unavailable"> {
  if(!/^[0-9a-f]{64}$/.test(tokenValue)) return "invalid";
  try {
    const {data,error}=await db!.rpc("vf_founder_gate_session_valid",{p_token_hash:await sha(tokenValue)});
    if(error) return "unavailable";
    return data===true ? "valid" : "invalid";
  } catch {
    return "unavailable";
  }
}
async function signed(bucket:string,path:string,expiresIn=900) {
  if(!path) return null;
  const {data,error}=await db!.storage.from(bucket).createSignedUrl(path,expiresIn);
  return error ? null : data?.signedUrl || null;
}
async function signedCasePhoto(p:string) {
  const c:Record<string,unknown>={};
  if(p.startsWith("rescue-case-photos/")) c.photo_url=await signed("rescue-case-photos",p.slice("rescue-case-photos/".length));
  else if(p.startsWith("case-photos/")) c.photo_url=await signed("case-photos",p.slice("case-photos/".length));
  else if(p) c.photo_url=await signed("case-photos",p)||await signed("rescue-case-photos",p);
  return typeof c.photo_url==="string"?c.photo_url:null;
}
async function load(tokenHash:string) {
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
  const {data:settlementDashboard,error:settlementError}=await db!.rpc("vf_founder_settlement_dashboard",{p_token_hash:tokenHash});
  if(settlementError) throw new Error("Settlement dashboard could not be loaded.");
  result.settlement_dashboard=settlementDashboard||{};
  const docs=result.documents as Record<string,unknown>[];
  const donations=result.donations as Record<string,unknown>[];
  const expenses=result.expenses as Record<string,unknown>[];
  const cases=result.cases as Record<string,unknown>[];
  // Private file URLs are created only on explicit Founder request, not during dashboard loading.
  return result;
}
export async function handleRequest(req:Request){
  if(req.method==="OPTIONS") return new Response("ok",{headers});
  if(req.method!=="POST") return reply({error:"Method not allowed."},405);
  const origin=req.headers.get("origin");
  if(origin && origin!==ORIGIN) return reply({error:"Origin not allowed."},403);
  if(!db) return reply({error:"Founder service is not configured."},500);
  let body:Record<string,unknown>;
  try {
    if ((req.headers.get("content-type") || "").toLowerCase().includes("multipart/form-data")) {
      const form = await req.formData();
      body = {};
      for (const [key, value] of form.entries()) {
        if (typeof value === "string") body[key] = value;
        else if (key === "evidence" && value instanceof File) body.evidence = value;
      }
    } else {
      body = await req.json();
    }
  } catch { return reply({error:"Invalid request."},400); }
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
  const authorization=await valid(session);
  if(authorization!=="valid")
    return authorization==="unavailable"
      ? reply({error:"Founder authorization service is temporarily unavailable."},503)
      : reply({error:"Founder session expired. Sign in again."},401);
  try {
  if(action==="load") {
    try { return reply({ok:true,data:await load(await sha(session))}); }
    catch(e) { console.error("Founder dashboard load failed",e); return reply({error:"Financial dashboard is temporarily unavailable."},503); }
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
    } else if(kind==="settlement_evidence") {
      const {data,error}=await db.from("payout_settlement_attempts").select("evidence_path").eq("id",id).maybeSingle();
      if(error||!data||!data.evidence_path) return reply({error:"Settlement evidence not found."},404);
      bucket="expense-settlement-evidence"; path=safe(data.evidence_path,500);
    } else if(kind==="case_photo") {
      const {data,error}=await db.from("rescue_cases").select("photo_path").eq("id",id).maybeSingle();
      if(error||!data) return reply({error:"Case photograph not found."},404);
      path=safe(data.photo_path,1000);
      const url=path?await signedCasePhoto(path):null;
      if(!url) return reply({error:"Case photograph is unavailable."},404);
      return reply({ok:true,url});
    } else return reply({error:"Unsupported document type."},400);
    if(!path) return reply({error:"No file is attached to this record."},404);
    const url=await signed(bucket,path,kind==="settlement_evidence"?60:900);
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
    if(body.correction_requested===true) {
      if(publication!=="pending_review" || !safe(body.review_note,2000).trim()) return reply({error:"A correction explanation is required."},400);
      patch.publication_status="Corrections requested";
    }
    if(body.project_id!==undefined) {
      const project=safe(body.project_id,30);
      if(!["animal_welfare","education","social_welfare"].includes(project)) return reply({error:"Choose a valid project."},400);
      patch.project_id=project;
    }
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
      if(isComplete) {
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
        // Copy the submitted animal photograph into the public case-photos bucket only
        // when the Founder completes the appeal. Medical documents remain private.
        const storedPath=safe(current.photo_path,500);
        if(storedPath && !current.photo_url) {
          const bucketPrefix=storedPath.startsWith("case-photos/")?"case-photos/":storedPath.startsWith("rescue-case-photos/")?"rescue-case-photos/":"";
          const sourcePath=bucketPrefix?storedPath.slice(bucketPrefix.length):storedPath;
          const sourceBuckets=bucketPrefix?[bucketPrefix.slice(0,-1)]:["case-photos","rescue-case-photos"];
          let photoBlob:Blob|null=null,photoReadMessage="";
          for(const sourceBucket of sourceBuckets){
            const {data:blob,error:readError}=await db.storage.from(sourceBucket).download(sourcePath);
            if(!readError&&blob){photoBlob=blob;break;}
            photoReadMessage=readError?.message||"Image not found";
          }
          if(photoBlob) {
            const ext=(sourcePath.split(".").pop()||"jpg").toLowerCase();
            const contentType=ext==="png"?"image/png":ext==="webp"?"image/webp":"image/jpeg";
            const publicPath="completed/"+id+"."+ext;
            const {error:photoWriteError}=await db.storage.from("case-photos").upload(publicPath,photoBlob,{contentType,upsert:true});
            if(!photoWriteError) { patch.photo_path="case-photos/"+publicPath; patch.photo_url=null; }
            else console.error("Completed case photo copy failed",photoWriteError.message);
          } else console.error("Completed case photo read failed",photoReadMessage);
        }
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
    await audit("Rescue Appeals","Case "+publication,id,"Founder changed publication to "+publication);
    return reply({ok:true,case:data});
  }
  if(action==="donation_review") {
    const requestId=crypto.randomUUID();
    const result=await reviewFounderFinancial({
      rpc:(name:string,args:Record<string,unknown>)=>db!.rpc(name,args),
      kind:"donation",
      id:safe(body.id,80),
      status:safe(body.status,20),
      tokenHash:await sha(session),
      requestId
    });
    return reply(result.body,result.status,requestId);
  }
  if(action==="expense_review") {
    const requestId=crypto.randomUUID();
    // Amount and receipt changes must be separate audited actions, not mixed
    // with irreversible status decisions.
    if(body.amount!==undefined||body.description!==undefined)
      return reply({error:"Expense details cannot be edited during financial review.",request_id:requestId},409,requestId);
    const result=await reviewFounderFinancial({
      rpc:(name:string,args:Record<string,unknown>)=>db!.rpc(name,args),
      kind:"expense",
      id:safe(body.id,80),
      status:safe(body.status,20),
      tokenHash:await sha(session),
      requestId
    });
    return reply(result.body,result.status,requestId);
  }
  if(action==="settlement_start") {
    const requestId=crypto.randomUUID(),id=safe(body.id,80),key=safe(body.idempotency_key,80);
    if(!/^[0-9a-f-]{36}$/i.test(id)||!/^[0-9a-f-]{36}$/i.test(key)) return reply({error:"A valid expense and idempotency key are required.",request_id:requestId},400,requestId);
    try {
      const {data,error}=await db.rpc("vf_expense_settlement_start_atomic",{p_token_hash:await sha(session),p_expense_id:id,p_idempotency_key:key});
      if(error) return reply({error:error.code==="23505"?"A payout attempt with this request key already exists.":error.code==="22023"?"Only approved or failed expenses can enter processing.":"Settlement could not be started.",request_id:requestId},error.code==="23505"?409:error.code==="22023"?409:503,requestId);
      return reply({ok:true,settlement:data,request_id:requestId},200,requestId);
    } catch { return reply({error:"Settlement service is temporarily unavailable.",request_id:requestId},503,requestId); }
  }
  if(action==="settlement_upload") {
    const requestId=crypto.randomUUID(),attemptId=safe(body.settlement_id,80),file=body.evidence;
    if(!/^[0-9a-f-]{36}$/i.test(attemptId)||!(file instanceof File)) return reply({error:"Choose a settlement evidence file.",request_id:requestId},400,requestId);
    if(file.size<1||file.size>5242880) return reply({error:"Evidence must be between 1 byte and 5 MB.",request_id:requestId},413,requestId);
    const bytes=new Uint8Array(await file.arrayBuffer()),mime=file.type.toLowerCase();
    const filename=file.name.toLowerCase();
    const extensionOk=(mime==="application/pdf"&&filename.endsWith(".pdf"))
      ||(mime==="image/jpeg"&&(filename.endsWith(".jpg")||filename.endsWith(".jpeg")))
      ||(mime==="image/png"&&filename.endsWith(".png"));
    const isJpeg=bytes.length>=3&&bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff;
    const isPng=bytes.length>=8&&[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v);
    const isPdf=bytes.length>=5&&new TextDecoder().decode(bytes.slice(0,5))==="%PDF-";
    if(!extensionOk||!((mime==="image/jpeg"&&isJpeg)||(mime==="image/png"&&isPng)||(mime==="application/pdf"&&isPdf)))
      return reply({error:"File content does not match an allowed PDF, JPEG or PNG type.",request_id:requestId},415,requestId);
    const digest=await crypto.subtle.digest("SHA-256",bytes);
    const checksum=[...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,"0")).join("");
    const {data:attempt,error:attemptError}=await db.from("payout_settlement_attempts").select("id,expense_id,status,evidence_path").eq("id",attemptId).maybeSingle();
    if(attemptError||!attempt||attempt.status!=="processing"||attempt.evidence_path)
      return reply({error:"This processing attempt cannot accept new or replacement evidence.",request_id:requestId},409,requestId);
    const objectPath=attempt.expense_id+"/"+attempt.id+"/"+checksum;
    const {error:uploadError}=await db.storage.from("expense-settlement-evidence").upload(objectPath,bytes,{contentType:mime,upsert:false,cacheControl:"0"});
    if(uploadError) return reply({error:"Evidence upload failed. No settlement was recorded.",request_id:requestId},409,requestId);
    const {data,error}=await db.rpc("vf_expense_settlement_evidence_atomic",{
      p_token_hash:await sha(session),p_settlement_id:attemptId,p_object_path:objectPath,
      p_sha256:checksum,p_mime:mime,p_size:file.size
    });
    if(error) {
      await db.storage.from("expense-settlement-evidence").remove([objectPath]);
      return reply({error:"Evidence could not be registered. The uploaded temporary object was removed.",request_id:requestId},409,requestId);
    }
    return reply({ok:true,settlement:data,request_id:requestId},200,requestId);
  }
  if(action==="settlement_verify") {
    const requestId=crypto.randomUUID(),attemptId=safe(body.settlement_id,80),reference=safe(body.payout_reference,160);
    if(!/^[0-9a-f-]{36}$/i.test(attemptId)||!reference) return reply({error:"A settlement attempt and transaction reference are required.",request_id:requestId},400,requestId);
    const {data:attempt,error:attemptError}=await db.from("payout_settlement_attempts").select("id,status,evidence_path,evidence_sha256").eq("id",attemptId).maybeSingle();
    if(attemptError||!attempt||attempt.status!=="processing"||!attempt.evidence_path||!attempt.evidence_sha256)
      return reply({error:"Verified settlement evidence is required before marking paid.",request_id:requestId},409,requestId);
    const {data:file,error:downloadError}=await db.storage.from("expense-settlement-evidence").download(attempt.evidence_path);
    if(downloadError||!file) return reply({error:"Private settlement evidence could not be verified.",request_id:requestId},503,requestId);
    const bytes=new Uint8Array(await file.arrayBuffer()),digest=await crypto.subtle.digest("SHA-256",bytes);
    const actual=[...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,"0")).join("");
    if(actual!==attempt.evidence_sha256) return reply({error:"Settlement evidence integrity check failed.",request_id:requestId},409,requestId);
    const {data,error}=await db.rpc("vf_expense_settlement_verify_atomic",{
      p_token_hash:await sha(session),p_settlement_id:attemptId,p_payout_reference:reference,p_expected_sha256:actual
    });
    if(error) return reply({error:error.code==="23505"?"This payout reference has already been used.":"Settlement verification was rejected; the expense remains unpaid.",request_id:requestId},error.code==="23505"?409:409,requestId);
    return reply({ok:true,settlement:data,request_id:requestId},200,requestId);
  }
  if(action==="settlement_fail") {
    const requestId=crypto.randomUUID(),attemptId=safe(body.settlement_id,80),reason=safe(body.reason,500);
    if(!/^[0-9a-f-]{36}$/i.test(attemptId)||reason.length<3) return reply({error:"A settlement attempt and failure reason are required.",request_id:requestId},400,requestId);
    const {data,error}=await db.rpc("vf_expense_settlement_fail_atomic",{p_token_hash:await sha(session),p_settlement_id:attemptId,p_reason:reason});
    if(error) return reply({error:"Only a current processing attempt can be marked failed.",request_id:requestId},409,requestId);
    return reply({ok:true,settlement:data,request_id:requestId},200,requestId);
  }
  if(action==="case_update") {
    const id=safe(body.case_id,80),note=safe(body.note,2000);
    if(!id||!note)return reply({error:"Enter a case update."},400);
    const {error}=await db.from("case_updates").insert({case_id:id,note,public_visible:body.public_visible===true,created_by:null});
    if(error)return reply({error:error.message},400);
    await audit("Rescue Appeals","Case update added",id,"Founder added a case update");
    return reply({ok:true});
  }
  if(action==="message_handled") {
    const id=safe(body.id,80);
    const {error}=await db.from("contact_messages").update({handled:body.handled===true}).eq("id",id);
    if(error)return reply({error:error.message},400);
    await audit("Messages","Message status updated",id,"Founder updated contact message status");
    return reply({ok:true});
  }
  if(action==="volunteer_review") {
    const id=safe(body.id,80),status=safe(body.status,20);
    if(!id||!["new","reviewed","approved","rejected"].includes(status))return reply({error:"Invalid volunteer review."},400);
    const {error}=await db.from("volunteer_applications").update({status,reviewed_at:new Date().toISOString(),reviewed_by:null}).eq("id",id);
    if(error)return reply({error:error.message},400);
    await audit("Volunteers","Volunteer "+status,id,"Founder reviewed volunteer application");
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
    await audit("Stories","Story updated",id,"Founder updated a story");
    return reply({ok:true});
  }
  if(action==="setting_update") {
    const key=safe(body.key,100);
    if(!key||body.value===undefined)return reply({error:"Invalid setting."},400);
    const {error}=await db.from("site_settings").upsert({key,value:body.value,updated_at:new Date().toISOString()},{onConflict:"key"});
    if(error)return reply({error:error.message},400);
    await audit("Website","Setting updated",key,"Founder updated website setting");
    return reply({ok:true});
  }
  if(action==="profile_update") {
    const id=safe(body.id,80),status=safe(body.status,20),role=safe(body.role,20);
    if(!id||!["pending","approved","rejected","suspended"].includes(status)||!["founder","team"].includes(role))return reply({error:"Invalid team account update."},400);
    const {error}=await db.from("profiles").update({status,role}).eq("id",id);
    if(error)return reply({error:error.message},400);
    await audit("Team","Team profile updated",id,"Founder updated Team account status and role");
    return reply({ok:true});
  }
  if(action==="change_founder_code") {
    const newPin=safe(body.new_pin,100);
    if(newPin.length<8)return reply({error:"Use at least 8 characters for the Founder code."},400);
    const {data,error}=await db.rpc("vf_founder_pin_change",{p_new_pin:newPin});
    if(error||data!==true)return reply({error:error?.message||"Founder code could not be changed."},400);
    await audit("Security","Founder access code changed","founder","Founder rotated the server-side access code");
    return reply({ok:true});
  }
  return reply({error:"Unknown action."},400);
  } catch (error) {
    console.error("Founder backend request failed",error);
    return reply({error:"Founder service temporarily unavailable. Retry safely."},503);
  }
}

if (import.meta.main) Deno.serve(handleRequest);
