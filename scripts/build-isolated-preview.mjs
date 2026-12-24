/* Reproducible, network-isolated copy of the development website. */
import fs from 'node:fs';
import path from 'node:path';
const out='preview-build';
fs.rmSync(out,{recursive:true,force:true});fs.mkdirSync(out);
fs.cpSync('assets',path.join(out,'assets'),{recursive:true});
fs.copyFileSync('impact-enhancements.js',out+'/impact-enhancements.js');
for(const name of ['preview-shim.js','preview-demo.js','preview-demo.css']){
  fs.copyFileSync('scripts/'+name,out+'/'+name);
}
let html=fs.readFileSync('index.html','utf8');
html=html.replace(/<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@2"><\/script>/,'<script src="preview-shim.js"></script>');
html=html.replace(/https:\/\/isijlklxfdqhrlpjxadj\.supabase\.co/g,'http://127.0.0.1:4173/disabled-backend').replace(/sb_publishable_[A-Za-z0-9_-]+/g,'preview-only');
html=html.replace(/<link[^>]+(?:fonts\.googleapis\.com|fonts\.gstatic\.com|preconnect)[^>]*>/g,'');
html=html.replace(/const QR='[^']*';/g,"const QR='';");
html=html.replace(/const QR_ROWS=\[[^\n]*\];/g,'const QR_ROWS=[];');
html=html.replace(/const APP_QR_ROWS=\[[^\n]*\];/g,'const APP_QR_ROWS=[];');
html=html.replace(/const APPQR=qrData\(APP_QR_ROWS\);/g,"const APPQR='';");
html=html.replace(/\b[a-zA-Z0-9_.-]{1,60}@[a-zA-Z0-9.-]{2,60}\b/g,'REDACTED-IN-PREVIEW');
html=html.replace(/(?:upi|phonepe|paytm|tez):\/\/[^\s"'<>]*/gi,'#donate');
html=html.replace(/<head>/i,'<head><meta http-equiv="Content-Security-Policy" content="default-src \u0027self\u0027 data: blob:; script-src \u0027self\u0027 \u0027unsafe-inline\u0027; style-src \u0027self\u0027 \u0027unsafe-inline\u0027; connect-src \u0027none\u0027; img-src \u0027self\u0027 data: blob:; form-action \u0027none\u0027; object-src \u0027none\u0027; base-uri \u0027none\u0027"><link rel="stylesheet" href="preview-demo.css">');
html=html.replace(/<body([^>]*)>/i,'<body$1><div id="preview-banner">VEGANFARM · PREVIEW / DEMONSTRATION ONLY · No payments or submissions</div>');
html=html.replace(/<\/body>/i,'<script src="preview-demo.js" defer></script></body>');
fs.writeFileSync(out+'/index.html',html);
for(const file of fs.readdirSync(out+'/assets')){
  if(/qr|payment|phonepe|upi/i.test(file)&&/\.(png|jpe?g|webp|svg)$/i.test(file))fs.rmSync(out+'/assets/'+file);
}
const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 460"><rect width="720" height="460" fill="#153D30"/><rect x="18" y="18" width="684" height="424" rx="3" fill="none" stroke="#C5A66A" stroke-width="2"/><circle cx="360" cy="164" r="33" fill="none" stroke="#C5A66A" stroke-width="2"/><path d="M230 310l85-78 58 54 62-70 65 94" fill="none" stroke="#C5A66A" stroke-width="3"/><text x="360" y="370" text-anchor="middle" font-size="22" font-family="Arial" fill="#F8F4E8">Photo unavailable in offline demonstration</text></svg>';
fs.writeFileSync(out+'/preview-image-unavailable.svg',svg);
fs.writeFileSync(out+'/README.txt','VEGANFARM MOVEMENT · ISOLATED WEBSITE PREVIEW\n\n1. Extract the entire artifact ZIP to a folder.\n2. Open a terminal inside the extracted folder.\n3. Run: python3 -m http.server 4173 --bind 127.0.0.1\n4. Open http://127.0.0.1:4173/ in your browser.\n\nThis is a development-branch demonstration, not the live website. It uses the original public route structure and styling. Founder, Team and donation screens are isolated preview-only replacements. Founder demo controls operate on in-memory synthetic donations, expenses, payout attempts and audit events only; Team demo appeal submissions and Founder publication update local synthetic project fixtures only. The financial simulation is not a real payment, evidence upload, database write, or authenticated Founder action. Real records, authenticated sessions, real payments, and application submissions are unavailable. The Content Security Policy blocks external backend connections; external editorial photos are represented by a labeled offline placeholder. Do not type secrets or personal information in this preview. The browser checks use the same folder.\n');
if(html.includes('sb_publishable_')||html.includes('isijlklxfdqhrlpjxadj.supabase.co'))throw new Error('Preview retained production connection identifiers');
console.log('Preview assembled with offline demo and no production service identifiers.');
