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
   const img=page.locator('#app img[src="assets/anonymous-founder.png"]').first();
   await img.waitFor({state:'visible',timeout:22000});
   // The approved illustration is intentionally lazy-loaded below the fold.
   // Move it into the viewport before asserting naturalWidth and taking a screenshot.
   await img.scrollIntoViewIfNeeded({timeout:22000});
   await page.waitForFunction(()=>{
     const x=document.querySelector('#app img[src="assets/anonymous-founder.png"]');
     return x&&x.complete&&x.naturalWidth>0&&x.naturalHeight>0;
   },null,{timeout:20000});
   await img.evaluate(async x=>{if(x.decode)await x.decode()});
   const details=await page.evaluate(()=>{
    const i=document.querySelector('#app img[src="assets/anonymous-founder.png"]');
    const r=i?.getBoundingClientRect();
    const text=document.querySelector('#app')?.innerText||'';
    const author=document.querySelector('meta[name="author"]')?.content;
    const og=document.querySelector('meta[property="og:image"]')?.content||'';
    const tw=document.querySelector('meta[name="twitter:image"]')?.content||'';
    return {naturalWidth:i?.naturalWidth||0,naturalHeight:i?.naturalHeight||0,width:r?.width||0,height:r?.height||0,containsAnonymousFounder:text.includes('Anonymous Founder'),alt:i?.alt||'',author,og,tw,horizontalOverflow:document.documentElement.scrollWidth-innerWidth};
   });
   const failures=[];
   if(!details.containsAnonymousFounder)failures.push('missing-anonymous-founder-about-attribution');
   if(details.naturalWidth<1||details.naturalHeight<1||details.width<80||details.height<80)failures.push('approved-illustration-not-visible');
   if(!details.alt.includes('SAVE ANIMALS'))failures.push('approved-founder-illustration-alt-mismatch');
   if(details.author!=='Anonymous Founder')failures.push('author-metadata-not-anonymous');
   if(!details.og.includes('/assets/directive041/photos/dog-care.jpg')||!details.tw.includes('/assets/directive041/photos/dog-care.jpg'))failures.push('social-preview-image-mismatch');
   if(details.horizontalOverflow>2)failures.push('horizontal-overflow');
   const naturalRatio=details.naturalWidth/details.naturalHeight;
   const renderedRatio=details.width/details.height;
   if(Math.abs(renderedRatio-naturalRatio)>0.02)failures.push('illustration-cropped-or-distorted');
   await img.screenshot({path:path.join(out,'about-founder-illustration-'+width+'.png'),animations:'disabled'});
   await page.screenshot({path:path.join(out,'about-viewport-'+width+'.png'),animations:'disabled'});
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
