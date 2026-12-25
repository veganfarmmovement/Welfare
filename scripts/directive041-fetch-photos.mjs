
/* Download appropriately licensed Unsplash illustrative photography into the ISOLATED ZIP.
No backend network calls are enabled in the preview browser. */
import fs from 'node:fs';
import path from 'node:path';
const dest='preview-build/assets/directive041/photos';fs.mkdirSync(dest,{recursive:true});
const items=[
['rescue-hero.jpg','photo-1548199973-03cce0bbc87b',1750],
['dog-care.jpg','photo-1552053831-71594a27632d',1250],
['cow-care.jpg','photo-1500595046743-cd271d694d30',1250],
['learning.jpg','photo-1509062522246-3755977927d7',1250],
['community.jpg','photo-1559027615-cd4628902d4a',1250],
['volunteer.jpg','photo-1524178232363-1fb2b075b655',1200],
['adoption.jpg','photo-1543466835-00a7907e9de1',1200],
['about.jpg','photo-1450778869180-41d0601e046e',1250],
['support.jpg','photo-1529156069898-49953e39b3ac',1250]
];
for(const [name,id,w] of items){
 const url='https://images.unsplash.com/'+id+'?fit=crop&auto=format&fm=jpg&w='+w+'&q=76';
 let err;
 for(let attempt=0;attempt<3;attempt++){
  try{
   const c=new AbortController();const t=setTimeout(()=>c.abort(),15000);
   const res=await fetch(url,{signal:c.signal,headers:{'User-Agent':'VEGANFARM-website-presentation/1.0'}});
   clearTimeout(t);
   if(!res.ok||!String(res.headers.get('content-type')).includes('image/'))throw Error('Image fetch status '+res.status);
   const raw=Buffer.from(await res.arrayBuffer());
   if(raw.length<4000||raw.length>8000000||raw[0]!==0xff||raw[1]!==0xd8)throw Error('Invalid JPEG bytes '+name);
   fs.writeFileSync(path.join(dest,name),raw);
   console.log('Downloaded illustrative photo',name,raw.length);err=null;break;
  }catch(e){err=e;if(attempt<2)await new Promise(r=>setTimeout(r,600*(attempt+1)))}
 }
 if(err)throw Error('Required photo failed: '+name+' '+err.message);
}
const readme=path.join('preview-build','README.txt');
fs.appendFileSync(readme,'\nDIRECTIVE 041 PHOTOGRAPHY\nNine optimized Unsplash-licensed illustrative JPEGs are bundled in assets/directive041/photos/. They are not VEGANFARM operational photographs. Photo sources and licensing: PHOTO_CREDITS.md and https://unsplash.com/license. External image requests are blocked in the preview browser; the files are served entirely locally.\n');
