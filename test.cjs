'use strict';
const assert = require('node:assert/strict');
const Maze = require('./maze.js');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');

// Inspect the actual wall strokes without a browser or canvas dependency.
class WallPath {
  points=new Set();
  moveTo(x,y) {this.points.add(x+','+y)}
  lineTo(x,y) {this.moveTo(x,y)}
  quadraticCurveTo(cx,cy,x,y) {this.moveTo(x,y)}
  closePath() {}
}
const Art=runInNewContext(readFileSync(require.resolve('./draw.js'),'utf8')+';Art',
  {Maze,Path2D:WallPath});

assert.equal(new Set(Array.from({length:100},(_,i)=>Art.traceColor(i+1))).size,100);
const peers=new Set();
for(let id=1;id<=100;id++) {
  assert.equal(Art.playerColor(id,true),Art.blue);
  peers.add(Art.playerColor(id,false));
}
assert.equal(peers.size,100);
assert(!peers.has(Art.blue));
assert(Art.traceOpacity(1)>Art.traceOpacity(5) && Art.traceOpacity(100)>0);
// Two opposite walks should share one passage while drawing separate lines.
const a={i:0,x:0,y:0}, b={i:1,x:1,y:0};
a.sides=b.sides=[{id:0,p:a,q:b}];
for(const open of [true,false]) {
  const {layers}=Art.history({cells:[a,b]},{open:new Set(open?[0]:[])},[[0,1],[1,0]]);
  const first=[...layers[0].path.points][1],second=[...layers[1].path.points][1];
  if(open) assert.notEqual(first,second);
  else assert(first==='0.5,0' && second===first);
}

assert.deepEqual(Maze.countFeatures([[1],[0,2,3,4],[1],[1],[1]]),
  {deadEnds:4,junctions:1,loops:0});
// Two triangles sharing one edge have three possible circuits, two independent.
assert.deepEqual(Maze.countFeatures([[1,2,3],[0,2,3],[0,1],[0,1]]),
  {deadEnds:0,junctions:2,loops:2});

let count=0, overlaps=0, reopened=0;
const totals={legs:0,near:0,medium:0,far:0,returnToStartArea:0,interior:0,
  toward:0,away:0,retreat:0,wide:0,twoTurns:0};
let shortest=Infinity,shortestNear=Infinity;
const cases=Number(process.argv[2]||24), rounds=Number(process.argv[3]||6);
for(let run=0;run<cases;run++) {
  const field=new Maze.Field(37+run*193,[.58,.86,1.35,1.8,2,2.4][run%6]);
  const snapshots=[];
  let previous=null;
  for(let g=1;g<=rounds;g++) {
    const old=field.cells.length;
    const maze=Maze.generate(field,previous);
    snapshots.push(Maze.snapshot(maze));
    if(previous) assert.deepEqual(Maze.restore(field,snapshots.at(-2)),previous);
    const {start,goal,open,adj,route,stats}=maze;
    const label='case '+run+', generation '+g;
    assert.equal(maze.generation,g);
    assert(adj.length>old,label);
    assert(start!==goal,label);
    assert.equal(adj.length,field.cells.length);
    const {order,d}=Maze.search(adj,start);
    assert.equal(order.length,adj.length,label);
    assert.equal(d[goal],route.length-1,label);
    assert(d[goal]>=Math.max(76,4.8*Math.sqrt(adj.length)),label+' shortcut');
    assert.equal(route[0],start);
    assert.equal(route.at(-1),goal);
    assert(open.size>=adj.length,label+' missing cycles');
    assert.equal(stats.deadEnds,adj.filter(exits=>exits.length===1).length);
    assert.equal(stats.junctions,adj.filter(exits=>exits.length>=3).length);
    assert.equal(stats.loops,open.size-adj.length+1);
    assert(stats.long && stats.short && stats.traps,label+' lacks deceptive routes');
    for(const e of field.edges) {
      const a=e.p.i,b=e.q.i;
      if(!e.q.built) assert(!open.has(e.id));
      else {
        assert.equal(adj[a].includes(b),open.has(e.id));
        assert.equal(adj[b].includes(a),open.has(e.id));
      }
    }
    if(previous) {
      assert.equal(start,previous.goal);
      const history=Art.history(field,maze,snapshots.slice(0,-1).map(s=>s.route));
      assert.equal(history.layers.length,g-1);
      const tracked=new Set([...previous.open,...history.passages]);
      const walls=Art.walls(field,maze,tracked);
      for(const id of tracked) if(!open.has(id)) {
        const {p,q}=field.edges[id];
        const {x,y}=Maze.mix(p,q);
        assert(walls.path.points.has(x+','+y),label+' missing wall across former passage');
      }
      assert(!maze.recent.includes(goal),label+' recent destination repeated');
      const c=field.cells;
      const extent=(axis,points)=> {
        let lo=Infinity,hi=-Infinity;
        for(const p of points) {lo=Math.min(lo,p[axis]);hi=Math.max(hi,p[axis])}
        return hi-lo;
      };
      const dx=extent('x',c),dy=extent('y',c),diag=Math.hypot(dx,dy);
      const walk=route.map(i=>c[i]),gap=Maze.dist(c[start],c[goal])/diag;
      const distance=walk.map(p=>Maze.dist(p,c[goal])/diag);
      const opening=gap-distance[Math.floor(.1*route.length)];
      let least=Infinity,back=0;
      for(const x of distance) {least=Math.min(least,x);back=Math.max(back,x-least)}
      assert(Math.abs(stats.retreat-back)<1e-6);
      totals.legs++;
      totals[gap<.25?'near':gap<.55?'medium':'far']++;
      if(goal<old) totals.interior++;
      if(Maze.dist(c[previous.start],c[goal])<.20*diag) totals.returnToStartArea++;
      if(opening>.04) totals.toward++;
      if(opening<-.04) totals.away++;
      if(back>.21) totals.retreat++;
      if(extent('x',walk)>.6*dx && extent('y',walk)>.6*dy) totals.wide++;
      if(stats.turns>=2) totals.twoTurns++;
      shortest=Math.min(shortest,d[goal]);
      if(gap<.25) shortestNear=Math.min(shortestNear,d[goal]);
      assert([...previous.open].some(id=>!open.has(id)),label+' no passages closed');
      assert(field.edges.some(e=>e.p.i<old && e.q.i<old && open.has(e.id) && !previous.open.has(e.id)),
        label+' no internal passages opened');
      const revisits=route.slice(1).filter(i=>previous.trail.has(i));
      const tips=route.slice(1,-1).filter(i=>previous.adj[i]?.length===1);
      assert(revisits.length>0,label+' no old trail');
      assert(tips.length>0,label+' no former dead end');
      overlaps+=revisits.length; reopened+=tips.length;
    }
    previous=maze;count++;
  }
  // Older snapshots must still work after many more polygons have joined.
  for(const snapshot of snapshots.reverse()) {
    const restored=Maze.restore(field,snapshot);
    const {parent}=Maze.search(restored.adj,restored.start);
    assert.deepEqual(Maze.path(parent,restored.goal),restored.route);
    assert.deepEqual(Maze.snapshot(restored),snapshot);
  }
}
console.log(count+' mazes checked, '+overlaps+' revisited locations, '+reopened+' former dead ends on new solutions.');

if(totals.legs>=60) {
  for(const key of ['near','medium','far','interior','toward','away'])
    assert(totals[key]>=totals.legs*.12,'Missing variation in '+key);
  for(const key of ['retreat','wide','twoTurns'])
    assert(totals[key]>=totals.legs*.45,'Too few routes with '+key);
  assert(totals.returnToStartArea<totals.legs*.28,'Goal oscillation');
}
if(totals.legs) console.log({...totals,shortest,shortestNear});
