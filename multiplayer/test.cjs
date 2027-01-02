'use strict';
const assert=require('node:assert/strict');
const Maze=require('../maze.js');
const World=require('./world.js');

function solve(w,p) {
  const route=w.route(p);
  assert.ok(route.length);
  let result;
  for(const next of route) result=w.move(p,next);
  return result;
}

// A jump only changes the current walk. It cannot use somebody else's
// solution, a new shortcut, or passages explored on the preceding level.
{
  const w=new World(37,1.35), a=w.active;
  const route=[w.start,...w.route(a)];
  for(const id of route.slice(1,41)) w.move(a,id);
  const explored=new Set(a.explored);
  a.auto=true;
  a.queue=[route[41]];
  a.step={i:route[41]};
  assert.equal(w.returnTo(a,route[41]),false);
  assert.equal(w.returnTo(a,route[10]),true);
  assert.deepEqual(a.trail,route.slice(0,11));
  assert.equal(a.auto,false);
  assert.equal(a.step,null);
  assert.deepEqual(a.queue,[]);
  assert.deepEqual(a.explored,explored);
  assert.ok(w.returnTo(a,w.start));
  assert.ok(w.returnTo(a,route[35]));
  assert.deepEqual(a.trail,route.slice(0,36));
  assert.equal(w.crossings,0);
  const copy=World.load(w.save());
  assert.ok(copy.returnTo(copy.active,route[40]));
  assert.deepEqual(copy.active.trail,route.slice(0,41));
  const b=w.add();
  assert.equal(w.returnTo(b,route[5]),false);
  for(const id of route.slice(36)) w.move(a,id);
  assert.deepEqual(a.completed,[route]);
  assert.equal(w.crossings,route.length-1);
  assert.equal(w.returnTo(a,route[5]),false);
  assert.equal(w.returnTo(b,route[5]),false);
}

// Explorer decisions must work without the solver, hidden routes or a
// search of the entire graph. Reject any attempt to look beyond four steps.
for(const [seed,aspect] of [[37,.58],[230,1.35],[423,2.4]]) {
  const w=new World(seed,aspect);
  const leader=w.active;
  const explorer=w.add();
  const originalSize=w.size(explorer);
  explorer.mode='explore';
  explorer.auto=true;
  explorer.oneGoal=true;
  const shortest=w.route(explorer).length;
  let state=seed,backtracks=0,steps=0;
  const roll=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296);
  while(!explorer.completed.length) {
    if(steps===14) {
      solve(w,leader);
      assert.equal(w.size(explorer),originalSize);
      const copy=World.load(w.save());
      assert.equal(copy.active.auto,false);
      assert.equal(copy.active.mode,'explore');
      assert.deepEqual(copy.active.seen,explorer.seen);
      assert.deepEqual(copy.explore(copy.active,()=>.25),w.explore(explorer,()=>.25));
    }
    const adj=w.map.adj,from=explorer.trail.at(-1);
    const local=new Set([from]);
    for(let depth=0;depth<3;depth++)
      for(const i of [...local]) for(const n of adj[i]) if(n<originalSize) local.add(n);
    const limited=new Proxy(adj,{get(target,key) {
      assert.ok(local.has(Number(key)),'read a distant junction');
      return target[key];
    }});
    const actual=w.map;
    w.map={adj:limited};
    const {to,delay,duration}=w.explore(explorer,roll);
    w.map=actual;
    assert.ok(delay>=0 && duration>0);
    assert.ok(adj[from].includes(to) && to<originalSize);
    if(to===explorer.trail.at(-2)) backtracks++;
    w.move(explorer,to);
    assert.ok(++steps<2*originalSize,'explorer got stuck');
  }
  assert.ok(backtracks>0 && steps>shortest);
  assert.equal(explorer.auto,false);
  assert.deepEqual(explorer.seen,new Set([w.goals[0]]));
  assert.equal(w.goals.length,2);
}

// Robot vision must report exactly the draw used by the explorer. Reading
// its observations may neither change the choice nor consume extra rolls.
{
  const w=new World(6,1.86);
  const path=w.route(w.active);
  solve(w,w.active);
  const p=w.add();
  for(const i of path.slice(0,47)) w.move(p,i);
  for(const show of [true,false]){
    w.showTraffic=show;
    let n=0;
    const roll=()=>[.24,.57,.62,.1][n++];
    const expected=w.explore(p,roll),count=n;
    n=0;
    const trace=[];
    assert.deepEqual(w.explore(p,roll,trace),expected);
    assert.equal(n,count);
    assert.equal(trace.length,2);
    assert.equal(trace.some(arm=>arm.gold>0),show);
    for(const a of trace){
      assert(a.path.length<=3 && a.first===a.path[0]);
      assert.equal(a.score,.5*a.closer+a.gold+a.luck-(a.blocked?6:0));
    }
    assert.equal(trace.sort((a,b)=>b.score-a.score)[0].first,expected.to);
  }
}

// Find two different valid solutions. Walk the shorter branch, close a
// loop via the longer one, then deliberately finish along the longer one.
{
  const w=new World(37,1.35), a=w.active, b=w.add();
  const short=[w.start,...w.route(a)], goal=short.at(-1);
  let long;
  for(let i=1;i<short.length;i++) {
    const x=short[i-1], y=short[i], adj=w.map.adj.slice();
    adj[x]=adj[x].filter(id=>id!==y);
    adj[y]=adj[y].filter(id=>id!==x);
    const {parent,d}=Maze.search(adj,w.start);
    if(d[goal]>short.length-1) {long=Maze.path(parent,goal);break}
  }
  assert.ok(long);
  const split=short.findIndex((id,i)=>id!==long[i])-1;
  const meet=short.findIndex((id,i)=>i>split && long.includes(id));
  assert.ok(meet<short.length-1);
  const loop=[...short.slice(0,meet+1),...long.slice(split,long.indexOf(short[meet])).reverse()];
  const discarded=w.passage(short[split],short[split+1]);
  const walk=(p,steps)=>{for(const id of steps) w.move(p,id)};
  assert.throws(()=>w.move(a,w.start),/Closed/);
  walk(a,[short[1],w.start]);
  assert.deepEqual(a.trail,[w.start]);
  assert.equal(a.explored.size,1);
  assert.equal(b.explored.size,0);
  walk(a,loop.slice(1));
  assert.deepEqual(a.trail,long.slice(0,split+1));
  assert.ok(a.explored.has(discarded));
  walk(b,short.slice(1,8));
  const before=World.load(w.save());
  assert.deepEqual(before.players[0].explored,a.explored);
  assert.deepEqual(before.players[1].explored,b.explored);
  // A faint branch in a loop can be reached without introducing a
  // repeated cell or a passage that the player never actually visited.
  const original=before.players[0];
  assert.ok(before.returnTo(original,short[split+1]));
  assert.ok(before.returnTo(original,long[split+1]));
  assert.equal(original.trail.at(-1),long[split+1]);
  assert.equal(new Set(original.trail).size,original.trail.length);
  for(let k=1;k<original.trail.length;k++)
    assert.ok(a.explored.has(w.passage(original.trail[k-1],original.trail[k])));
  assert.equal(before.traffic.size,0);
  w.showTraffic=false;
  walk(a,long.slice(split+1));
  assert.equal(a.explored.size,0);
  assert.deepEqual(a.completed,[long]);
  assert.equal(w.traffic.has(discarded),false);
  assert.equal(w.crossings,long.length-1);
  assert.equal(b.explored.size,7);
  assert.deepEqual(World.load(w.save()).traffic,w.traffic);
  walk(b,long.slice(8));
  assert.ok([...w.traffic.values()].every(n=>n===2));
  assert.equal(w.crossings,2*(long.length-1));

  // An old pioneer's walk might contain a loop. Its original geometry
  // must still replay, even though only its loop-erased path is shared.
  const legacy=new World(37,1.35), pioneer=legacy.active;
  pioneer.completed.push([...loop,...long.slice(split+1)]);
  pioneer.trail=[goal];
  legacy.expand(0);
  const raw=JSON.parse(legacy.save());
  raw.traffic=[[discarded,99]];
  delete raw.players[0].explored;
  const upgraded=World.load(JSON.stringify(raw));
  assert.deepEqual(upgraded.solutions(upgraded.active),[long]);
  assert.equal(upgraded.traffic.has(discarded),false);
  assert.equal(upgraded.crossings,long.length-1);
  assert.deepEqual(World.load(upgraded.save()).map.open,legacy.map.open);
}
for(const seed of [37,423,1581]) {
  const w=new World(seed,1.35);
  const a=w.active;
  const firstGoal=w.target(a);
  const b=w.add();
  const route=w.route(b);
  for(const next of route.slice(0,-1)) w.move(b,next);
  const before=b.trail.slice();
  b.queue=[firstGoal];
  b.step={to:firstGoal};
  b.auto=true;
  assert.deepEqual(solve(w,a),{level:1,discovered:true});
  assert.deepEqual(b.trail,before);
  assert.deepEqual(b.step,{to:firstGoal});
  b.step=null;
  assert.deepEqual(b.queue,[]);
  assert.equal(b.auto,true);
  assert.equal(w.target(b),firstGoal);
  const expanded=w.map;
  assert.deepEqual(solve(w,b),{level:1,discovered:false});
  assert.equal(w.map,expanded);
  assert.equal(w.target(a),w.target(b));
  b.oneGoal=true;
  assert.deepEqual(solve(w,b),{level:2,discovered:true});
  assert.equal(b.auto,false);
  assert.deepEqual(w.first,[0,1]);
  const c=w.add();
  assert.deepEqual(c.trail,[w.start]);
  assert.equal(w.target(c),firstGoal);
  assert.throws(()=>w.move(c,w.start),/Closed/);
  for(const next of w.route(c).slice(0,6)) w.move(c,next);
  a.auto=true;
  const restored=World.load(w.save());
  assert.equal(restored.index,2);
  assert.equal(restored.save(),w.save());
  assert.deepEqual(restored.map.open,w.map.open);
  assert.ok(restored.players.every(p=>!p.auto));
  for(const world of [w,restored]) {
    assert.equal(solve(world,world.active).discovered,false);
    assert.equal(solve(world,world.active).discovered,false);
    assert.equal(solve(world,world.active).discovered,true);
    assert.deepEqual(world.first,[0,1,2]);
    assert.equal(new Set(world.goals).size,4);
  }
  assert.deepEqual(w.map.open,restored.map.open);
  assert.equal(restored.save(),w.save());
}
// Expand far ahead of a new arrival, then walk every historical level
// in today's world. Every old walk and each player's current boundary hold.
for(const [seed,aspect] of [[37,.58],[230,1.35],[423,2.4]]) {
  const w=new World(seed,aspect);
  const pioneer=w.active;
  const prior=[];
  let coreVisits=0;
  for(let i=0;i<10;i++) {
    const old=new Set(w.map.open);
    prior.push(old);
    const route=w.route(pioneer);
    if(i>3 && route.some(id=>id<w.sizes[0])) coreVisits++;
    solve(w,pioneer);
    for(const id of old) assert.ok(w.map.open.has(id));
    const added=[...w.map.open].filter(id=>!old.has(id));
    const interior=added.filter(id=>w.field.edges[id].q.i<w.sizes[i]);
    assert.deepEqual(interior,w.shortcuts[i]==null?[]:[w.shortcuts[i]]);
    assert.ok(added.some(id=>{
      const {p,q}=w.field.edges[id];
      return p.i<w.sizes[i] && q.i>=w.sizes[i];
    }));
  }
  assert.ok(coreVisits>=2);
  assert.ok(w.shortcuts.some(id=>id!=null));
  const late=w.add();
  const full=w.map;
  for(let i=0;i<prior.length;i++) {
    const view=w.view(late), size=w.sizes[i];
    assert.equal(view.adj.length,size);
    assert.ok(size<full.adj.length);
    assert.equal(view.goal,w.goals[i]);
    for(const id of prior[i]) assert.ok(view.open.has(id));
    for(const [id,row] of view.adj.entries())
      assert.deepEqual(row,full.adj[id].filter(n=>n<size));
    const gate=full.adj.findIndex((row,id)=>id<size && row.some(n=>n>=size));
    assert.ok(gate>=0);
    const outside=full.adj[gate].find(n=>n>=size);
    assert.throws(()=>w.move({trail:[gate],completed:late.completed},outside),/Closed/);
    const {order,d}=Maze.search(view.adj,late.trail[0]);
    assert.equal(order.length,size);
    const original=w.stats[i].length, distance=d[view.goal];
    assert.ok(distance<=original);
    assert.ok(distance>=Math.min(original,Math.max(Maze.minimumSteps(size),.75*original)));
    assert.equal(w.route(late).length,distance);
    assert.equal(solve(w,late).discovered,false);
    assert.equal(w.map,full);
  }
  assert.equal(w.view(late),full);
  assert.deepEqual(World.load(w.save()).map.open,full.open);
}
console.log('Exploration, shared goals, boundaries, paths, shortcuts, private trails, shared solutions, save upgrade and reload passed.');

// A loop-erased route can hide wandering. Count repeat crossings even
// across a save, without changing the route shared with other players.
{
  const {runInNewContext}=require('node:vm');
  const {readFileSync}=require('node:fs');
  const Journey=runInNewContext(readFileSync(require.resolve('../journey.js'),'utf8')+';Journey',
    {Maze,Path2D:class {moveTo(){} lineTo(){}}});
  for(const ordinal of ['1st','2nd','3rd','4th','11th','12th','13th','21st','22nd','23rd','111th','112th','113th','121st']) {
    assert.equal(Journey.shareText(parseInt(ordinal),5,'https://example.org/'),
      `I was the ${ordinal} explorer to finish level 5 of Infinite Maze!\n\nSee my journey → https://example.org/`);
  }
  let w=new World(39,1.4);
  const first=w.route(w.active)[0];
  w.move(w.active,first);
  w.move(w.active,w.start);
  w=World.load(w.save());
  let portrait;
  w.onGoal=p=>{portrait=Journey.capture(w,p,{})};
  solve(w,w.active);
  assert.ok(portrait.score<100);
  assert.equal(portrait.replay.length-1,portrait.visited.length+2);
  assert.equal(portrait.shortest.length,portrait.route.length);
  assert.equal(w.active.steps,0);
  assert.equal(portrait.level,1);
  solve(w,w.active);
  assert.equal(portrait.score,100);
  assert.equal(portrait.level,2);
  assert.equal(portrait.replay.length,portrait.route.length);
}
