import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';

const base=process.env.VF_BASE_URL||'http://127.0.0.1:4173/';
const main=readFileSync('assets/veganfarm-luxury-cinematic.js','utf8');
const enhanced=readFileSync('assets/directive041-handover.js','utf8');
if(main.includes("rescueMap()+dashboard()+storyUpdates+"))throw Error('Old active-appeal map remains wired');
if(main.includes('IN-PERSON LEARNING · VIRAR'))throw Error('Old home education banner remains');
if(enhanced.includes('JEEVDAYA · COMPASSION IN ACTION'))throw Error('Removed Jeevdaya section remains');
if(enhanced.includes('nav(links)'))throw Error('Unwanted project links remain in route banners');

const browser=await chromium.launch();
try{
 const page=await browser.newPage();
 for(const width of [390,768,1440]){
  await page.setViewportSize({width,height:900});
  await page.goto(base+'#home',{waitUntil:'domcontentloaded'});
  await page.locator('.vf45-footprint').waitFor({state:'visible',timeout:25000});
  await page.locator('.vf41-gallery').waitFor({state:'visible',timeout:25000});
  if(await page.locator('#rescue-explorer,.vf-lx-education,.vf41-feature').count())throw Error('An unwanted homepage section remains at '+width);
  const map=page.locator('.vf45-footprint-map iframe');
  if(await map.count()!==1)throw Error('Geographically accurate basemap missing');
  const src=await map.getAttribute('src');
  if(!src?.startsWith('https://www.openstreetmap.org/export/embed.html?'))throw Error('Unexpected geographic map source');
  const cta=page.locator('section.vf45-application-next-step');
  await cta.waitFor({state:'visible',timeout:15000});
  // The public-data refresh re-renders #app. A Playwright locator can briefly resolve
  // a detached CTA node; computed styles on detached nodes are empty strings.
  // Read a connected element after the render settles, without weakening color checks.
  await page.waitForFunction(()=>{
    const e=document.querySelector('#app section.vf45-application-next-step');
    const title=e?.querySelector('.vf-app-title');
    return !!(e?.isConnected&&title?.isConnected&&getComputedStyle(e).backgroundColor);
  },null,{timeout:15000});
  const colors=await page.evaluate(()=>{
    const e=document.querySelector('#app section.vf45-application-next-step');
    const title=e?.querySelector('.vf-app-title');
    return {bg:e?.isConnected?getComputedStyle(e).backgroundColor:null,
      fg:title?.isConnected?getComputedStyle(title).color:null,
      connected:!!e?.isConnected,headlineFound:!!title};
  });
  if(colors.fg!=='rgb(255, 255, 255)'||colors.bg!=='rgb(21, 61, 48)')throw Error('Application call to action contrast mismatch: '+JSON.stringify(colors));
  if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2))throw Error('Homepage horizontal overflow at '+width);
  await page.goto(base+'#about',{waitUntil:'domcontentloaded'});
  await page.locator('.vf41-page-hero').waitFor({state:'visible',timeout:20000});
  if(await page.locator('.vf41-page-hero .vf41-page-links').count())throw Error('Duplicate project navigation in About page');
  await page.goto(base+'#appeals',{waitUntil:'domcontentloaded'});
  await page.locator('.vf-lx-appeal-index .vf-lx-appeal-row').first().waitFor({state:'visible',timeout:20000});
  const cardCount=await page.locator('.vf-lx-appeal-index .vf-lx-appeal-row').count();
  if(cardCount!==3)throw Error('Appeals project cards should be exactly 3; got '+cardCount);
  console.log('PASS Directive 045 responsive presentation',width);
 }
}finally{await browser.close()}
