'use strict';
const assert=require('node:assert/strict');
const Maze=require('../maze.js');
const World=require('../multiplayer/world.js');
const walkStep=require('../walk.js');
const pathWear=require('../walk-render.js');

// Traffic is counted in successful traversals, with five visible stages.
let previous=pathWear(0);
for(const [start,end] of [[1,2],[3,7],[8,15],[16,31],[32,1000]]){
  const stage=pathWear(start);
  assert.deepEqual(stage,pathWear(end));
  assert(stage.width>previous.width && stage.value>previous.value);
  previous=stage;
}

function traverse(field,maze,from,to,wall) {
  let id=from.i,pos=from;
  const n=Math.ceil(Maze.dist(from,to)/.023);
  for(let i=0;i<n;i++) {
    const next=walkStep(field,maze,id,pos,(to.x-from.x)/n,(to.y-from.y)/n);
    assert(next.id===id||maze.adj[id].includes(next.id));
    if(wall) {
      const {a,b,width}=wall;
      const t=Math.min(1,Math.max(0,((next.pos.x-a.x)*(b.x-a.x)+(next.pos.y-a.y)*(b.y-a.y))/(width*width)));
      assert(Maze.dist(next.pos,Maze.mix(a,b,t))>.10,'Entered a wall on edge '+wall.id);
    }
    ({id,pos}=next);
  }
  return id;
}
let passages=0,walls=0;
for(const seed of [2,123,19055,408]) {
  const game=new World(seed,seed%2?.62:1.8);
  const {field}=game;
  for(const e of field.edges) {
    if(game.map.open.has(e.id)) {
      assert.equal(traverse(field,game.map,e.p,e.q),e.q.i);
      passages++;
    } else {
      // Approach the centre of the physical wall. At very short spurs,
      // walking from site to site can legitimately slide around the end.
      const mid=Maze.mix(e.a,e.b);
      traverse(field,game.map,e.p,Maze.mix(mid,e.q,.3),e);
      walls++;
    }
  }
  // Cross the goal, let the world grow, and walk the same route as a
  // player who hasn't unlocked the new perimeter yet.
  for(let i=0;i<2;i++) {
    const route=game.route(game.active);
    for(const to of route) {
      const from=game.active.trail.at(-1);
      const next=traverse(field,game.view(game.active),field.cells[from],field.cells[to]);
      assert.equal(next,to);
      game.move(game.active,next);
    }
    assert.equal(game.active.completed.length,1);
    if(!i) game.add();
  }
  const restored=World.load(game.save());
  assert.deepEqual(restored.traffic,game.traffic);
}
console.log('3D traversal passed for '+passages+' passages and '+walls+' walls, level changes and restored traffic.');
