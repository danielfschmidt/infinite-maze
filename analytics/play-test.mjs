import assert from 'node:assert/strict';
import World from '../multiplayer/world.js';
import {local} from './local-db.mjs';
const origin='http://localhost';
const {serve,db}=await local(origin);
const post=(msg,source=origin)=>serve(new Request(origin,{method:'POST',headers:{origin:source},body:JSON.stringify(msg)}));
const a='a'.repeat(64),b='b'.repeat(64),c='c'.repeat(64);
const send=async(token,body)=>{
  const response=await post({token,...body});
  const data=await response.json();
  assert.equal(response.status,200,JSON.stringify(data.error));
  assert(!JSON.stringify(data).includes(token));
  return data;
};
assert.equal((await post({ping:true},'https://example.com')).status,403);
assert.equal((await post({ping:true})).status,200);
assert.equal((await post({token:c,name:'<img>'})).status,400);
const first=await send(a,{name:'Ava'});
assert.equal((await post({token:b,name:'ava'})).status,409);
const second=await send(b,{name:'Ben'});
assert.equal(second.players.length,2);
const w=new World(first.seed,first.aspect);
const route=w.route(w.active);
let count=0;
const batch=(seq,moves)=>({seq,moves,batch:String(++count).padStart(32,'0')});
for(const to of [w.goals[0],-1-w.goals[0],-1-route[0],99999]) {
  const invalid=await send(a,batch(0,[to]));
  assert(invalid.conflict);
  assert.deepEqual(invalid.state.trail,[w.start]);
}
const step=batch(0,route.slice(0,4));
await send(a,step);
assert.equal((await send(a,step)).seq,1);
assert((await send(a,batch(0,[route[0]]))).conflict);
const peer=await send(b,{seq:0});
assert.equal(peer.players[0].at,route[3]);
assert.deepEqual(Object.keys(peer.players[0]).sort(),['at','id','name','solved']);
assert.equal(peer.events.length,0);
await send(a,batch(1,[-1-w.start,-1-route[2],-1-w.start]));
const restored=await send(a,{name:'Ava'});
assert.deepEqual(restored.state.trail,[w.start]);
assert.equal(restored.state.explored.length,4);
async function solve(token,seq) {
  let result;
  for(let i=0;i<route.length;i+=60) result=await send(token,batch(seq++,route.slice(i,i+60)));
  return result;
}
const [one,two]=await Promise.all([solve(a,2),solve(b,0)]);
const late=await send(c,{name:'Chloe'});
assert.equal(late.events.length,2);
assert.deepEqual(late.events.map(e=>e.revision),[1,2]);
assert.deepEqual(late.players.map(p=>p.solved),[1,1,0]);
assert.equal(late.players[2].at,w.start);
assert.deepEqual(late.events[0].route,[w.start,...route]);
assert.equal((await send(a,{seq:one.seq,since:2})).events.length,0);
assert.equal((await send(b,{seq:two.seq,since:1})).events.length,1);
assert.deepEqual((await send(b,{name:'Ben'})).state,{trail:[w.goals[0]],explored:[]});
await db.close();
console.log('Passed isolation, validation, jump, retry, concurrent finish, late join and resume tests.');
