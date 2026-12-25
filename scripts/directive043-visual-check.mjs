import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';

const base=process.env.VF_BASE_URL||'http://127.0.0.1:4173/';
const html=readFileSync('index.html','utf8');
const exact='Saving one innocent life may not change the whole world, but it proves that humanity still exists.';
const obsolete='Saving a voiceless soul doesn’t change the whole world, but it proves we are still human.';
const count=html.split(exact).length-1;
if(count<4||html.includes(obsolete))throw Error('Founder quotation incomplete: '+count+' copies, obsolete '+html.includes(obsolete));
console.log('PASS founder quotation occurrences '+count);

const browser=await chromium.launch();
try{
  const page=await browser.newPage();
  const routes=[
    ['fund-grant','fund-grant-rupees.jpg'],
    ['volunteer','volunteer-branded-illustrative.avif'],
    ['social-welfare-appeals','social-food.jpg'],
  ];
  for(const width of [390,768,1440]){
    await page.setViewportSize({width,height:850});
    for(const [route,expected] of routes){
      await page.goto(base+'#'+route);
      await page.waitForSelector('.vf41-page-hero',{state:'visible',timeout:20000});
      const img=page.locator('.vf41-page-hero img');
      await img.waitFor({state:'visible'});
      await page.waitForFunction(name=>{const im=document.querySelector('.vf41-page-hero img');return im&&im.src.includes(name)&&im.complete&&im.naturalWidth>0},expected,{timeout:25000});
      const over=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+1);
      if(over)throw Error('Overflow on '+route+' '+width);
      if(route==='volunteer'){
        if(await page.locator('.vf43-volunteer-mark').count()!==0)throw Error('Separate volunteer T-shirt mockup remains');
        const disclosure=await page.locator('.vf41-page-hero .vf41-page-caption').innerText();
        if(!disclosure.includes('AI-generated illustration'))throw Error('Volunteer image AI disclosure missing');
      }
      if(route==='social-welfare-appeals'){
        if(await page.locator('.vf43-social-photo-strip img').count()!==2)throw Error('Food and stationery imagery missing');
        await page.waitForFunction(()=>[...document.querySelectorAll('.vf43-social-photo-strip img')].every(img=>img.complete&&img.naturalWidth>0));
      }
      console.log('PASS',route,width,expected);
    }
  }
  await page.goto(base+'#home');
  await page.locator('.vf41-gallery-grid a[href="#volunteer"] img').waitFor({state:'visible'});
  await page.waitForFunction(()=>{const img=document.querySelector('.vf41-gallery-grid a[href="#volunteer"] img');return img&&img.src.includes('volunteer-branded-illustrative.avif')&&img.complete&&img.naturalWidth>0});
  const galleryText=await page.locator('.vf41-gallery-grid a[href="#volunteer"]').innerText();
  if(!galleryText.includes('AI-GENERATED ILLUSTRATION'))throw Error('Homepage volunteer AI disclosure missing');
  const ai=await page.request.get(base+'assets/directive045/volunteer-branded-illustrative.avif');
  if(!ai.ok())throw Error('Optimized AI volunteer image missing');
  console.log('PASS branded AI volunteer imagery in home and volunteer route');
  for(const name of ['fund-grant-rupees','volunteer-welfare','social-food','social-stationery']){
    const res=await page.request.get(base+'assets/directive043/photos/'+name+'.jpg');
    if(!res.ok() || !String(res.headers()['content-type']||'').includes('image'))throw Error('Missing local image '+name);
    console.log('PASS local photo',name);
  }
}finally{await browser.close()}
