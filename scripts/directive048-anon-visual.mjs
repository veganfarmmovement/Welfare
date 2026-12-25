import { chromium, webkit } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
const name=process.env.VF_BROWSER==='webkit'?'webkit':'chromium';
const engine=name==='webkit'?webkit:chromium;
const base=process.env.VF_BASE_URL||'http://127.0.0.1:4173/';
const widths=[320,360,375,390,414,430,768,1024,1440,1920];
const out=path.resolve('artifacts/directive048-'+name);
fs.mkdirSync(out,{recursive:true});
const report={browser:name,base,checks:[],failures:[]};
const browser=await engine.launch({headless:true});
try{
 for(const width of widths){
  const page=await browser.newPage({viewport:{width,height:width<=430?900:1000},isMobile:width<=430,hasTouch:width<=430,deviceScaleFactor:1});
  try{
   const url=base+(base.includes('?')?'&':'?')+'privacy048='+width+'#about';
   await page.goto(url,{waitUntil:'domcontentloaded',timeout:45000});
   // Dynamic route decorators can replace the image node during scroll, especially in WebKit.
   // Re-query the current DOM and request eager loading rather than retaining a stale locator.
   await page.waitForFunction(()=>{
    const i=document.querySelector('#app img[src="assets/anonymous-founder.png"]');
    if(!i)return false;
    i.loading='eager';
    return i.complete&&i.naturalWidth>0&&i.naturalHeight>0;
   },null,{timeout:30000});
   await page.evaluate(()=>{
    const i=document.querySelector('#app img[src="assets/anonymous-founder.png"]');
    if(i){const r=i.getBoundingClientRect();window.scrollTo(0,Math.max(0,scrollY+r.top-150));}
   });
   await page.waitForFunction(()=>{
    const i=document.querySelector('#app img[src="assets/anonymous-founder.png"]');
    return !!i&&i.complete&&i.naturalWidth>0&&getComputedStyle(i).objectFit==='contain';
   },null,{timeout:14000});
   await page.waitForTimeout(700); // Allow the final route decorator and responsive CSS to settle.
   await page.waitForFunction(()=>{
    const launch=document.querySelector('#vf-help-launch');
    const top=document.querySelector('#vf-back-top');return !!launch&&getComputedStyle(launch).visibility==='hidden'&&getComputedStyle(launch).pointerEvents==='none'&&(!top||(getComputedStyle(top).visibility==='hidden'&&getComputedStyle(top).pointerEvents==='none'));
   },null,{timeout:10000});
   await page.waitForFunction(()=>{const i=document.querySelector('#app img[src="assets/anonymous-founder.png"]');return !!i&&i.complete&&i.naturalWidth>0&&getComputedStyle(i).objectFit==='contain';},null,{timeout:15000});
   const details=await page.evaluate(()=>{
    const i=document.querySelector('#app img[src="assets/anonymous-founder.png"]');
    const r=i?.getBoundingClientRect();
    const text=document.querySelector('#app')?.innerText||'';
    const author=document.querySelector('meta[name="author"]')?.content;
    const og=document.querySelector('meta[property="og:image"]')?.content||'';
    const tw=document.querySelector('meta[name="twitter:image"]')?.content||'';
    return {imageFit:i?getComputedStyle(i).objectFit:null,naturalWidth:i?.naturalWidth||0,naturalHeight:i?.naturalHeight||0,width:r?.width||0,height:r?.height||0,containsAnonymousFounder:text.includes('Anonymous Founder'),alt:i?.alt||'',author,og,tw,horizontalOverflow:document.documentElement.scrollWidth-innerWidth};
   });
   const failures=[];
   if(!details.containsAnonymousFounder)failures.push('missing-anonymous-founder-about-attribution');
   if(details.naturalWidth<1||details.naturalHeight<1||details.width<80||details.height<80)failures.push('approved-illustration-not-visible');
   if(!details.alt.includes('SAVE ANIMALS'))failures.push('approved-founder-illustration-alt-mismatch');
   if(details.author!=='VEGANFARM Movement')failures.push('author-metadata-not-anonymous');
   if(!details.og.includes('/assets/anonymous-founder.png')||!details.tw.includes('/assets/anonymous-founder.png'))failures.push('social-preview-image-mismatch');
   if(details.horizontalOverflow>2)failures.push('horizontal-overflow');
   if(details.imageFit!=='contain')failures.push('illustration-not-rendered-with-contain');
   const naturalRatio=details.naturalWidth/details.naturalHeight;
   const frameRatio=details.width/details.height;
   if(!(naturalRatio>0&&frameRatio>0))failures.push('illustration-frame-invalid');
   await page.screenshot({path:path.join(out,'about-founder-illustration-'+width+'.png'),animations:'disabled'});
   await page.screenshot({path:path.join(out,'about-viewport-'+width+'.png'),animations:'disabled'});
   await page.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));
   await page.waitForFunction(()=>{
    const launch=document.querySelector('#vf-help-launch');
    const top=document.querySelector('#vf-back-top');return !!launch&&getComputedStyle(launch).visibility!=='hidden'&&(!top||getComputedStyle(top).visibility!=='hidden');
   },null,{timeout:10000});
   report.checks.push({width,...details,failures});
   if(failures.length)report.failures.push({width,failures});
   console.log((failures.length?'FAIL':'PASS')+' anonymous illustration '+name+' '+width+'px',failures);
  }catch(error){report.failures.push({width,error:String(error?.message||error).slice(0,600)});}
  finally{await page.close();}
 }
}finally{
 await browser.close();
 fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));
 console.log(JSON.stringify({browser:name,checks:report.checks.length,failures:report.failures},null,2));
 if(report.failures.length)process.exitCode=1;
}
