import fs from 'node:fs';
import assert from 'node:assert/strict';

const admin=fs.readFileSync(new URL('../assets/veganfarm-founder-admin.js',import.meta.url),'utf8');
const adminCss=fs.readFileSync(new URL('../assets/veganfarm-founder-admin.css',import.meta.url),'utf8');
const founderEdge=fs.readFileSync(new URL('../supabase/functions/veganfarm-founder-admin/index.ts',import.meta.url),'utf8');
const applicationsEdge=fs.readFileSync(new URL('../supabase/functions/veganfarm-public-applications/index.ts',import.meta.url),'utf8');
const frontend=fs.readFileSync(new URL('../assets/veganfarm-frontend-v2.js',import.meta.url),'utf8');
const luxury=fs.readFileSync(new URL('../assets/veganfarm-luxury-cinematic.js',import.meta.url),'utf8');

const renderedActions=[...admin.matchAll(/data-vf-action="([^"]+)"/g)].map(match=>match[1]);
assert.ok(renderedActions.length>=20,'Expected the full Founder action set to be present.');
for(const action of new Set(renderedActions)){
  assert.ok(admin.includes("action==='"+action+"'")||admin.includes('action===" '+action+'"')||admin.includes('action==="'+action+'"')||(
    action.startsWith('case-')&&admin.includes("action.startsWith('case-')")||
    action.startsWith('adoption-')&&admin.includes("action.startsWith('adoption-')")||
    action.startsWith('donation-')&&admin.includes("action.startsWith('donation-')")||
    action.startsWith('expense-')&&admin.includes("action.startsWith('expense-')")
  ),'Rendered action has no handler branch: '+action);
}
for(const route of ['case_review','donation_review','expense_review','volunteer_review','message_handled','story_update','profile_update','setting_update','change_founder_code']){
  assert.ok(founderEdge.includes('action==="'+route+'"'),'Missing secure Founder API route: '+route);
}
for(const route of ['admin_load','adoption_review','grant_review']){
  assert.ok(applicationsEdge.includes('action==="'+route+'"'),'Missing secure application API route: '+route);
}
assert.ok(admin.includes('data-vf-action="case-complete"')&&admin.includes("action==='case-complete'?'archived'"),'Founder must have a direct action to complete and archive a rescue into Impact.');
assert.ok(admin.includes('finally{')&&admin.includes('if(b.isConnected){b.disabled=false;b.removeAttribute(\'aria-busy\');}'),'Action buttons must recover after cancellation or request failure.');
assert.ok(adminCss.includes('min-height:48px')&&adminCss.includes('touch-action:manipulation'),'Mobile Founder controls need reliable touch targets.');
assert.ok(admin.includes('function withPayload(row)')&&admin.includes("'Areas'")&&admin.includes("'Availability'")&&admin.includes("'Message'"),'Founder Admin must display the full volunteer and contact form details, not only names and email addresses.');
assert.ok(admin.includes('vf-admin-message-cell')&&admin.includes("k==='Message'"),'Founder Admin must wrap full message text so it remains readable on mobile.');
assert.ok(founderEdge.includes('db.rpc("vf_founder_case_review"')&&founderEdge.includes('p_token_hash:await sha(session)'),'Case review must use the database RPC bound to a valid Founder gate session.');
assert.ok(founderEdge.includes('extra.completed=true'),'Completed rescue cases must be tagged for the Impact feed.');
assert.ok(founderEdge.includes('hasCompletedAmount')&&founderEdge.includes('delete extra.completed_amount'),'Completed cases must be allowed without inventing an expenditure amount.');
assert.ok(!admin.includes('Enter the completed support amount before marking this case complete.'),'Founder UI must not block completion when expenditure is unknown.');
assert.ok(applicationsEdge.includes('hospital:completed?row.hospital||"": ""')&&applicationsEdge.includes('condition:completed?row.medical_condition||row.condition||"": ""'),'Impact API must include verified hospital and condition details.');
assert.ok(frontend.includes('One-time veterinary support')&&frontend.includes('VERIFIED CASE SUPPORT'),'Impact cards must identify one-time support and label verified case amounts accurately.');
assert.ok(frontend.includes('Completed work across our projects.')&&frontend.includes('Each record shows its project category and verified outcome.'),'Impact page must use concise, transparent wording and identify each case separately.');
assert.ok(applicationsEdge.includes('completed_amount:recordedRaised>0?recordedRaised:Number(row.extra&&row.extra.completed_amount)||0')&&applicationsEdge.includes('completed_amount_source:recordedRaised>0?"verified_donations":(Number(row.extra&&row.extra.completed_amount)>0?"founder_recorded":"unavailable")'),'Verified case donations must take priority over a manually recorded support amount.');
assert.ok(applicationsEdge.includes('completed_gross_amount:row.extra&&row.extra.completed===true?gross:0')&&applicationsEdge.includes('completed_operating_allocation:row.extra&&row.extra.completed===true?operating:0'),'Impact finance summary must separate gross verified contributions from the amount allocated to the case and operating costs.');
assert.ok(founderEdge.includes('extra.public_description=safe(body.public_description,1500)')&&founderEdge.includes('extra.public_outcome=safe(body.public_outcome,1000)'),'Founder review must store separately approved public case descriptions and outcomes.');
assert.ok(applicationsEdge.includes('const allowedProjects=["Animal Welfare","English Speaking Classes","Social Welfare"]')&&applicationsEdge.includes('description:completed?safe(row.extra&&row.extra.public_description,1500):""')&&applicationsEdge.includes('const verifiedOutcome=markedCompleted?safe(row.extra&&row.extra.public_outcome,1000):""')&&applicationsEdge.includes('outcome:completed?verifiedOutcome:""'),'Public case details must be restricted to completed, Founder-reviewed cases and their approved project category.');
assert.ok(frontend.includes("['Animal Welfare','English Speaking Classes','Social Welfare'].includes(String(x.project||x.support_category||''))")&&frontend.includes('Completed cases and activities from all three projects will appear here after Founder review.'),'Impact must include completed cases from all three approved projects only.');
const teamGate=fs.readFileSync(new URL('../supabase/functions/veganfarm-team-gate/index.ts',import.meta.url),'utf8');
const indexHtml=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
assert.ok(teamGate.includes('const allowedProjects = ["Animal Welfare", "English Speaking Classes", "Social Welfare"]')&&teamGate.includes('project_label: project')&&teamGate.includes('publication: "pending_review"'),'Team submissions must be categorised and remain private pending Founder review.');
assert.ok(indexHtml.includes('function projectActivityForm(project)')&&indexHtml.includes('name="project" required')&&indexHtml.includes("tNew(event,\\'Project\\')"),'Team portal must offer a project selector and a separate education/social welfare case form.');
assert.ok(indexHtml.includes("showTeamCaseForm(\\'Project\\')")&&indexHtml.includes('Project Activity to begin.'),'The active secure Team portal must expose the Education / Social Welfare case form.');
assert.ok(luxury.includes("projectAppealList('Animal Welfare'")&&luxury.includes("projectAppealList('English Speaking Classes'")&&luxury.includes("projectAppealList('Social Welfare'")&&luxury.includes('x.support_completed!==true&&x.completed!==true'),'Approved active cases must appear only in the matching project appeal section.');
assert.ok(teamGate.includes('document_type: "other"')&&!teamGate.includes('document_type: "supporting_attachment"'),'Supporting uploads must use a document type allowed by the existing production schema.');

console.log('Founder Admin action coverage checks passed ('+new Set(renderedActions).size+' unique UI actions).');

assert.ok(applicationsEdge.includes('treatment_completed:project==="Animal Welfare"&&(row.extra&&row.extra.treatment_completed===true||/^(completed|recovered)$/i.test(String(row.treatment_status||"")))'),'Impact must not label a closed fundraiser as completed veterinary treatment.');
assert.ok(applicationsEdge.includes('photo_is_illustrative:row.extra&&row.extra.image_is_illustrative===true'),'Impact API must identify illustrative photos so they are not presented as real case photographs.');
assert.ok(applicationsEdge.includes('completed_amount:recordedRaised>0?recordedRaised:Number(row.extra&&row.extra.completed_amount)||0'),'Verified case donations must take priority over manually recorded support amounts.');
assert.ok(frontend.includes('Funding closed · treatment outcome not confirmed')&&frontend.includes('!!x.outcome&&!!x.photo_url')&&!frontend.includes('vf-impact-media-illustrative'),'Impact cards must distinguish funding closure from treatment completion and label illustrative images.');
assert.ok(founderEdge.includes('else if(p) c.photo_url=await signed("case-photos",p)||await signed("rescue-case-photos",p)'),"Founder Admin must resolve legacy unprefixed photo paths from the original private case-photos bucket first.");
assert.ok(applicationsEdge.includes('let photo="";')&&applicationsEdge.includes("if(row.photo_path)"),"Public Impact must prefer a stored private case photo over a legacy URL.");
assert.ok(frontend.includes('vf-impact-grid')&&frontend.includes('vf-impact-code'),'Impact cards must use the new responsive layout and show distinct case references.');
