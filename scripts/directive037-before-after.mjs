import {chromium} from 'playwright';
import fs from 'node:fs';
fs.mkdirSync('preview-evidence',{recursive:true});
const browser=await chromium.launch();
try{
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 const result={before:{},after:{}};
 await page.goto('http://127.0.0.1:4174/#admin');
 await page.waitForSelector('#vf-preview-demo-root');
 result.before.desktop=await page.locator('#vf-preview-demo-root').innerText();
 if(result.before.desktop.includes('Financial command centre'))throw Error('Baseline unexpectedly contains the Directive 037 financial command centre');
 await page.screenshot({path:'preview-evidence/before-founder-dashboard-desktop.png',fullPage:true,animations:'disabled'});
 await page.setViewportSize({width:390,height:844});
 await page.goto('http://127.0.0.1:4174/#admin');
 await page.screenshot({path:'preview-evidence/before-founder-dashboard-mobile.png',fullPage:true,animations:'disabled'});
 await page.setViewportSize({width:1440,height:900});
 await page.goto('http://127.0.0.1:4173/#admin');
 await page.waitForSelector('#vf-preview-demo-root');
 result.after.desktop=await page.locator('#vf-preview-demo-root').innerText();
 if(!result.after.desktop.includes('Financial command centre'))throw Error('Updated Founder overview is missing the financial command centre');
 await page.screenshot({path:'preview-evidence/after-founder-dashboard-desktop.png',fullPage:true,animations:'disabled'});
 await page.setViewportSize({width:390,height:844});
 await page.goto('http://127.0.0.1:4173/#admin');
 await page.screenshot({path:'preview-evidence/after-founder-dashboard-mobile.png',fullPage:true,animations:'disabled'});
 const dimensions=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth}));
 if(dimensions.scrollWidth>dimensions.width+1)throw Error('Updated mobile Founder dashboard overflows '+JSON.stringify(dimensions));
 fs.writeFileSync('preview-evidence/directive037-before-after-report.json',JSON.stringify({passed:true,baseline:'welfare-directive-036-integration',updated:'welfare-directive-037-visible-impact',checks:['before and after desktop screenshots','before and after mobile screenshots','new financial command centre visible only after update','mobile layout has no horizontal overflow'],dimensions},null,2));
 console.log('Directive 037 before/after screenshots captured',JSON.stringify(dimensions));
}finally{await browser.close();}
