import { createClient } from "npm:@supabase/supabase-js@2";

const URL = Deno.env.get("SUPABASE_URL") ?? "";
const KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const ORIGIN = "https://veganfarmmovement.github.io";
const db = URL && KEY ? createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
const headers = {
  "Access-Control-Allow-Origin": ORIGIN,
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Vary": "Origin",
};
const reply = (data: Record<string, unknown>, status=200) => new Response(JSON.stringify(data), {
  status, headers: { ...headers, "Content-Type":"application/json", "Cache-Control":"no-store" }
});
const safe = (v: unknown, max=4000) => typeof v === "string" ? v.trim().slice(0,max) : "";
const sha = async (v: string) => {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v));
  return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("");
};
const ext = (type: string) => ({
  "image/jpeg":"jpg","image/png":"png","image/webp":"webp","application/pdf":"pdf",
  "video/mp4":"mp4","video/webm":"webm","video/quicktime":"mov"
} as Record<string,string>)[type] || "bin";
function validFile(file: File, max: number, types: string[]) {
  return file.size > 0 && file.size <= max && types.includes(file.type);
}
async function signatureOk(file: File) {
  const b = new Uint8Array(await file.slice(0,16).arrayBuffer());
  const t = file.type;
  if (t==="image/jpeg") return b[0]===0xff && b[1]===0xd8 && b[2]===0xff;
  if (t==="image/png") return b[0]===0x89 && b[1]===0x50 && b[2]===0x4e && b[3]===0x47;
  if (t==="image/webp") return String.fromCharCode(...b.slice(0,4))==="RIFF" && String.fromCharCode(...b.slice(8,12))==="WEBP";
  if (t==="application/pdf") return String.fromCharCode(...b.slice(0,5))==="%PDF-";
  if (t==="video/mp4" || t==="video/quicktime") return String.fromCharCode(...b.slice(4,8))==="ftyp";
  if (t==="video/webm") return b[0]===0x1a && b[1]===0x45 && b[2]===0xdf && b[3]===0xa3;
  return false;
}
async function signed(bucket: string, path: string, seconds=3600) {
  const {data,error}=await db!.storage.from(bucket).createSignedUrl(path,seconds);
  return error ? null : data?.signedUrl || null;
}
async function mapLimit<T,R>(items:T[],limit:number,fn:(item:T)=>Promise<R>):Promise<R[]> {
  const results:R[]=new Array(items.length);
  let cursor=0;
  const workers=Array.from({length:Math.min(Math.max(1,limit),items.length)},async()=>{
    while(true) {
      const index=cursor++;
      if(index>=items.length) return;
      results[index]=await fn(items[index]);
    }
  });
  await Promise.all(workers);
  return results;
}
function ip(req: Request) {
  return req.headers.get("cf-connecting-ip") || req.headers.get("x-real-ip") ||
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}
async function rateLimit(req: Request, action: string, max=5) {
  const digest=await sha(ip(req)+"|"+KEY);
  const {error:insertError}=await db!.from("public_intake_rate_limits").insert({ip_hash:digest,action});
  if(insertError) throw new Error("Submission protection is temporarily unavailable.");
  const since=new Date(Date.now()-60*60*1000).toISOString();
  const {count,error}=await db!.from("public_intake_rate_limits").select("id",{count:"exact",head:true})
    .eq("ip_hash",digest).eq("action",action).gte("created_at",since);
  if(error) throw new Error("Submission protection is temporarily unavailable.");
  if((count||0)>max) throw new Error("Too many attempts. Please try again later.");
}
async function verifiedUser(req: Request) {
  const authorization=req.headers.get("authorization")||"";
  const jwt=authorization.replace(/^Bearer\s+/i,"");
  if(!jwt) return null;
  const {data,error}=await db!.auth.getUser(jwt);
  if(error || !data.user || !data.user.email || !data.user.email_confirmed_at) return null;
  return data.user;
}
async function founderValid(tokenValue: string) {
  if(!/^[0-9a-f]{64}$/.test(tokenValue)) return false;
  const {data,error}=await db!.rpc("vf_founder_gate_session_valid",{p_token_hash:await sha(tokenValue)});
  return !error && data===true;
}
async function uploadFiles(bucket: string, id: string, files: File[], max: number, types: string[]) {
  if(!files.length) return [];
  const valid=await Promise.all(files.map(async file=>{
    if(!validFile(file,max,types)) throw new Error("One or more files are too large or use an unsupported format.");
    if(!(await signatureOk(file))) throw new Error("A file does not match its declared file type.");
    return file;
  }));
  const results=await Promise.allSettled(valid.map(async file=>{
    const path=id+"/"+crypto.randomUUID()+"."+ext(file.type);
    const {error}=await db!.storage.from(bucket).upload(path,file,{contentType:file.type,upsert:false});
    if(error) throw new Error("A supporting file could not be uploaded.");
    return path;
  }));
  const paths=results.filter((r):r is PromiseFulfilledResult<string>=>r.status==="fulfilled").map(r=>r.value);
  const failed=results.find((r):r is PromiseRejectedResult=>r.status==="rejected");
  if(failed) {
    await cleanFiles(bucket,paths);
    throw failed.reason instanceof Error?failed.reason:new Error("A supporting file could not be uploaded.");
  }
  return paths;
}
async function cleanFiles(bucket: string, paths: string[]) {
  if(paths.length) await db!.storage.from(bucket).remove(paths);
}
async function handle(req: Request) {
  if(req.method==="OPTIONS") return new Response("ok",{headers});
  if(req.method!=="POST") return reply({error:"Method not allowed."},405);
  if(!db) return reply({error:"The application service is not configured."},503);
  let body: Record<string,unknown>={};
  let requestForm: FormData|null=null;
  const contentType=req.headers.get("content-type")||"";
  if(contentType.includes("application/json")) {
    try { body=await req.json(); } catch { return reply({error:"Invalid request."},400); }
  } else if(contentType.includes("multipart/form-data")) {
    try { requestForm=await req.clone().formData(); body.action=requestForm.get("action"); }
    catch { return reply({error:"Invalid form submission."},400); }
  }
  const action=safe(body.action,60);
  try {
    if(action==="list_funding_dashboard") {
      const monthParts=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit"}).formatToParts(new Date());
      const currentMonth=monthParts.find(p=>p.type==="year")!.value+"-"+monthParts.find(p=>p.type==="month")!.value;
      const {error:educationEnsureError}=await db.from("education_monthly_appeals").upsert({month:currentMonth,target_amount:7000,status:"pending"},{onConflict:"month",ignoreDuplicates:true});
      if(educationEnsureError) throw new Error("The monthly education appeal lifecycle could not be loaded.");
      const [caseResult,grantResult,donationResult,expenseResult,educationRowsResult]=await Promise.all([
        db.from("rescue_cases").select("id,case_code,animal_name,animal_type,location,hospital,condition,medical_condition,treatment,treatment_status,description,kind,status,publication,target_amount,fundraising_target,urgent,photo_path,photo_url,created_at,updated_at,extra").in("publication",["published","archived"]).order("created_at",{ascending:false}).limit(150),
        db.from("fund_grant_applications").select("id,reference_code,assistance_type,city,state,amount_requested,amount_arranged,status,created_at,updated_at").in("status",["approved","assistance_provided"]).order("updated_at",{ascending:false}).limit(150),
        db.from("donations").select("id,donor_name,show_name,amount,gross_amount,operating_allocation,category,target_label,case_id,fund_grant_application_id,created_at,verified_at").eq("status","verified").order("verified_at",{ascending:false}).limit(5000),
        db.from("expenses").select("id,case_id,amount,category,expense_date,status").in("status",["approved","paid"]).not("case_id","is",null).order("expense_date",{ascending:false}).limit(10000),
        db.from("education_monthly_appeals").select("month,target_amount,status,created_at,reviewed_at").order("month",{ascending:false}).limit(120)
      ]);
      if(caseResult.error||grantResult.error||donationResult.error||expenseResult.error||educationRowsResult.error) throw new Error("The approved funding dashboard could not be loaded.");
      const donations=donationResult.data||[];
      const byCase=new Map<string,Record<string,unknown>[]>(),byGrant=new Map<string,Record<string,unknown>[]>(),byTarget=new Map<string,Record<string,unknown>[]>();
      const add=(map:Map<string,Record<string,unknown>[]>,key:string,row:Record<string,unknown>)=>{if(!key)return;const group=map.get(key)||[];group.push(row);map.set(key,group);};
      for(const donation of donations) {
        add(byCase,String(donation.case_id||""),donation);
        add(byGrant,String(donation.fund_grant_application_id||""),donation);
        add(byTarget,safe(donation.target_label,120),donation);
      }
      const expensesByCase=new Map<string,Record<string,unknown>[]>();
      for(const expense of expenseResult.data||[]) add(expensesByCase,String(expense.case_id||""),expense);
      const caseDonations=(row:Record<string,unknown>,label:string)=>[
        ...(byCase.get(String(row.id||""))||[]),
        ...(byTarget.get(label)||[]).filter(d=>!d.case_id&&!d.fund_grant_application_id)
      ];
      const grantDonations=(row:Record<string,unknown>,label:string)=>[
        ...(byGrant.get(String(row.id||""))||[]),
        ...(byTarget.get(label)||[]).filter(d=>!d.case_id&&!d.fund_grant_application_id)
      ];
      const monthlyDonors=(rows:Record<string,unknown>[])=>rows.map(d=>({donor:d.show_name===true?safe(d.donor_name,80)||"Supporter":"Anonymous",amount:d.gross_amount!==null&&d.gross_amount!==undefined?(Number(d.gross_amount)||0):(Number(d.amount)||0),created_at:d.verified_at||d.created_at}));
      const creditedRaised=(rows:Record<string,unknown>[])=>rows.reduce((n,d)=>n+(Number(d.amount)||0),0);
      const cleanDonation=(d:Record<string,unknown>)=>{
        const hasSplit=d.gross_amount!==null && d.gross_amount!==undefined;
        const net=hasSplit?(Number(d.amount)||0):0,operating=hasSplit?(Number(d.operating_allocation)||0):0;
        const gross=hasSplit?(Number(d.gross_amount)||0):(Number(d.amount)||0);
        return {donor:d.show_name===true?safe(d.donor_name,80)||"Supporter":"Anonymous",gross_amount:gross,operating_allocation:operating,appeal_amount:net,legacy_amount:hasSplit?0:gross,allocation_status:hasSplit?"80_20_applied":"legacy_allocation_not_recorded",category:safe(d.category,80),target_label:safe(d.target_label,120),created_at:d.verified_at||d.created_at};
      };
      const caseCards=[];
      const seenCaseKeys=new Set<string>();
      for(const row of caseResult.data||[]) {
        if(row.publication==="archived" && !(row.extra && row.extra.completed===true)) continue;
        const uniqueCaseKey=String(row.id||row.case_code||"");
        if(!uniqueCaseKey||seenCaseKeys.has(uniqueCaseKey)) continue;
        seenCaseKeys.add(uniqueCaseKey);
        const isMonthlyFeeding=/feeding/i.test(String(row.kind||""));
        const monthlyLabel=isMonthlyFeeding?"VF-MONTHLY-FEEDING-"+safe(row.case_code,40)+"-"+currentMonth:"";
        const linked=isMonthlyFeeding?(byTarget.get(monthlyLabel)||[]):caseDonations(row,safe(row.case_code,120));
        const recordedRaised=creditedRaised(linked);
        const openingRaised=isMonthlyFeeding?0:Number(row.extra&&row.extra.raised_amount_override)||0;
        const raised=recordedRaised+openingRaised;
        const gross=linked.reduce((n,d)=>n+(d.gross_amount!==null&&d.gross_amount!==undefined?(Number(d.gross_amount)||0):(Number(d.amount)||0)),0);
        const operating=linked.reduce((n,d)=>n+(d.gross_amount!==null&&d.gross_amount!==undefined?(Number(d.operating_allocation)||0):0),0);
        const legacy=linked.reduce((n,d)=>n+(d.gross_amount===null||d.gross_amount===undefined?(Number(d.amount)||0):0),0);
        // Prefer the private uploaded case photograph over any legacy photo_url.
        // Older records may contain an invalid public URL for a private bucket.
        let photo="";
        if(row.photo_path) {
          const stored=safe(row.photo_path,600);
          if(stored.startsWith("case-photos/")) photo=await signed("case-photos",stored.slice(12),3600)||"";
          else if(stored.startsWith("rescue-case-photos/")) photo=await signed("rescue-case-photos",stored.slice(19),3600)||"";
          else photo=await signed("case-photos",stored,3600)||await signed("rescue-case-photos",stored,3600)||"";
        }
        if(!photo) photo=safe(row.photo_url,1000);
        const completed=row.extra&&row.extra.completed===true||/^(completed|recovered|closed)$/i.test(String(row.status||""));
        const approvedCaseExpenses=completed?(expensesByCase.get(String(row.id||""))||[]):[];
        const completedExpenseTotal=approvedCaseExpenses.reduce((n,e)=>n+(Number(e.amount)||0),0);
        const expenseCategories=new Map<string,{amount:number,count:number}>();
        approvedCaseExpenses.forEach(e=>{const key=safe(e.category,80)||"Other approved expense";const v=expenseCategories.get(key)||{amount:0,count:0};v.amount+=Number(e.amount)||0;v.count++;expenseCategories.set(key,v);});
        const impactSource=safe(row.extra&&row.extra.impact_source_url,1200);
        const instagramUrl=/^https:\/\/(?:www\.)?instagram\.com\/(?:p|reel|tv)\/[A-Za-z0-9_-]+\/?(?:\?.*)?$/.test(impactSource)?impactSource:"";
        const storageHost=URL.split("://").pop()!.split("/")[0];
        const publicMedia=(Array.isArray(row.extra&&row.extra.impact_media_urls)?row.extra.impact_media_urls:[]).map((v:unknown)=>safe(v,1500)).filter((v:string)=>{
          try{const u=new globalThis.URL(v);const sameStorage=u.hostname===storageHost&&u.pathname.startsWith("/storage/v1/object/public/")&&!u.search;const pages=u.hostname==="veganfarmmovement.github.io"&&u.pathname.startsWith("/Welfare/assets/")&&!u.search;return u.protocol==="https:"&&(sameStorage||pages);}catch(_){return false;}
        }).slice(0,8).map((url:string)=>({url,type:[".mp4",".webm",".mov"].some(ext=>url.toLowerCase().split("?")[0].endsWith(ext))?"video":"image"}));
        caseCards.push({
          id:row.id,reference:row.case_code||"",case_code:row.case_code||"",title:row.animal_name||"Animal welfare appeal",
          type:row.kind||"Treatment",animal_type:row.animal_type||"Animal",location:row.location||"",hospital:row.hospital||"",
          condition:row.medical_condition||row.condition||"",treatment:safe(row.treatment,1200),description:safe(row.description,2500),
          status:row.status||"Published",target_amount:isMonthlyFeeding?Number(row.extra&&row.extra.monthly_target_amount)||Number(row.target_amount||row.fundraising_target)||0:Number(row.target_amount||row.fundraising_target)||0,
          raised_amount:raised,gross_amount:gross,operating_allocation:operating,legacy_amount:legacy,photo_url:photo,urgent:row.urgent===true,created_at:row.created_at,
          pending_amount:Number(row.extra&&row.extra.pending_amount)||0,completed_amount:recordedRaised>0?recordedRaised:Number(row.extra&&row.extra.completed_amount)||0,
          completed_amount_source:recordedRaised>0?"verified_donations":(Number(row.extra&&row.extra.completed_amount)>0?"founder_recorded":"unavailable"),
          completed_gross_amount:completed?gross:0,completed_project_allocated_amount:completed?recordedRaised:0,
          completed_operating_allocation:completed?operating:0,completed_expense_total:completed?completedExpenseTotal:null,
          completed_expense_records:completed?approvedCaseExpenses.length:0,
          completed_expense_categories:Array.from(expenseCategories.entries()).map(([category,v])=>({category,amount:v.amount,records:v.count})),
          completed_balance:completed&&approvedCaseExpenses.length?recordedRaised-completedExpenseTotal:null,
          completed_balance_status:!completed?"not_applicable":!approvedCaseExpenses.length?"not_recorded":recordedRaised>completedExpenseTotal?"balance_remaining":recordedRaised<completedExpenseTotal?"additional_expense":"settled",
          completed_at:row.extra&&row.extra.completed_at||null,support_completed:completed,completed:completed,
          treatment_completed:row.extra&&row.extra.treatment_completed===true||/^(completed|recovered)$/i.test(String(row.treatment_status||"")),
          outcome:safe(row.extra&&row.extra.public_outcome,500)||safe(row.treatment_status||row.status,120),
          photo_is_illustrative:row.extra&&row.extra.image_is_illustrative===true,instagram_url:instagramUrl,public_media:publicMedia,
          target_label:isMonthlyFeeding?monthlyLabel:(row.case_code||""),support_category:"Animal Welfare",monthly:isMonthlyFeeding,
          support_frequency:isMonthlyFeeding?"Monthly":"One-time",month:currentMonth,donors:monthlyDonors(linked)
        });
      }
      const grantCards=(grantResult.data||[]).map(row=>{
        const linked=grantDonations(row,safe(row.reference_code,120));
        const raised=linked.reduce((n,d)=>n+(d.gross_amount!==null&&d.gross_amount!==undefined?(Number(d.amount)||0):0),0);
        const gross=linked.reduce((n,d)=>n+(d.gross_amount!==null&&d.gross_amount!==undefined?(Number(d.gross_amount)||0):0),0);
        const operating=linked.reduce((n,d)=>n+(d.gross_amount!==null&&d.gross_amount!==undefined?(Number(d.operating_allocation)||0):0),0);
        const legacy=linked.reduce((n,d)=>n+(d.gross_amount===null||d.gross_amount===undefined?(Number(d.amount)||0):0),0);
        return {id:row.id,reference:row.reference_code||"",title:row.assistance_type||"Fund Grant appeal",type:row.assistance_type||"Other assistance",appeal_kind:"Fund Grant",location:[row.city,row.state].filter(Boolean).join(", "),description:"An assistance request reviewed and approved by VEGANFARM. Personal and supporting-document details remain private.",status:row.status,target_amount:Number(row.amount_requested)||0,raised_amount:raised,gross_amount:gross,operating_allocation:operating,legacy_amount:legacy,photo_url:"",urgent:false,created_at:row.created_at,completed_amount:Number(row.amount_arranged)||0,completed:row.status==="assistance_provided",target_label:row.reference_code||"",support_category:"Human Welfare",donors:monthlyDonors(linked)};
      });
      const teacherTargetLabel="VF-MONTHLY-AASHRAM-TEACHER-"+currentMonth;
      const educationDonations=donations.filter(d=>/^VF-MONTHLY-AASHRAM-TEACHER-\d{4}-\d{2}$/.test(safe(d.target_label,120))&&!d.case_id&&!d.fund_grant_application_id);
      const educationByMonth=new Map<string,Record<string,unknown>[]>();
      for(const d of educationDonations){const month=safe(d.target_label,120).slice("VF-MONTHLY-AASHRAM-TEACHER-".length);add(educationByMonth,month,d);}
      const educationApprovalByMonth=new Map<string,Record<string,unknown>>();
      for(const row of educationRowsResult.data||[]) educationApprovalByMonth.set(String(row.month),row);
      const educationMonths=new Set<string>([...educationByMonth.keys(),...educationApprovalByMonth.keys(),currentMonth]);
      const educationHistory=Array.from(educationMonths).sort().map(month=>{
        const rows=educationByMonth.get(month)||[],approval=educationApprovalByMonth.get(month);
        const raised=creditedRaised(rows),grossReceived=rows.reduce((n,d)=>n+(d.gross_amount!==null&&d.gross_amount!==undefined?(Number(d.gross_amount)||0):(Number(d.amount)||0)),0);
        const target=Number(approval&&approval.target_amount)||7000;
        return {month,target_amount:target,status:safe(approval&&approval.status,20)||"historical",raised_amount:raised,gross_amount:grossReceived,remaining_amount:Math.max(0,target-raised),verified_contributions:rows.length,progress_percent:target?Math.min(100,Math.round(raised/target*100)):0,reviewed_at:approval&&approval.reviewed_at||null};
      });
      const currentEducation=educationHistory.find(x=>x.month===currentMonth)||{month:currentMonth,target_amount:7000,status:"pending",raised_amount:0,gross_amount:0,remaining_amount:7000,verified_contributions:0,progress_percent:0};
      const teacherDonations=educationByMonth.get(currentMonth)||[];
      const currentApproval=educationApprovalByMonth.get(currentMonth);
      const teacherCard={id:"monthly-aashram-teacher",reference:teacherTargetLabel,title:"Free English-Speaking Classes — Monthly Teacher Support",type:"Education",appeal_kind:"Monthly Education",location:"Maratha Aashram, Virar",description:"Support one month of the teacher cost for free in-person English-speaking classes. Students attend without fees. Only verified contributions are included in progress.",status:"Founder-approved monthly appeal",target_amount:7000,raised_amount:creditedRaised(teacherDonations),gross_amount:currentEducation.gross_amount,verified_contributions:teacherDonations.length,photo_url:"",urgent:false,created_at:(currentApproval&&currentApproval.created_at)||currentMonth+"-01T00:00:00+05:30",completed:false,target_label:teacherTargetLabel,support_category:"Human Welfare",monthly:true,month:currentMonth,donors:monthlyDonors(teacherDonations)};
      const all=donations.map(cleanDonation);
      const splitDonations=donations.filter(d=>d.gross_amount!==null&&d.gross_amount!==undefined);
      const legacyAmount=donations.filter(d=>d.gross_amount===null||d.gross_amount===undefined).reduce((n,d)=>n+(Number(d.amount)||0),0);
      const totalGross=splitDonations.reduce((n,d)=>n+(Number(d.gross_amount)||0),0);
      const totalProject=splitDonations.reduce((n,d)=>n+(Number(d.amount)||0),0);
      const totalOperating=splitDonations.reduce((n,d)=>n+(Number(d.operating_allocation)||0),0);
      const approvedTeacherAppeal=currentEducation.status==="approved"?[teacherCard]:[];
      const completedCases=caseCards.filter(c=>c.completed);
      const completedCasesWithExpenses=completedCases.filter(c=>Number(c.completed_expense_records)>0);
      const completedExpenseTotal=completedCasesWithExpenses.reduce((n,c)=>n+(Number(c.completed_expense_total)||0),0);
      const maximumCompletedCaseExpense=completedCasesWithExpenses.reduce((n,c)=>Math.max(n,Number(c.completed_expense_total)||0),0);
      return reply({ok:true,appeals:[...approvedTeacherAppeal,...caseCards,...grantCards].sort((a,b)=>new Date(b.created_at).getTime()-new Date(a.created_at).getTime()),monthly_education:{...currentEducation,approved:currentEducation.status==="approved",history:educationHistory.slice().reverse()},impact_totals:{completed_cases:completedCases.length,completed_cases_with_approved_expenses:completedCasesWithExpenses.length,aggregate_completed_case_expenditure:completedExpenseTotal,maximum_single_completed_case_expenditure:maximumCompletedCaseExpense,expense_coverage:"approved_and_paid_expenses_only"},donations:all.slice(0,30),totals:{gross_amount:totalGross,appeal_amount:totalProject,operating_allocation:totalOperating,legacy_verified_amount:legacyAmount,verified_donations:donations.length,split_donations:splitDonations.length},generated_at:new Date().toISOString()});
    }

    if(action==="list_adoptions") {
      const {data,error}=await db.from("adoption_cases")
        .select("id,case_code,animal_name,animal_type,breed,age_text,gender,animal_location,health_status,vaccination_status,sterilisation_status,adoption_reason,home_requirements,special_requirements,urgent,adoption_fee,description,photo_paths,published_at")
        .eq("publication","published").order("published_at",{ascending:false}).limit(60);
      if(error) throw error;
      const rows=await Promise.all((data||[]).map(async row=>{
        const urls=await Promise.all((row.photo_paths||[]).slice(0,5).map((path:string)=>signed("adoption-case-files",path,3600)));
        return {...row,photos:urls.filter((url):url is string=>!!url),photo_paths:undefined};
      }));
      return reply({ok:true,cases:rows});
    }

    if(action==="submit_adoption") {
      const form=requestForm || await req.formData();
      if(safe(form.get("website"),200)) return reply({ok:true,message:"Submission received."});
      if(form.get("consent")!=="on") return reply({error:"Confirm that you have permission to submit these details and photographs."},400);
      await rateLimit(req,"adoption",5);
      const fields={
        applicant_name:safe(form.get("applicant_name"),120),
        applicant_email:safe(form.get("applicant_email"),180).toLowerCase(),
        applicant_phone:safe(form.get("applicant_phone"),32),
        applicant_relationship:safe(form.get("applicant_relationship"),80),
        applicant_city:safe(form.get("applicant_city"),120),
        animal_name:safe(form.get("animal_name"),100),
        animal_type:safe(form.get("animal_type"),40),
        breed:safe(form.get("breed"),100),
        age_text:safe(form.get("age_text"),80),
        gender:safe(form.get("gender"),40),
        animal_location:safe(form.get("animal_location"),160),
        health_status:safe(form.get("health_status"),1000),
        vaccination_status:safe(form.get("vaccination_status"),100),
        sterilisation_status:safe(form.get("sterilisation_status"),100),
        adoption_reason:safe(form.get("adoption_reason"),3000),
        home_requirements:safe(form.get("home_requirements"),1500),
        special_requirements:safe(form.get("special_requirements"),1500),
        urgent:form.get("urgent")==="true",
        adoption_fee:safe(form.get("adoption_fee"),80),
        description:safe(form.get("description"),3000)
      };
      if(!fields.applicant_name||!fields.applicant_phone||!fields.applicant_relationship||!fields.applicant_city||
         !fields.animal_name||!fields.animal_type||!fields.animal_location||!fields.adoption_reason)
        return reply({error:"Complete all required applicant, animal and adoption details."},400);
      if(!/^[+0-9() .-]{8,32}$/.test(fields.applicant_phone)) return reply({error:"Enter a valid contact number."},400);
      const photos=form.getAll("photos").filter((x):x is File=>x instanceof File && x.size>0);
      const docs=form.getAll("documents").filter((x):x is File=>x instanceof File && x.size>0);
      if(photos.length<1||photos.length>5) return reply({error:"Upload between 1 and 5 animal photographs."},400);
      if(docs.length>5) return reply({error:"Upload no more than 5 supporting documents."},400);
      const id=crypto.randomUUID(); let photoPaths:string[]=[];let docPaths:string[]=[];
      try {
        const [photoResult,docResult]=await Promise.allSettled([
          uploadFiles("adoption-case-files",id,photos,8*1024*1024,["image/jpeg","image/png","image/webp"]),
          uploadFiles("adoption-case-files",id,docs,10*1024*1024,["image/jpeg","image/png","image/webp","application/pdf"])
        ]);
        if(photoResult.status==="fulfilled") photoPaths=photoResult.value;
        if(docResult.status==="fulfilled") docPaths=docResult.value;
        if(photoResult.status==="rejected"||docResult.status==="rejected") {
          await cleanFiles("adoption-case-files",[...photoPaths,...docPaths]);
          const failure=photoResult.status==="rejected"?photoResult.reason:docResult.status==="rejected"?docResult.reason:null;
          throw failure instanceof Error?failure:new Error("One or more adoption files could not be uploaded.");
        }
        const {data,error}=await db.from("adoption_cases").insert({...fields,id,photo_paths:photoPaths,document_paths:docPaths,publication:"pending_review"})
          .select("id,case_code").single();
        if(error||!data) throw new Error("The adoption application could not be saved.");
        return reply({ok:true,case_code:data.case_code,message:"Your adoption case has been sent to VEGANFARM for verification."});
      } catch(error) {
        await cleanFiles("adoption-case-files",[...photoPaths,...docPaths]);
        throw error;
      }
    }

    if(action==="submit_grant") {
      const user=await verifiedUser(req);
      if(!user) return reply({error:"Verify your email with the OTP before submitting a Fund Grant application."},401);
      const form=requestForm || await req.formData();
      if(safe(form.get("website"),200)) return reply({ok:true,message:"Application received."});
      if(form.get("consent")!=="on") return reply({error:"Accept the grant application declaration before submitting."},400);
      await rateLimit(req,"grant",3);
      const fields={
        applicant_name:safe(form.get("applicant_name"),120),
        email:(user.email||"").toLowerCase(),
        phone:safe(form.get("phone"),32),
        city:safe(form.get("city"),120),
        state:safe(form.get("state"),120),
        applicant_type:safe(form.get("applicant_type"),80),
        assistance_type:safe(form.get("assistance_type"),100),
        purpose:safe(form.get("purpose"),5000),
        amount_requested:Number(form.get("amount_requested")),
        amount_arranged:Number(form.get("amount_arranged")||0),
        amount_pending:Number(form.get("amount_pending")),
        urgency:safe(form.get("urgency"),60),
        needed_by:safe(form.get("needed_by"),120),
        beneficiary_details:safe(form.get("beneficiary_details"),3000),
        beneficiary_count:safe(form.get("beneficiary_count"),100),
        other_support:safe(form.get("other_support"),1500)
      };
      if(!fields.applicant_name||!fields.phone||!fields.city||!fields.state||!fields.applicant_type||!fields.assistance_type||
         !fields.purpose||!Number.isFinite(fields.amount_requested)||fields.amount_requested<=0||
         !Number.isFinite(fields.amount_arranged)||fields.amount_arranged<0||!Number.isFinite(fields.amount_pending)||fields.amount_pending<0||
         !fields.urgency||!fields.beneficiary_details)
        return reply({error:"Complete all required grant application fields with valid amounts."},400);
      if(fields.amount_arranged>fields.amount_requested || fields.amount_pending>fields.amount_requested ||
         Math.abs(fields.amount_requested-fields.amount_arranged-fields.amount_pending)>1)
        return reply({error:"Requested amount must equal the amount already arranged plus the remaining amount needed."},400);
      const docs=form.getAll("documents").filter((x):x is File=>x instanceof File && x.size>0);
      if(docs.length>8) return reply({error:"Upload a maximum of 8 supporting documents."},400);
      const id=crypto.randomUUID();let paths:string[]=[];let createdApplicationId:string|null=null;
      try {
        paths=await uploadFiles("fund-grant-files",id,docs,10*1024*1024,["image/jpeg","image/png","image/webp","application/pdf"]);
        const {data,error}=await db.from("fund_grant_applications").insert({...fields,user_id:user.id})
          .select("id,reference_code").single();
        if(error||!data) throw new Error("Your grant application could not be saved.");
        createdApplicationId=data.id;
        if(paths.length) {
          const documentRows=paths.map((path,i)=>({application_id:data.id,file_path:path,document_type:safe(form.getAll("document_types")[i],100)||"supporting_document",original_name:docs[i]?.name||null,mime_type:docs[i]?.type||"application/octet-stream",size_bytes:docs[i]?.size||0}));
          const {error:docError}=await db.from("fund_grant_documents").insert(documentRows);
          if(docError) throw new Error("Application saved, but document records could not be saved.");
        }
        return reply({ok:true,reference_code:data.reference_code,status:"pending_review",message:"Your application has been received."});
      } catch(error) {
        await cleanFiles("fund-grant-files",paths);
        if(createdApplicationId) await db.from("fund_grant_applications").delete().eq("id",createdApplicationId);
        throw error;
      }
    }

    if(action==="track_grant") {
      const user=await verifiedUser(req);
      if(!user) return reply({error:"Verify your email before tracking your application."},401);
      const reference=safe(body.reference_code,40).toUpperCase();
      if(!/^VF-FG-[A-F0-9]{8}$/.test(reference)) return reply({error:"Enter a valid application reference number."},400);
      const {data,error}=await db.from("fund_grant_applications")
        .select("reference_code,status,applicant_message,created_at,updated_at")
        .eq("reference_code",reference).eq("user_id",user.id).maybeSingle();
      if(error) throw error;
      if(!data) return reply({error:"No application was found for this verified email and reference number."},404);
      return reply({ok:true,application:data});
    }

    if(action==="admin_load") {
      if(!await founderValid(safe(body.token,200))) return reply({error:"Founder session expired. Sign in again."},401);
      const [adoptions,grants,docs]=await Promise.all([
        db.from("adoption_cases").select("*").order("created_at",{ascending:false}).limit(250),
        db.from("fund_grant_applications").select("*").order("created_at",{ascending:false}).limit(250),
        db.from("fund_grant_documents").select("*").order("created_at",{ascending:false}).limit(1000)
      ]);
      if(adoptions.error||grants.error||docs.error) throw new Error("Could not load Adoption and Fund Grant applications.");
      const adoptionRows=await mapLimit(adoptions.data||[],8,async row=>{
        const [photos,documents]=await Promise.all([
          Promise.all((row.photo_paths||[]).slice(0,5).map((path:string)=>signed("adoption-case-files",path,900))),
          Promise.all((row.document_paths||[]).slice(0,5).map((path:string)=>signed("adoption-case-files",path,900)))
        ]);
        return {...row,photo_urls:photos.filter((url):url is string=>!!url),document_urls:documents.filter((url):url is string=>!!url),photo_paths:undefined,document_paths:undefined};
      });
      const docsByApplication=new Map<string,Record<string,unknown>[]>();
      for(const document of docs.data||[]) {
        const key=String(document.application_id||"");
        if(!key) continue;
        const group=docsByApplication.get(key)||[];
        group.push(document);
        docsByApplication.set(key,group);
      }
      const grantRows=await mapLimit(grants.data||[],8,async row=>{
        const rowDocs=docsByApplication.get(String(row.id))||[];
        const documents=await mapLimit(rowDocs,8,async d=>{
          const url=await signed("fund-grant-files",String(d.file_path||""),900);
          return {...d,signed_url:url,file_path:undefined};
        });
        return {...row,documents};
      });
      return reply({ok:true,adoptions:adoptionRows,grants:grantRows});
    }

    if(action==="adoption_review"||action==="grant_review") {
      if(!await founderValid(safe(body.token,200))) return reply({error:"Founder session expired. Sign in again."},401);
      if(action==="adoption_review") {
        const id=safe(body.id,80),publication=safe(body.publication,30);
        if(!/^[0-9a-f-]{36}$/i.test(id)||!["under_verification","published","rejected","unpublished","adopted","closed"].includes(publication))
          return reply({error:"Invalid adoption review request."},400);
        const patch:Record<string,unknown>={publication,admin_note:safe(body.admin_note,3000),applicant_message:safe(body.applicant_message,1000),updated_at:new Date().toISOString()};
        patch.published_at=publication==="published"?new Date().toISOString():null;
        const {error}=await db.from("adoption_cases").update(patch).eq("id",id);
        if(error) throw new Error("Could not update the adoption case.");
        await db.from("audit_log").insert({actor:null,actor_role:"founder",module:"adoption",action:publication,record_id:id,record_ref:id,detail:"Adoption case review updated."});
        return reply({ok:true});
      }
      const id=safe(body.id,80),status=safe(body.status,40);
      if(!/^[0-9a-f-]{36}$/i.test(id)||!["under_review","more_info_required","approved","rejected","assistance_provided","closed"].includes(status))
        return reply({error:"Invalid grant review request."},400);
      const patch={status,admin_note:safe(body.admin_note,3000),applicant_message:safe(body.applicant_message,1000),updated_at:new Date().toISOString()};
      const {error}=await db.from("fund_grant_applications").update(patch).eq("id",id);
      if(error) throw new Error("Could not update the Fund Grant application.");
      await db.from("audit_log").insert({actor:null,actor_role:"founder",module:"fund_grant",action:status,record_id:id,record_ref:id,detail:"Fund Grant review updated."});
      return reply({ok:true});
    }
    return reply({error:"Unknown application action."},400);
  } catch(error) {
    console.error("VEGANFARM application service error:",error);
    return reply({error:error instanceof Error?error.message:"The request could not be completed."},500);
  }
}
Deno.serve(handle);
