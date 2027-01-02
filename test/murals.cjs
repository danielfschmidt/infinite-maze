'use strict';
const assert=require('node:assert/strict');
const Maze=require('../maze.js');
const World=require('../multiplayer/world.js');
const Murals=require('../murals.js');

// Two equally short routes, plus a physical neighbor separated by a wall.
const field={cells:Array.from({length:7},(_,i)=>({i,x:i/4,y:0}))};
const loop={start:0,goal:3,generation:1,adj:[[1,2],[0,3,4],[0,3],[1,2],[1,5],[4,6],[5]]};
const info=Murals.prepare(field,loop);
assert.deepEqual(info.cells.map(c=>c.remaining),[2,1,1,0,2,3,4]);
assert.deepEqual(info.cells.map(c=>c.deviation),[0,0,0,0,1,2,3]);
assert.equal(info.cells[3].warmth,1);
assert.equal(info.cells[0].warmth,info.cells[4].warmth);
assert.ok(info.cells[5].tension>info.cells[4].tension);
assert.notEqual(info.hash,Murals.prepare(field,{...loop,generation:2}).hash);
const shortcut=loop.adj.map(row=>row.slice());
shortcut[3].push(6);shortcut[6].push(3);
const next=Murals.prepare(field,{...loop,adj:shortcut});
assert.notEqual(next.hash,info.hash);
assert.equal(next.cells[6].remaining,1);
assert.ok(next.cells[6].warmth>info.cells[6].warmth);

const seen=new Set();
let walls=0,rare=0;
for(let seed=1;seed<=24;seed++){
  const w=new World(seed,1.6),{field,map}=w;
  const {d}=Maze.search(map.adj,map.goal);
  const art=Murals.prepare(field,map,w);
  assert.deepEqual(art,Murals.prepare(field,{...map,adj:map.adj.map(row=>row.slice().reverse())},w));
  const terminals=[];
  for(const [i,id] of art.styles.entries()){
    assert.equal(art.cells[i].remaining,d[i]);
    if(map.adj[i].length!==1){assert.equal(id,-1);continue}
    assert.ok(id>=0 && id<Murals.common+Murals.rare);
    if(id>=Murals.common)rare++;
    for(const j of terminals)if(Maze.dist(field.cells[i],field.cells[j])<4)
      assert.notEqual(art.styles[j],id);
    terminals.push(i);seen.add(id);walls++;
  }
  // The mural generator must leave future levels unchanged.
  assert.equal(field.roll(),new World(seed,1.6).field.roll());
}
assert.equal(seen.size,Murals.common+Murals.rare);
assert.ok(rare>0 && rare<walls*.04);

const w=new World(774,1.8),leader=w.active,follower=w.add(),last=w.add();
for(const p of [leader,leader,follower])for(const step of w.route(p))w.move(p,step);
for(const [p,start] of [[last,w.start],[follower,w.goals[0]],[leader,w.goals[1]]]){
  const view=w.view(p);
  const art=Murals.prepare(w.field,view,w);
  assert.deepEqual(art,Murals.prepare(w.field,{...view,start}));
  assert.equal(art.cells[start].deviation,0);
  assert.equal(art.cells[w.target(p)].warmth,1);
}
console.log(walls+' dead ends, '+seen.size+' compositions, '+rare+' rare prints. Route and replay checks passed.');
