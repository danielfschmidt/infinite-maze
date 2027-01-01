'use strict';
const Art = (() => {
  const {mix,dist}=Maze;
  const ink='#232420', blue='#285afa', orange='#ff5b1a', paper='#faf9f5';
  // Keep the warm orange of the goal apart from the trail palette.
  const palette=[blue,'#d62685','#008e78','#813bf0','#ca3345','#0384bb','#619307'];
  function traceColor(generation) {
    if(generation<=palette.length) return palette[generation-1];
    const h=78+((generation-palette.length)*137.507764)%284;
    return hueColor(h);
  }
  // Blue means "you" on each device. Keep other dots stable by player ID
  // and skip the blue range when generating more colours for a large ladder.
  function playerColor(id,self) {
    if(self) return blue;
    if(id<palette.length) return palette[id];
    const h=78+((id-palette.length+1)*137.507764)%222;
    return hueColor(h<196?h:h+60);
  }
  function hueColor(h) {
    return 'hsl('+h.toFixed(3)+' 80% '+(h<196?33:h<307?53:46)+'%)';
  }
  function traceOpacity(age) {
    return age===0 ? 1 : .16+.48*Math.pow(.73,age-1);
  }

  // Group completed walks by passage. Using the same normal for both
  // directions keeps their colors apart even when a walk doubles back.
  function history(field,maze,walks) {
    const passages=new Map(), cells=field.cells;
    const tracks=walks.map((walk,index)=>{
      const steps=[];
      for(let k=1;k<walk.length;k++) {
        const from=cells[walk[k-1]], to=cells[walk[k]];
        const edge=from.sides.find(e=>e.p===to||e.q===to);
        let shared=passages.get(edge.id);
        if(!shared) {
          shared={from,to,users:[],open:maze.open.has(edge.id)};
          passages.set(edge.id,shared);
        }
        if(shared.users.at(-1)!==index) shared.users.push(index);
        steps.push({from,to,shared,lane:shared.users.length-1});
      }
      return steps;
    });
    const layers=tracks.map((steps,index)=>{
      const path=new Path2D();
      let dx=0,dy=0;
      path.moveTo(steps[0].from.x,steps[0].from.y);
      for(const {from,to,shared,lane} of steps) {
        const count=shared.users.length;
        // Converge at closed walls so each color meets the actual barrier.
        const spacing=shared.open ? Math.min(.145,.30/Math.max(1,count-1)) : 0;
        const offset=(lane-(count-1)/2)*spacing/dist(from,to);
        const x=(shared.from.y-shared.to.y)*offset, y=(shared.to.x-shared.from.x)*offset;
        const center=mix(from,to);
        path.quadraticCurveTo(from.x+(dx+x)/2,from.y+(dy+y)/2,center.x+x,center.y+y);
        dx=x;dy=y;
      }
      const end=steps.at(-1).to;
      path.lineTo(end.x,end.y);
      return {path,generation:index+1,color:traceColor(index+1),opacity:traceOpacity(walks.length-index)};
    });
    return {layers,passages:passages.keys()};
  }
  function walls(field,maze,previousPassages=[]) {
    const graph=new Map(), middle=new Map();
    // Routes pass through the midpoint between neighboring sites. Keep
    // every newly closed wall anchored there, even if it is a short spur.
    const closures=new Set();
    for(const id of previousPassages) if(!maze.open.has(id)) closures.add(id);
    const add=(a,b)=>{
      if(!graph.has(a)) graph.set(a,new Set());
      graph.get(a).add(b);
    };
    for(const {id,a,b,p,q} of field.edges) {
      // Edges are appended when their first cell joins the field.
      if(p.i>=maze.adj.length) break;
      if(maze.open.has(id)) continue;
      add(a,b); add(b,a);
      if(!middle.has(a)) middle.set(a,new Map());
      if(!middle.has(b)) middle.set(b,new Map());
      const center=mix(p,q);
      center.closed=closures.has(id);
      middle.get(a).set(b,center);middle.get(b).set(a,center);
    }
    // Remove tiny protrusions at junctions and soften uninterrupted runs
    // of wall. The joins stay fixed and every arc stays inside its corner.
    for(const [a,neighbors] of graph) if(neighbors.size===1) {
      const b=neighbors.values().next().value;
      if(dist(a,b)<.86 && graph.get(b).size===3 && !middle.get(a).get(b).closed) {
        graph.get(b).delete(a); graph.delete(a);
      }
    }
    const smooth=new Map();
    for(const [p,neighbors] of graph) {
      const [a,b]=neighbors;
      const center=middle.get(p);
      if(neighbors.size===1) smooth.set(p,mix(center.get(a),p,.28));
      else if(neighbors.size===2) smooth.set(p,mix(p,mix(center.get(a),center.get(b)),.63));
      else smooth.set(p,p);
    }
    const path=new Path2D(), fillets=new Path2D();
    let x1=Infinity,x2=-Infinity,y1=Infinity,y2=-Infinity;
    for(const [p,neighbors] of graph) {
      const v=smooth.get(p);
      x1=Math.min(v.x,x1);x2=Math.max(v.x,x2);y1=Math.min(v.y,y1);y2=Math.max(v.y,y2);
      const ends=Array.from(neighbors,q=>{
        const center=middle.get(p).get(q);
        return center.closed ? center : mix(v,smooth.get(q));
      });
      if(ends.length===2) {
        const [a,b]=ends;
        path.moveTo(a.x,a.y); path.quadraticCurveTo(v.x,v.y,b.x,b.y);
      } else if(ends.length===3) {
        ends.sort((a,b)=>Math.atan2(a.y-v.y,a.x-v.x)-Math.atan2(b.y-v.y,b.x-v.x));
        for(let k=0;k<3;k++) {
          const a=ends[k], b=ends[(k+1)%3];
          const u=mix(v,a,.76), z=mix(v,b,.76);
          path.moveTo(a.x,a.y);path.lineTo(u.x,u.y);
          path.quadraticCurveTo(v.x,v.y,z.x,z.y);path.lineTo(b.x,b.y);
          fillets.moveTo(a.x,a.y);fillets.lineTo(u.x,u.y);
          fillets.quadraticCurveTo(v.x,v.y,z.x,z.y);fillets.lineTo(v.x,v.y);fillets.closePath();
        }
      } else for(const a of ends) {
        path.moveTo(v.x,v.y); path.lineTo(a.x,a.y);
      }
    }
    return {path,fillets,x:(x1+x2)/2,y:(y1+y2)/2,w:x2-x1,h:y2-y1};
  }
  function line(ctx,from,to,color,width) {
    ctx.strokeStyle=color; ctx.lineWidth=width;ctx.beginPath();
    ctx.moveTo(from.x,from.y);ctx.lineTo(to.x,to.y);ctx.stroke();
  }
  function circle(ctx,p,r,color) {
    ctx.fillStyle=color;ctx.beginPath();ctx.arc(p.x,p.y,r,0,2*Math.PI);ctx.fill();
  }
  function player(ctx,p,r=.34,color=blue) {
    ctx.save();ctx.globalAlpha*=.16;circle(ctx,p,r*1.57,color);ctx.restore();
    circle(ctx,p,r*1.18,paper);circle(ctx,p,r,color);
  }
  function target(ctx,p,r=.39) {
    circle(ctx,p,r*1.46,'#ff5b1a26');circle(ctx,p,r*1.13,paper);
    circle(ctx,p,r,orange);circle(ctx,p,r*.68,paper);circle(ctx,p,r*.42,orange);
  }
  function paint(ctx,shape) {
    ctx.lineCap=ctx.lineJoin='round';ctx.strokeStyle=ink;ctx.lineWidth= .18;
    ctx.fillStyle=ink;ctx.fill(shape.fillets);ctx.stroke(shape.path);
  }
  return {walls,paint,line,circle,player,target,ink,blue,paper,playerColor,traceColor,traceOpacity,history};
})();
