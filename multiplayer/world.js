'use strict';

// Only committed moves belong to the world. Animations and queued moves
// are disposable, especially when a different player changes the walls.
const SharedWorld = (() => {
  const maze = typeof module !== 'undefined' ? require('../maze.js') : Maze;

  function newPlayer(start) {
    return {trail:[start], steps:0, walks:[], replay:[], completed:[], oneGoal:false, auto:false, mode:'solve',
      seen:new Set([start]), explored:new Set(), queue:[], step:null, wait:0};
  }

  // Closing a loop removes the detour from the route to the current cell.
  // This preserves the player's choices, including longer valid solutions.
  function extend(trail,to) {
    const previous=trail.lastIndexOf(to);
    if(previous<0) trail.push(to);
    else trail.length=previous+1;
  }
  function loopErased(walk) {
    const route=[];
    for(const id of walk) extend(route,id);
    return route;
  }

  class World {
    constructor(seed,aspect) {
      this.seed=seed;
      this.field=new maze.Field(seed,aspect);
      this.map=maze.generate(this.field);
      this.start=this.map.start;
      this.goals=[this.map.goal];
      this.first=[];
      this.stats=[this.map.stats];
      this.sizes=[this.map.adj.length];
      this.views=new Map();
      this.shortcuts=[];
      this.traffic=new Map();
      this.crossings=0;
      this.showTraffic=true;
      this.players=[];
      this.add();
    }
    get active() {return this.players[this.index]}
    add() {
      this.index=this.players.length;
      this.players.push(newPlayer(this.start));
      return this.active;
    }
    target(p) {return this.goals[p.completed.length]}
    size(p) {return this.sizes[p.completed.length]}
    // Cells are appended in generation order. Restrict the latest shared
    // passages to the territory this player has unlocked, including shortcuts.
    view(p) {
      const level=p.completed.length;
      if(level===this.first.length) return this.map;
      if(!this.views.has(level)) {
        const size=this.sizes[level];
        const adj=this.map.adj.slice(0,size).map(row=>row.filter(id=>id<size));
        const open=new Set();
        for(const id of this.map.open) {
          const {p,q}=this.field.edges[id];
          if(p.i<size && q.i<size) open.add(id);
        }
        this.views.set(level,{adj,open,generation:level+1,goal:this.goals[level]});
      }
      return this.views.get(level);
    }
    route(p) {
      const {parent}=maze.search(this.map.adj,p.trail.at(-1),this.size(p));
      return maze.path(parent,this.target(p)).slice(1);
    }
    // The explorer can see the orange dot and a few steps around a bend.
    // It chooses just one exit, never consulting the solution or distance map.
    explore(p,random=Math.random,trace=null) {
      const from=p.trail.at(-1), back=p.trail.at(-2), goal=this.target(p);
      const size=this.size(p), cells=this.field.cells;
      const exits=id=>this.map.adj[id].filter(i=>i<size);
      const options=exits(from);
      if(options.includes(goal)) return {to:goal,delay:0,duration:85};
      let fresh=options.filter(i=>!p.seen.has(i));
      if(!fresh.length) {
        // Retrace a failed branch until we reach an untried exit.
        if(back!=null) return {to:back,delay:options.length===1?180+random()*220:0,duration:65};
        // Manual backtracking can abandon a fork before it was explored.
        // On returning all the way to the entrance, allow a fresh search.
        p.seen=new Set([from]);
        fresh=options;
      }
      let to=fresh[0], best=-Infinity;
      if(fresh.length>1) for(const first of fresh) {
        let prev=from, tip=first, blocked=false;
        const path=trace && [];
        for(let depth=1;depth<=3;depth++) {
          if(trace) path.push(tip);
          const onward=exits(tip).filter(i=>i!==prev);
          if(onward.includes(goal)) return {to:first,delay:90,duration:85};
          blocked=!onward.length || onward.every(i=>p.seen.has(i));
          if(blocked || onward.length!==1 || depth===3) break;
          prev=tip;
          tip=onward[0];
        }
        const closer=maze.dist(cells[from],cells[goal])-maze.dist(cells[tip],cells[goal]);
        const count=this.showTraffic ? this.traffic.get(this.passage(from,first))||0 : 0;
        // A successful route might lead to a different goal.
        const gold=.32*Math.min(4,Math.log2(1+count)),luck=random()*3;
        const score=.5*closer+gold+luck-(blocked?6:0);
        // The viewer consumes the actual observations and draw, never a reroll.
        if(trace) trace.push({first,path,blocked,closer,count,gold,luck,score});
        if(score>best) {best=score;to=first}
      }
      return {to,delay:fresh.length>1?130+random()*260:0,duration:76+random()*24};
    }
    // Give newer ground most of the openings. Even very old passages
    // occasionally get a new connection, but a walk can never be erased.
    shortcut() {
      const {edges,roll}=this.field;
      const {adj,open}=this.map;
      let level=this.sizes.length-1;
      while(level>0 && roll()<.67) level--;
      if(roll()<.08) level=Math.floor(roll()*this.sizes.length);
      const lo=this.sizes[level-1]||0, hi=this.sizes[level];
      const options=edges.filter(({p,q,id,width})=>
        q.i>=lo && q.i<hi && p.i<hi && width>=.45 && !open.has(id) &&
        adj[p.i].length<=2 && adj[q.i].length<=2);
      for(let k=0;k<18 && options.length;k++) {
        const [edge]=options.splice(Math.floor(roll()*options.length),1);
        const a=edge.p.i,b=edge.q.i;
        if(maze.search(adj,a,hi).d[b]<9) continue;
        adj[a].push(b);
        adj[b].push(a);
        let valid=true;
        for(let i=level;i<this.sizes.length;i++) {
          const size=this.sizes[i], start=this.goals[i-1]??this.start;
          const original=this.stats[i].length;
          const minimum=Math.min(original,Math.max(maze.minimumSteps(size),Math.ceil(.75*original)));
          if(maze.search(adj,start,size).d[this.goals[i]]<minimum) {
            valid=false;
            break;
          }
        }
        if(valid) {
          open.add(edge.id);
          return edge.id;
        }
        adj[a].pop();
        adj[b].pop();
      }
      return null;
    }
    expand(index,last=this.players[index].completed[this.first.length]) {
      this.map.trail=new Set(last);
      this.shortcuts.push(this.shortcut());
      this.map=maze.generate(this.field,this.map,new Set(this.goals),this.sizes);
      this.first.push(index);
      this.goals.push(this.map.goal);
      this.stats.push(this.map.stats);
      this.sizes.push(this.map.adj.length);
      this.views.clear();
      // In-flight steps are still valid. Replan after finishing the step.
      for(const p of this.players) p.queue=[];
    }
    passage(from,to) {
      const a=this.field.cells[from], b=this.field.cells[to];
      return a.sides.find(e=>e.p===b || e.q===b).id;
    }
    solutions(p) {
      // Legacy pioneers' original walks must stay intact for world replay.
      return p.completed.map(loopErased);
    }
    contribute(route) {
      for(let i=1;i<route.length;i++) {
        const id=this.passage(route[i-1],route[i]);
        this.traffic.set(id,(this.traffic.get(id)||0)+1);
        this.crossings++;
      }
    }
    returnTo(p,to) {
      if(!Number.isInteger(to) || to<0 || to>=this.size(p) ||
          to===p.trail.at(-1) || to===this.target(p)) return false;
      // A solid trail needs only a rewind. For a faint branch, trace it
      // back to the nearest junction on the solid trail, using only this
      // player's own passages. Keep the original route up to that junction.
      const solid=new Set(p.trail);
      const queue=[to], toward=new Map([[to,null]]);
      for(const id of queue) {
        if(solid.has(id)) {
          p.replay?.push(-1-to);
          p.trail.length=p.trail.indexOf(id)+1;
          for(let i=toward.get(id);i!=null;i=toward.get(i)) p.trail.push(i);
          for(const i of p.trail) p.seen.add(i);
          p.step=null;
          p.queue=[];
          p.wait=0;
          p.auto=false;
          return true;
        }
        for(const next of this.map.adj[id]) {
          if(toward.has(next) || !p.explored.has(this.passage(id,next))) continue;
          toward.set(next,id);
          queue.push(next);
        }
      }
      return false;
    }
    step(p,to) {
      const from=p.trail.at(-1);
      if(to>=this.size(p) || !this.map.adj[from].includes(to)) throw Error('Closed passage');
      // Even if the explorer restarts its search, keep the private marks.
      if(p.steps!=null) p.steps++;
      p.replay?.push(to);
      p.explored.add(this.passage(from,to));
      p.seen.add(to);
      extend(p.trail,to);
      if(to!==this.target(p)) return false;
      this.onGoal?.(p);
      return true;
    }
    efficiency(p) {
      if(!p.steps) return null;
      const best=maze.search(this.map.adj,p.trail[0],this.size(p)).d[this.target(p)];
      return Math.min(100,Math.round(100*best/p.steps));
    }
    move(p,to) {
      if(!this.step(p,to)) return;

      const discovered=p.completed.length===this.first.length;
      p.walks[p.completed.length]={efficiency:this.efficiency(p),passages:[...p.explored]};
      p.replay=[];
      this.contribute(p.trail);
      p.completed.push(p.trail);
      p.trail=[to];
      p.seen=new Set([to]);
      p.explored.clear();
      p.steps=0;
      p.queue=[];
      if(p.oneGoal) p.auto=false;
      if(discovered) this.expand(this.players.indexOf(p));
      return {level:p.completed.length,discovered};
    }
    save() {
      // The seed plus each pioneer's completed walk reproduce the generator's
      // choices. No Voronoi geometry or duplicate world snapshots are stored.
      return JSON.stringify({
        version:2,seed:this.seed,aspect:this.field.aspect,index:this.index,
        first:this.first,goals:this.goals,
        showTraffic:this.showTraffic,
        players:this.players.map(({trail,completed,oneGoal,mode,steps,walks,replay,seen,explored})=>({
          trail,completed,oneGoal,mode,steps,walks,replay,seen:[...seen],explored:[...explored]
        }))
      });
    }
    static load(data) {
      const {version,seed,aspect,index,players,first,goals,showTraffic}=JSON.parse(data);
      if(version!==2 || !Number.isInteger(seed) || !(aspect>=.58 && aspect<=2.5) ||
          !Number.isInteger(index) || !players[index] || goals.length!==first.length+1)
        throw Error('Invalid world');
      const world=new World(seed,aspect);
      world.index=index;
      world.players=players.map(({trail,completed,oneGoal,mode,steps,walks,replay,seen,explored})=>({
        ...newPlayer(world.start),trail,completed,oneGoal,walks:walks??[],replay:replay??[],steps:steps??(explored.length?null:0),explored:new Set(explored),
        mode:mode==='explore'?'explore':'solve',seen:new Set(seen??trail)
      }));
      for(const pioneer of first) world.expand(pioneer);
      if(world.goals.some((goal,i)=>goal!==goals[i])) throw Error('World changed');
      world.showTraffic=showTraffic!==false;
      for(const p of world.players) {
        if(p.completed.length>=goals.length) throw Error('Invalid level');
        let start=world.start;
        for(const [i,walk] of [...p.completed,p.trail].entries()) {
          if(walk[0]!==start || walk.some((id,k)=>!Number.isInteger(id)||id<0||id>=world.sizes[i]||
              (k>0 && !world.map.adj[walk[k-1]].includes(id))) ||
              (walk.at(-1)===goals[i])!==(i<p.completed.length)) throw Error('Invalid walk');
          start=goals[i];
        }
        // Rebuild gold from successful walks only. Old aggregate crossing
        // counts cannot tell us who explored a discarded branch.
        for(const route of world.solutions(p)) world.contribute(route);
        for(const id of p.explored) {
          if(!world.map.open.has(id) || world.field.edges[id].q.i>=world.size(p))
            throw Error('Invalid explored passage');
        }
        for(let i=1;i<p.trail.length;i++) p.explored.add(world.passage(p.trail[i-1],p.trail[i]));
        p.trail=loopErased(p.trail);
      }
      return world;
    }
  }
  return World;
})();
if(typeof module!=='undefined') module.exports=SharedWorld;
