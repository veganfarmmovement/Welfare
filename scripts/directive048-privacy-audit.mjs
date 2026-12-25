import fs from 'node:fs';
import path from 'node:path';

const root=process.cwd();
const publicRoots=['index.html','Index','VEGANFARM_index_fixed.html','appeals','assets','happiness-jar','happiness-jar-sneha','impact-enhancements.js'];
const extensions=new Set(['.html','.css','.js','.json','.svg','.xml','.txt']);
// One-way comparison fingerprints keep sensitive names and personal emails out of public repository source.
function fingerprint(input){let h=2166136261>>>0;for(const char of String(input).toLowerCase())h=Math.imul(h^char.charCodeAt(0),16777619)>>>0;return h>>>0;}
const founderNameFingerprint=3262073885;
const privateEmailFingerprints=new Set([1625950591,2352677730]);
const oldPortrait='veganfarm-founder-portrait.webp';
const findings=[];
const visited=[];
function walk(p){
 if(!fs.existsSync(p)) return;
 const stat=fs.statSync(p);
 if(stat.isDirectory()){for(const name of fs.readdirSync(p))walk(path.join(p,name));return;}
 if(!extensions.has(path.extname(p)) && path.basename(p)!=='Index')return;
 const text=fs.readFileSync(p,'utf8'), name=path.relative(root,p).replaceAll(path.sep,'/');
 visited.push(name);
 const emails=text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}/gi)||[];
 if(emails.some(email=>privateEmailFingerprints.has(fingerprint(email))))findings.push({path:name,category:'private-email-in-public-source'});
 const words=text.match(/[A-Za-z]+/g)||[];
 for(let i=0;i<words.length-1;i++){
  if(fingerprint(words[i]+' '+words[i+1])===founderNameFingerprint){findings.push({path:name,category:'former-public-founder-name'});break;}
 }
 if(text.toLowerCase().includes(oldPortrait.toLowerCase()))findings.push({path:name,category:'former-founder-portrait-reference'});
 // Never publish address-based Founder account checks in a client-side bundle.
 if(/isFounderEmail\\s*=\\s*[^;\\n]*@/.test(text)||/if\\s*\\(\\s*email\\s*===\\s*['\"][^'\"]+@/.test(text))findings.push({path:name,category:'hardcoded-founder-account-check'});
}
for(const p of publicRoots)walk(path.join(root,p));
const page=fs.readFileSync('index.html','utf8');
function requireValue(ok,reason){if(!ok)findings.push({path:'index.html',category:reason});}
requireValue(page.includes('Anonymous Founder'),'anonymous-attribution-missing');
requireValue(page.includes('assets/anonymous-founder.png'),'approved-founder-illustration-reference-missing');
requireValue(page.includes('assets/directive041/photos/dog-care.jpg'),'original-dog-social-photo-missing');
requireValue(/<meta\s+name="author"\s+content="Anonymous Founder"/i.test(page),'anonymous-author-meta-missing');
requireValue(!/og:image[^>]*founder-portrait/i.test(page),'old-portrait-in-social-preview');
for(const photo of ['assets/anonymous-founder.png','assets/directive041/photos/dog-care.jpg']){
 if(!fs.existsSync(photo)||fs.statSync(photo).size<1000)findings.push({path:photo,category:'approved-image-missing-or-empty'});
}
if(fs.existsSync('assets/veganfarm-founder-portrait.webp'))findings.push({path:'assets/veganfarm-founder-portrait.webp',category:'former-portrait-still-publicly-served'});
const report={filesInspected:visited.length,findings,scope:'Current publicly served source files; excludes private Supabase records and historical git commits'};
fs.mkdirSync('artifacts/directive048',{recursive:true});
fs.writeFileSync('artifacts/directive048/privacy-audit.json',JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
if(findings.length)process.exitCode=1;
