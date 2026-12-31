'use strict';

// All geometry lives in world units. A typical passage is one unit wide.
const Maze = (() => {
  const dist = (a,b) => Math.hypot(a.x-b.x, a.y-b.y);
  const mix = (a,b,t=.5) => ({x:a.x+(b.x-a.x)*t, y:a.y+(b.y-a.y)*t});
  function random(seed) {
    return () => {
      let n = seed += 0x6d2b79f5;
      n = Math.imul(n ^ n>>>15, n|1);
      n ^= n + Math.imul(n ^ n>>>7, n|61);
      return ((n ^ n>>>14) >>> 0) / 4294967296;
    };
  }

  // Keep a collar of unused sites around the frontier. Old sites and their
  // Voronoi vertices stay fixed as the world grows past the edge of the map.
  class Field {
    constructor(seed, aspect) {
      this.aspect = aspect;
      this.roll = random(seed);
      this.bins = new Map();
      this.sites = [];
      this.cells = [];
      this.edges = [];
      this.vertices = new Map();
      this.phase = this.roll()*6;
    }
    nearby(p, range) {
      const out = [];
      for (let x=Math.floor(p.x-range); x<=p.x+range; x++)
        for (let y=Math.floor(p.y-range); y<=p.y+range; y++) {
          const group = this.bins.get(x+','+y);
          if (group) out.push(...group);
        }
      return out;
    }
    scatter(w,h) {
      const roll = this.roll;
      const fresh = [], slots=[];
      for(let x=-w;x<w;x++) for(let y=-h;y<h;y++) {
        if (Math.abs(x+.5)<this.w && Math.abs(y+.5)<this.h) continue;
        slots.push({x,y});
      }
      this.w=w; this.h=h;
      for(let t=0;t<21;t++) for (let k=slots.length-1;k>=0;k--) {
        const j=Math.floor(roll()*(k+1));
        const s=slots[j]; slots[j]=slots[k]; slots[k]=s;
        const p={x:s.x+roll(), y:s.y+roll()};
        if(this.nearby(p,.77).some(q=>dist(p,q)<.77)) continue;
        p.key=this.sites.length;
        this.sites.push(p); fresh.push(p);
        const bin=s.x+','+s.y;
        if(!this.bins.has(bin)) this.bins.set(bin,[]);
        this.bins.get(bin).push(p);
      }
      // Relax the packing slightly while retaining variations in spacing.
      for(const p of fresh) p.neighbors=this.nearby(p,2);
      for(let i=0;i<6;i++) for(const p of fresh) {
        let x=0,y=0;
        for(const q of p.neighbors) {
          const d=dist(p,q);
          if(d===0||d>1.08) continue;
          const f=.26*(1.08-d)/d;
          x+=(p.x-q.x)*f; y+=(p.y-q.y)*f;
        }
        p.x+=x; p.y+=y;
      }
      for(const p of fresh) delete p.neighbors;
      this.bins.clear();
      for(const p of this.sites){
        const bin=Math.floor(p.x)+','+Math.floor(p.y);
        if(!this.bins.has(bin)) this.bins.set(bin,[]);
        this.bins.get(bin).push(p);
      }
    }
    polygon(p) {
      // Clip against perpendicular bisectors. Each vertex records the site
      // on the far side of its incoming edge.
      let poly=[[-3,-3],[3,-3],[3,3],[-3,3]].map(([x,y])=>({x:x+p.x,y:y+p.y}));
      for(const q of this.nearby(p,3)) {
        if(q===p || dist(p,q)>3) continue;
        const x=q.x-p.x, y=q.y-p.y, c=(x*(p.x+q.x)+y*(p.y+q.y))*.5;
        const next=[];
        let a=poly.at(-1), u=x*a.x+y*a.y-c;
        for(const b of poly) {
          const v=x*b.x+y*b.y-c;
          if((u<0)!==(v<0)) next.push({...mix(a,b,u/(u-v)), across:u<0?b.across:q});
          if(v<=0) next.push(b);
          a=b; u=v;
        }
        poly=next;
      }
      return poly;
    }
    attach(p,poly) {
      const verts=poly.map((v,i)=>{
        const key=[p.key,v.across.key,poly[(i+1)%poly.length].across.key].sort((a,b)=>a-b).join('/');
        if(!this.vertices.has(key)) this.vertices.set(key,{x:v.x,y:v.y,id:this.vertices.size});
        return this.vertices.get(key);
      });
      poly.forEach(({across:q},i)=>{
        if(q.built) return;
        const a=verts[(i+poly.length-1)%poly.length], b=verts[i];
        const e={a,b,p,q,width:dist(a,b),id:this.edges.length};
        this.edges.push(e);
        (p.sides ??= []).push(e);
        (q.sides ??= []).push(e);
      });
      p.built=true;
    }
    grow(g) {
      const h=10.7+1.57*(g-1), w=10.7*this.aspect+Math.min(2.1,1.57*this.aspect**.55)*(g-1);
      this.scatter(Math.ceil(w)+9, Math.ceil(h)+9);
      const k=this.phase, candidates=new Map();
      // Cap the extra waviness in world units so the sampling collar
      // always extends beyond the visible edge, even after many solves.
      const ripple=Math.min(.11,5/Math.max(w,h));
      for (const p of this.sites) {
        if(p.built) continue;
        const {x,y}=p;
        const dx=x+.88*Math.sin(y*.49+k)+.53*Math.cos(.64*x+.38*y);
        const dy=y+.73*Math.cos(x*.42+k)+.45*Math.sin(.72*x-.32*y+k);
        if(((dx/w)**4+(dy/h)**4) > 1+ripple*Math.cos(x*.55-y*.65+k)) continue;
        candidates.set(p,this.polygon(p));
      }
      // The contour can enclose a detached pocket. Only admit polygons
      // connected by shared sides to the growing maze. The rest can join
      // on a later solve. Preserve site order and existing edge identities.
      const connected=new Set();
      if(!this.cells.length) {
        const center=[...candidates.keys()].reduce((a,b)=>a.x*a.x+a.y*a.y<b.x*b.x+b.y*b.y?a:b);
        connected.add(center);
      } else {
        for(const [p,poly] of candidates)
          if(poly.some(v=>v.across.built)) connected.add(p);
      }
      for(const p of connected) {
        for(const {across} of candidates.get(p))
          if(candidates.has(across)) connected.add(across);
      }
      for(const [p,poly] of candidates) if(connected.has(p)) {
        p.i=this.cells.length;
        this.cells.push(p);
        this.attach(p,poly);
      }
    }
  }

  function search(adj, start, size=adj.length) {
    const parent=new Int32Array(size).fill(-1), d=new Int32Array(size);
    const order=[start]; parent[start]=start;
    for(let k=0;k<order.length;k++) {
      const p=order[k];
      for(const q of adj[p]) if(q<size && parent[q]===-1) {
        parent[q]=p; d[q]=d[p]+1; order.push(q);
      }
    }
    return {parent,d,order};
  }
  function path(parent,end) {
    const route=[end];
    while(parent[end]!==end) route.push(end=parent[end]);
    return route.reverse();
  }

  function carve(field, prev, start, roll, permanent=false) {
    const {cells,edges}=field, n=cells.length, old=prev?.adj.length||0;
    const adj=Array.from({length:n},()=>[]), open=new Set();
    const join=e=>{
      const i=e.p.i, j=e.q.i;
      adj[i].push(j); adj[j].push(i); open.add(e.id);
    };
    // A multiplayer expansion carves only the new rim. Interior shortcuts
    // are checked against earlier levels separately before growing the field.
    const eligible=edges.filter(e=>e.q.built && (!permanent || e.q.i>=old));
    if(!prev) {
      // A winding depth-first trunk, periodically sprouting side branches.
      const stack=[start], seen=new Set(stack);
      while(stack.length) {
        const k=roll()<.065 ? Math.floor(roll()*stack.length) : stack.length-1;
        const i=stack[k], p=cells[i];
        let best=-1, choice, next;
        for(const e of p.sides) {
          const q=e.p===p ? e.q : e.p;
          if(!q.built||e.width<.38||seen.has(q.i)) continue;
          const score=roll() * Math.min(1,e.width/.62)**3;
          if(score>best) {choice=e; best=score; next=q.i}
        }
        if(choice) {join(choice); stack.push(next); seen.add(next)}
        else stack.splice(k,1);
      }
      if(seen.size<n) {
        const byWidth=eligible.slice().sort((a,b)=>b.width-a.width);
        while(seen.size<n) {
          const e=byWidth.find(e=>seen.has(e.p.i)!==seen.has(e.q.i));
          if(!e) throw Error('Disconnected sites');
          join(e); seen.add(e.p.i);seen.add(e.q.i);
        }
      }
    } else {
      // Retain most passages. Break more walls and close more passages near
      // the frontier so new growth weaves repeatedly across the old outline.
      const parent=Int32Array.from(cells,(_,i)=>i);
      function root(i) {
        while(parent[i]!==i) {parent[i]=parent[parent[i]]; i=parent[i]}
        return i;
      }
      if(permanent) {
        for(const id of prev.open) join(edges[id]);
        parent.fill(0,0,old);
      }
      const frontier=new Set();
      for(const {p,q} of eligible) if(p.i<old && q.i>=old) frontier.add(p.i);
      const pool=[];
      for(const e of eligible) {
        const a=e.p.i,b=e.q.i, was=prev.open.has(e.id);
        const border=frontier.has(a)||frontier.has(b);
        if(was && roll()>(border ? .19 : .039)) {
          join(e); parent[root(a)]=root(b);
        } else {
          const score=roll()+(e.width<.38?2:0)+.8*Math.max(0,.61-e.width)+(was ? .85 : 0)
            +(permanent && a<old ? .38 : 0)
            -(a<old && prev.adj[a].length===1 ? .08:0);
          pool.push({score,e});
        }
      }
      pool.sort((a,b)=>a.score-b.score);
      // Prefer long strands over stubby combs, then attach the remaining
      // components where a branching junction is actually needed.
      for(const limit of [2,3,4,Infinity]) for(const {e} of pool) {
        if(limit!==Infinity && e.width<.38) continue;
        if(adj[e.p.i].length>=limit || adj[e.q.i].length>=limit) continue;
        const i=root(e.p.i),j=root(e.q.i);
        if(i!==j) {join(e); parent[i]=j}
      }
    }
    // Only braid passages separated by a substantial detour. Opening two
    // neighboring cells that already meet round the corner adds little.
    let needed=permanent ? Math.ceil((n-old)/95) : Math.ceil(n/64)-(open.size-n+1);
    const mark=new Int32Array(n), depth=new Int32Array(n);
    for(let t=1;t<4*n && needed>0;t++) {
      const e=eligible[Math.floor(roll()*eligible.length)];
      const a=e.p.i,b=e.q.i;
      if(open.has(e.id)||e.width<.43||adj[a].length>2||adj[b].length>2) continue;
      const queue=[a]; mark[a]=t; depth[a]=0;
      for(let k=0;k<queue.length && mark[b]!==t;k++) {
        const i=queue[k]; if(depth[i]>=38) break;
        for(const j of adj[i]) if(mark[j]!==t) {
          mark[j]=t;depth[j]=depth[i]+1;queue.push(j);
        }
      }
      if(mark[b]===t && depth[b]>=9) {join(e);needed--}
    }
    return {adj,open};
  }

  function assess(field, graph, route, prev) {
    const {cells}=field, {adj}=graph, goal=cells[route.at(-1)];
    const old=prev?.adj.length||0, n=adj.length;
    let reused=0, reopened=0, crossings=0, inside=0, stem=0;
    if(prev) for(let k=1;k<route.length;k++) {
      const i=route[k];
      if((i<old)!==(route[k-1]<old)) crossings++;
      if(i>=old) continue;
      inside++;
      if(k<route.length-1 && prev.adj[i].length===1) reopened++;
      if(prev.trail.has(i)) reused++;
      if(k===stem+1 && i===prev.route[prev.route.length-1-k]) stem++;
    }
    // Measure actual false routes from the solution. A deep branch that
    // gets closer to the goal is a more convincing trap than a blind stub.
    const depth=new Int32Array(n), origin=new Int32Array(n).fill(-1);
    const queue=route.slice();
    for(const i of route) origin[i]=i;
    let traps=0, long=0, short=0, deepest=0;
    for(let k=0;k<queue.length;k++) {
      const a=queue[k];
      if(depth[a] && adj[a].length===1) {
        deepest=Math.max(deepest,depth[a]);
        if(depth[a]<=3) short++;
        if(depth[a]>=10) {
          long++;
          if(dist(cells[a],goal)+1.5 < dist(cells[origin[a]],goal)) traps++;
        }
      }
      for(const b of adj[a]) if(origin[b]===-1) {
        depth[b]=depth[a]+1; origin[b]=origin[a]; queue.push(b);
      }
    }
    const length=route.length-1, scale=Math.sqrt(n);
    // Don't let large trees with many leaves dominate the ranking.
    let score=Math.min(6,traps)*1.8 + Math.min(10,long)*.45
      + Math.min(45,deepest)*.08 + Math.min(6,short)*.5;
    if(prev) score+=Math.min(4,crossings)*2.5 + Math.min(1,(length-inside)/scale)*8
      + Math.min(4,reopened)*2 + Math.min(1,reused/scale)*9
      - (reopened===0?55:0) - (reused<6?40:0);
    if(!traps || !short) score-=30;
    return {score,length,short,long,deepest,traps,reused,reopened,crossings,inside,stem};
  }

  // Draw independent preferences for each leg. Distance is measured against
  // the whole map, so a short physical hop can demand a very long walk.
  function planLeg(field,prev) {
    const {cells,roll}=field;
    let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
    for(const {x,y} of cells) {
      x0=Math.min(x0,x);x1=Math.max(x1,x);
      y0=Math.min(y0,y);y1=Math.max(y1,y);
    }
    const w=x1-x0,h=y1-y0,diag=Math.hypot(w,h);
    const gap=.095+.68*roll();
    // Broad reversals are common. Occasionally favor steady progress instead.
    const sweep=roll()<.74;
    const opening=(roll()<.5?-1:1)*(.055+.09*roll());
    const recent=prev?[prev.start,...prev.recent.slice(0,3)]:[];
    return {w,h,diag,gap,sweep,opening,recent};
  }

  // Count only large reversals. A hundred small wiggles around individual
  // walls should not register as a return trip across the maze.
  function axisTravel(cells,route,axis,size) {
    let low=Infinity,high=-Infinity,turns=0,dir=0,extreme=cells[route[0]][axis];
    const threshold=.33*size;
    for(const i of route) {
      const x=cells[i][axis];
      low=Math.min(low,x);high=Math.max(high,x);
      if(!dir) {
        if(high-low>=threshold) {dir=x===high?1:-1;extreme=x}
      } else if((x-extreme)*dir>0) extreme=x;
      else if(Math.abs(x-extreme)>=threshold) {dir=-dir;turns++;extreme=x}
    }
    return {span:(high-low)/size,turns};
  }

  function movement(cells,route,plan) {
    const {diag,w,h}=plan, end=cells[route.at(-1)];
    const x=axisTravel(cells,route,'x',w), y=axisTravel(cells,route,'y',h);
    let nearest=Infinity,retreat=0;
    for(const i of route) {
      const d=dist(cells[i],end)/diag;
      retreat=Math.max(retreat,d-nearest);nearest=Math.min(nearest,d);
    }
    const gap=dist(cells[route[0]],end)/diag;
    const opening=gap-dist(cells[route[Math.floor(route.length*.1)]],end)/diag;
    const turns=x.turns+y.turns;
    let score=-Math.min(.32,Math.abs(plan.opening-opening))*115;
    if(plan.sweep) {
      score+=Math.min(4,turns)*6 + Math.min(.34,retreat)*65
        + Math.min(x.span,y.span)*23 + (x.span+y.span)*9;
    } else {
      score-=Math.min(.4,retreat)*46 + Math.min(5,turns)*2;
    }
    return {score,turns,retreat,opening,gap,spanX:x.span,spanY:y.span};
  }

  function minimumSteps(n) {
    return Math.max(76,Math.ceil(4.8*Math.sqrt(n)));
  }

  function countFeatures(adj) {
    let deadEnds=0, junctions=0, degreeSum=0;
    for(const exits of adj) {
      degreeSum+=exits.length;
      if(exits.length===1) deadEnds++;
      if(exits.length>=3) junctions++;
    }
    // Every passage is listed twice. In a connected maze, each passage
    // beyond a spanning tree contributes one independent loop.
    return {deadEnds,junctions,loops:degreeSum/2-adj.length+1};
  }

  // The field only appends cells and edges. Preserve opening order so
  // tied shortest paths resolve identically when revisiting a generation.
  function snapshot({adj,open,generation,start,goal,stats,route,recent}) {
    return {size:adj.length,passages:Uint32Array.from(open),generation,start,goal,stats,route,recent};
  }
  function restore(field,{size,passages,...metadata}) {
    const adj=Array.from({length:size},()=>[]);
    for(const id of passages) {
      const {p,q}=field.edges[id];
      adj[p.i].push(q.i);
      adj[q.i].push(p.i);
    }
    return {...metadata,adj,open:new Set(passages),trail:new Set(metadata.route)};
  }

  function generate(field,prev=null,reservedGoals=null,horizons=null) {
    const generation=(prev?.generation||0)+1;
    field.grow(generation);
    const {cells,roll}=field, n=cells.length;
    const plan=planLeg(field,prev);
    const start=prev?.goal ?? Math.floor(roll()*n);
    const floor=minimumSteps(n);
    let best;
    const trials=Math.max(6,Math.min(22,Math.ceil(22000/n)));
    // With fixed passages it may be impossible to reach the usual distance
    // from a central goal. Prefer the full floor, then the longest available
    // routes, rather than retrying forever on the same permanent interior.
    const permanent=!!(prev && horizons);
    const inner=permanent ? horizons[Math.floor((horizons.length-1)/2)] : 0;
    const aimInside=permanent && roll()<.4;
    for(let attempt=0;attempt<trials || !best;attempt++) {
      const graph=carve(field,prev,start,roll,permanent);
      const {order,d,parent}=search(graph.adj,start);
      if(order.length!==n) throw Error('Disconnected field');
      const fallback=permanent && !best && attempt===trials-1;
      const goals=[];
      for(const i of order) {
        if((d[i]<floor && !fallback) || plan.recent.includes(i) || reservedGoals?.has(i)) continue;
        const gap=dist(cells[i],cells[start])/plan.diag;
        if(gap<.055) continue;
        let rank=-Math.abs(gap-plan.gap)*190 + Math.min(1,d[i]/(floor*1.55))*24
          + (graph.adj[i].length===1?5:0)+roll()*5;
        if(permanent) {
          if(aimInside ? i<inner : i>=prev.adj.length) rank+=aimInside?150:65;
          if(d[i]<floor) rank-=1000+(floor-d[i])*14;
        }
        for(let k=0;k<plan.recent.length;k++) {
          const distance=dist(cells[i],cells[plan.recent[k]])/plan.diag;
          rank-=Math.max(0,(k===0 ? .29 : .14)-distance)*(k===0?220:85);
        }
        goals.push({i,rank});
      }
      goals.sort((a,b)=>b.rank-a.rank);
      // Keep several different corridors in contention, even when the top
      // ranked sites are all clustered along the same stretch of passage.
      const choices=[];
      for(const {i,rank} of goals) {
        if(choices.some(c=>dist(cells[i],cells[c.goal])<2.25)) continue;
        const route=path(parent,i);
        const motion=movement(cells,route,plan);
        let score=rank+motion.score;
        if(permanent) {
          let deep=0,core=0;
          for(const id of route) {
            if(id<inner) deep++;
            if(id<horizons[0]) core++;
          }
          score+=Math.min(1,deep/30)*90+Math.min(1,core/18)*48;
        }
        choices.push({goal:i,route,motion,score});
        if(choices.length===16) break;
      }
      choices.sort((a,b)=>b.score-a.score);
      for(const candidate of choices.slice(0,4)) {
        const {goal,route,motion,score}=candidate;
        const detail=assess(field,graph,route,prev);
        const stats={...detail,...motion,score:score+detail.score};
        if(permanent && detail.inside<12) stats.score-=500;
        if(!best||stats.score>best.stats.score)
          best={...graph,route,stats,generation,start,goal,recent:plan.recent,trail:new Set(route)};
      }
    }
    Object.assign(best.stats,countFeatures(best.adj));
    return best;
  }
  return {Field, generate, search, path, mix, dist, minimumSteps, countFeatures, snapshot, restore};
})();
if(typeof module!=='undefined') module.exports=Maze;
