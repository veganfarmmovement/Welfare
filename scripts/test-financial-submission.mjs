import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const re=/var f=new FormData\(form\),gross=\+f\.get\('amt'\),a=Math\.round\(gross\*80\)\/100,operating=Math\.round\(\(gross-a\)\*100\)\/100,ref=clean\(f\.get\('ref'\)\);/;
const match=html.match(re);
test('original live donor submission maintains its 80/20 allocation algorithm',()=>{
 assert.ok(match,'Expected actual donor submission formula in index.html');
 for(const gross of [0.01,0.02,0.10,1,10.33,99.99,100,1000,10000.01]){
  const context={FormData:class{get(key){return key==='amt'?String(gross):''}},form:{},clean:String,Math};
  const result=vm.runInNewContext(match[0]+'({gross,projectShare:a,operating})',context);
  assert.equal(Math.round((result.projectShare+result.operating)*100),Math.round(gross*100));
  assert.equal(result.projectShare,Math.round(gross*80)/100);
  assert.equal(result.operating,Math.round((gross-result.projectShare)*100)/100);
 }
});
test('live donor submission persists gross, net and operating components separately',()=>{
 assert.match(html,/amount:a,gross_amount:gross,operating_allocation:operating,category:f\.get\('cat'\)/);
 assert.match(html,/status:'pending'/);
});
