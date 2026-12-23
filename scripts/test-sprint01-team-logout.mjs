import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const start=html.indexOf('  function finishTeamLogout(message)');
const end=html.indexOf('  window.vfTeamRefresh=',start);
assert.ok(start>=0&&end>start);
const source=html.slice(start,end);
for(const fail of [false,true]){
 let token='synthetic-token',message='',calls=0;
 const context={window:{},gateToken:()=>token,setGateToken:v=>{token=v},go:()=>{},document:{getElementById:()=>({set textContent(v){message=v}})},client:{functions:{invoke:async(name,args)=>{calls++;assert.equal(name,'veganfarm-team-gate');assert.equal(args.body.action,'logout');assert.equal(args.body.token,'synthetic-token');return fail?{error:new Error('offline')}:{data:{ok:true}}}}}};
 vm.runInNewContext(source,context);
 await context.window.vfTeamLogout({});
 assert.equal(token,'');assert.equal(calls,1);
 assert.match(message,fail?/could not be confirmed/:/Signed out securely/);
}
console.log('PASS: confirmed and failed server logout both clear local token');
