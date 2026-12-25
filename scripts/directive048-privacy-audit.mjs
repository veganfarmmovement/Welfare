import fs from 'node:fs';
import path from 'node:path';

const root=process.cwd();
const excluded=new Set(['.git','node_modules','artifacts']);
const extensions=new Set(['.html','.htm','.css','.js','.mjs','.cjs','.json','.svg','.xml','.txt','.md','.yml','.yaml','.ts','.tsx','.jsx','.webmanifest','.map']);
const bannedPersonalEmailFingerprint=1625950591;
const bannedFounderFingerprints=new Set([2409608062,136198444,725284387]);
const formerPortrait=['veganfarm','founder','portrait.webp'].join('-');
function fingerprint(input){
 let h=2166136261>>>0;
 for(const char of String(input).toLowerCase())h=Math.imul(h^char.charCodeAt(0),16777619)>>>0;
 return h>>>0;
}
const findings=[],visited=[];
function walk(p){
 if(!fs.existsSync(p))return;
 const stat=fs.statSync(p);
 if(stat.isDirectory()){
  for(const name of fs.readdirSync(p)){
   if(!excluded.has(name))walk(path.join(p,name));
  }
  return;
 }
 if(stat.size>1000000)return;
 if(!extensions.has(path.extname(p))&&path.basename(p)!=='Index')return;
 const source=fs.readFileSync(p,'utf8'),file=path.relative(root,p).split(path.sep).join('/');
 visited.push(file);
 const words=source.match(/[A-Za-z]+/g)||[];
 if(words.some(word=>bannedFounderFingerprints.has(fingerprint(word)))||
    words.some((word,i)=>i+1<words.length&&bannedFounderFingerprints.has(fingerprint(word+' '+words[i+1])))){
  findings.push({file,category:'former-founder-identity'});
 }
 const emails=source.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi)||[];
 if(emails.some(email=>fingerprint(email)===bannedPersonalEmailFingerprint))
  findings.push({file,category:'personal-founder-email-in-source'});
 if(source.toLowerCase().includes(formerPortrait))
  findings.push({file,category:'former-founder-portrait-reference'});
 if(/isFounderEmail\s*=\s*[^;\n]*@/.test(source)||
    /if\s*\(\s*email\s*===\s*['"][^'"]+@/.test(source))
  findings.push({file,category:'hardcoded-founder-account-check'});
}
walk(root);
function expect(value,category,file='index.html'){if(!value)findings.push({file,category});}
const page=fs.readFileSync('index.html','utf8');
expect(page.includes('Veganfarm Anonymous Founder'),'required-founder-attribution-missing');
expect(page.includes('A mission beyond identity. A movement driven by compassion.'),'approved-founder-statement-missing');
expect(page.includes('Let the work speak, not the name.'),'approved-founder-closing-missing');
expect(page.includes('assets/anonymous-founder.png'),'approved-illustration-reference-missing');
const homeDecorator=fs.readFileSync('assets/directive041-handover.js','utf8');
expect(homeDecorator.includes('assets/directive041/photos/dog-care.jpg'),'original-dog-photo-reference-missing','assets/directive041-handover.js');
expect(/<meta\s+name="author"\s+content="VEGANFARM Movement"/i.test(page),'organization-author-meta-missing');
expect(/<meta\s+property="og:image"[^>]*anonymous-founder\.png/i.test(page),'anonymous-social-image-missing');
const embeddedPhotos=page.match(/data:image\/jpeg;base64,[^"']{1000,}/gi)||[];
expect(embeddedPhotos.length===0,'embedded-founder-jpeg-photo-present-main-html');
expect(page.includes('alt="VEGANFARM logo"'),'existing-organization-logo-missing');
for(const file of ['assets/anonymous-founder.png','assets/directive041/photos/dog-care.jpg']){
 expect(fs.existsSync(file)&&fs.statSync(file).size>1000,'approved-image-missing-or-empty',file);
}
expect(!fs.existsSync('assets/'+formerPortrait),'former-portrait-still-in-deployment-tree','assets/'+formerPortrait);
const report={filesInspected:visited.length,findings,scope:'Current branch text source and static assets. Does not certify historic Git revisions, caches, or server-side authorization.'};
fs.mkdirSync('artifacts/directive048',{recursive:true});
fs.writeFileSync('artifacts/directive048/privacy-audit.json',JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
if(findings.length)process.exitCode=1;
