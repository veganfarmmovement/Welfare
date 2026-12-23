import fs from 'node:fs';
import assert from 'node:assert/strict';

const publicApi=fs.readFileSync('supabase/functions/veganfarm-public-applications/index.ts','utf8');
const teamGate=fs.readFileSync('supabase/functions/veganfarm-team-gate/index.ts','utf8');
const founderAdmin=fs.readFileSync('supabase/functions/veganfarm-founder-admin/index.ts','utf8');
const appealUi=fs.readFileSync('assets/veganfarm-luxury-cinematic.js','utf8');
const start=publicApi.indexOf('if(action==="list_funding_dashboard")');
const end=publicApi.indexOf('if(action==="list_adoptions")',start);
assert.ok(start>=0&&end>start,'Public dashboard action must be identifiable');
const publicBlock=publicApi.slice(start,end);
assert.match(publicBlock,/\.in\("publication",\["published","archived"\]\)/,'Public case query must exclude pending and rejected publication states');
assert.doesNotMatch(publicBlock,/case_private|case_documents|finder_phone|file_path|review_note|internal_note/i,'Public case projection must not query contact, document or internal-note data');
assert.match(publicBlock,/description:completed\?safe\(row\.extra&&row\.extra\.public_description/,'Public description must be gated on completion');
assert.match(publicBlock,/outcome:completed\?safe\(row\.extra&&row\.extra\.public_outcome/,'Verified outcome must be gated on completion');
assert.match(publicBlock,/publication:row\.publication/,'Public projection must expose only the publication state needed for defensive rendering');
assert.match(publicBlock,/if\(row\.publication==="archived" && !\(row\.extra && row\.extra\.completed===true\)\) continue/,'Archived non-completed cases must be excluded');
assert.match(publicBlock,/createSignedUrl|signed\("case-photos"/,'Public photos must be served through approved case-photo handling');
assert.doesNotMatch(publicBlock,/signed\("case-documents"|case-documents/,'Private supporting-document URLs must never enter the public projection');
assert.match(teamGate,/vf_team_gate_session_valid/,'Team submission must require a server-validated session');
assert.doesNotMatch(teamGate,/case_review|case_complete|approve_case|reject_case/i,'Team gate must not expose review, approval, rejection or completion actions');
assert.match(founderAdmin,/if\(!await valid\(session\)\)/,'Founder admin actions must require a valid Founder session');
assert.match(founderAdmin,/vf_founder_case_review/,'Case review must pass through the Founder-authorised database RPC');
assert.match(appealUi,/publication==='published'/,'Project appeal feeds must render only published cases');
assert.match(appealUi,/setInterval\(function\(\).*refreshProjectAppealFeed/s,'Project appeal feeds must poll as a no-Realtime fallback');
assert.match(appealUi,/document\.addEventListener\('visibilitychange'/,'Project appeal feeds must refresh when the tab becomes visible');

console.log('Case public API / permission / fallback source checks passed.');
