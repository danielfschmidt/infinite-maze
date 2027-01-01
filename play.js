'use strict';
const $=id=>document.getElementById(id);
const canvas=$('map'), ctx=canvas.getContext('2d');
const {mix,dist}=Maze;
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const ease=t=>t*t*(3-2*t);
let field, maze, shape, current, player, trail, step, queue, transition, pauseUntil;
let layers=[], color=Art.blue, highlighted=0;
let width,height,dpr,view,zoom=1,drag,automatic=false,keyboard=false;
let held=null, lastKey=0,dirty=true,pendingKey=null;
const cells=()=>field.cells;
const playIcon=$('solve').innerHTML;
const pauseIcon='<svg viewBox="0 0 20 20"><path stroke-width="4" d="M6 4V16M14 4V16"/></svg><span>Pause</span>';

function layout() {
  width=canvas.clientWidth; height=canvas.clientHeight;
  dpr=Math.min(devicePixelRatio||1,3);
  canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);
  if(shape) fit();
}
function fitted(map) {
  const s=Math.min(width*.914/map.w,height*.932/map.h);
  return {x:map.x,y:map.y,s};
}
function fit() {
  zoom=1; view=fitted(shape);
  dirty=true; zoomButtons();
}
function zoomButtons() {
  $('minus').disabled=zoom<=1;
  $('plus').disabled=zoom>=12;
}
function setZoom(factor,anchor=player) {
  if(transition) return;
  const before=zoom;
  zoom=clamp(zoom*factor,1,12);
  if(zoom===1) return fit();
  if(anchor===player) {
    view.x=anchor.x;view.y=anchor.y;
  } else {
    view.x=anchor.x+(view.x-anchor.x)*before/zoom;
    view.y=anchor.y+(view.y-anchor.y)*before/zoom;
  }
  view.s=fitted(shape).s*zoom;
  constrain();zoomButtons();dirty=true;
}
function constrain() {
  for(const [k,len,extent] of [['x',width,shape.w],['y',height,shape.h]]) {
    const margin=Math.max(0,extent*.55-len*.5/view.s);
    view[k]=clamp(view[k],shape[k]-margin,shape[k]+margin);
  }
}
function world(e) {
  const rect=canvas.getBoundingClientRect();
  return {x:view.x+(e.clientX-rect.left-width/2)/view.s,y:view.y+(e.clientY-rect.top-height/2)/view.s};
}
function follow() {
  if(zoom<=1) return;
  for(const [k,len] of [['x',width],['y',height]]) {
    const r=len*.31/view.s;
    view[k]=clamp(view[k],player[k]-r,player[k]+r);
  }
  constrain();
}

const statsPanel=$('stats-panel');
const allTrails=$('all-trails');
const generations=[];
function highlight(generation=0) {
  if(highlighted===generation) return;
  generations[highlighted-1]?.key.setAttribute('aria-pressed','false');
  highlighted=generation;
  generations[highlighted-1]?.key.setAttribute('aria-pressed','true');
  const clear=$('clear-trace');
  clear.hidden=!generation;
  if(generation) {
    clear.style.setProperty('--trace',Art.traceColor(generation));
    clear.querySelector('span').textContent='Trail '+String(generation).padStart(2,'0');
  }
  dirty=true;
}
$('clear-trace').onclick=()=>highlight();
function showStats(show) {
  statsPanel.hidden=!show;
  $('stats').setAttribute('aria-expanded',String(show));
  if(show) {release();revealGeneration()}
  else if(statsPanel.contains(document.activeElement)) $('stats').focus();
}
$('stats').onclick=()=>showStats(statsPanel.hidden);
$('close-stats').onclick=()=>showStats(false);
document.querySelector('main').addEventListener('pointerdown',()=>showStats(false),true);

function revealGeneration() {
  if(!statsPanel.hidden) generations[maze.generation-1].row.scrollIntoView({block:'nearest'});
}
function updateTrailStyle() {
  highlight();
  color=allTrails.checked ? Art.traceColor(maze.generation) : Art.blue;
  document.documentElement.style.setProperty('--player',color);
  for(const entry of generations) entry.key.disabled=!allTrails.checked || entry.snapshot.generation>=maze.generation;
  $('trace-hint').hidden=!allTrails.checked || maze.generation===1;
  dirty=true;
}
allTrails.onchange=updateTrailStyle;
function updateHistory() {
  updateTrailStyle();
  $('number').textContent=String(maze.generation).padStart(2,'0');
  $('previous').disabled=maze.generation===1;
  $('next').disabled=maze.generation===generations.length;
  $('stats-rows').querySelector('[aria-current]')?.removeAttribute('aria-current');
  generations[maze.generation-1].row.setAttribute('aria-current','true');
  revealGeneration();
}
function recordGeneration() {
  const rows=$('stats-rows');
  if(maze.generation===1) {
    rows.replaceChildren();
    generations.length=0;
  }
  const number=String(maze.generation).padStart(2,'0');
  const {deadEnds,junctions,loops}=maze.stats;
  const row=document.createElement('tr');
  const label=document.createElement('th');
  label.scope='row';
  const key=document.createElement('button');
  const generation=maze.generation;
  key.className='trace-key';
  key.textContent=number;
  key.setAttribute('aria-pressed','false');
  key.setAttribute('aria-label','Highlight generation '+number+' trail');
  key.onclick=()=>{
    const selected=highlighted===generation ? 0 : generation;
    if(automatic) setAuto(false);
    highlight(selected);
    showStats(false);
  };
  row.style.setProperty('--trace',Art.traceColor(generation));
  label.append(key);
  row.append(label);
  for(const value of [deadEnds,junctions,loops]) row.insertCell().textContent=value.toLocaleString();
  rows.prepend(row);
  generations.push({snapshot:Maze.snapshot(maze),trail,row,key});
  updateHistory();
  if (typeof reportLevel === 'function') reportLevel();
}

function buildMap() {
  const past=generations.slice(0,maze.generation-1);
  const history=Art.history(field,maze,past.map(entry=>entry.completed));
  layers=history.layers;
  const protectedPassages=new Set(past.at(-1)?.snapshot.passages);
  for(const id of history.passages) protectedPassages.add(id);
  shape=Art.walls(field,maze,protectedPassages);
}

function loadGeneration(entry) {
  maze=Maze.restore(field,entry.snapshot);
  buildMap();
  // A finished maze is ready for a fresh solve. Unfinished walks resume
  // at the last cell reached, even if navigation interrupted an animation.
  if(entry.trail.at(-1)===maze.goal) entry.trail=[maze.start];
  trail=entry.trail;
  current=trail.at(-1);
  player=cells()[current];
  updateHistory();
}
function browse(delta) {
  const entry=generations[maze.generation-1+delta];
  if(!entry) return;
  setAuto(false);
  step=transition=null;
  pauseUntil=0;
  loadGeneration(entry);
  fit();
}
$('previous').onclick=()=>browse(-1);
$('next').onclick=()=>browse(1);

function reset(seed) {
  setAuto(false);release();
  highlight();
  const aspect=clamp(width/height*.97,.58,2.5);
  field=new Maze.Field(seed,aspect);
  maze=Maze.generate(field);
  buildMap();
  current=maze.start; player=cells()[current];
  step=drag=transition=held=null; pauseUntil=0; keyboard=false;
  trail=[current];queue=[];
  recordGeneration();
  fit();
}
function setAuto(value) {
  highlight();
  release();automatic=value;keyboard=false;queue=[];
  $('solve').innerHTML=value?pauseIcon:playIcon;
  if(value && zoom>1) fit();
  dirty=true;
}
function solve() {
  const {parent}=Maze.search(maze.adj,current);
  queue=Maze.path(parent,maze.goal).slice(1);
}
function advance(i,now) {
  if(!maze.adj[current].includes(i)) return;
  const duration=walk.active ? 620 : automatic ? clamp(8200/maze.route.length,18,65) : drag ? 56 : 99;
  step={from:cells()[current],to:cells()[i],i,now,duration};
}
function arrive(now) {
  current=step.i; player=step.to; step=null;
  if(trail.at(-2)===current) trail.pop();
  else trail.push(current);
  if(current!==maze.goal) return;
  release();queue=[];keyboard=false;
  transition={start:now,oldView:{...view},old:shape,origin:player};
}
function expand() {
  const previous=maze;
  previous.trail=new Set(trail);
  maze=Maze.generate(field,previous);
  buildMap();
  current=maze.start;trail=[current];
  recordGeneration();
}
function evolve(t) {
  // Keep a completed walk independent of the editable replay trail.
  generations[maze.generation-1].completed=trail.slice();
  // Replaying a solve must never advance the generator a second time.
  const unlocked=generations[maze.generation];
  if(unlocked) loadGeneration(unlocked);
  else expand();
  t.next=shape; t.endView=fitted(shape); t.start=performance.now();
  zoom=1;zoomButtons();
}
function animateChange(now) {
  const t=transition;
  if(!t.next) {
    if(now-t.start>(reduced.matches?150:720)) evolve(t);
    return;
  }
  const f=clamp((now-t.start)/(reduced.matches?100:1800),0,1);
  t.progress=ease(f);
  const v=mix(t.oldView,t.endView,t.progress);
  view={...v,s:t.oldView.s+(t.endView.s-t.oldView.s)*t.progress};
  if(f>=1) {
    transition=null;pauseUntil=now+1450;fit();
  }
}

// Mouse or touch steers through nearby connected passages only, never
// routing all the way to an arbitrary point on the other side of a wall.
function steer(p) {
  const options=[{i:current,first:null,d:0}], seen=new Set([current]);
  let score=dist(player,p)-.12, choice=null;
  for(const a of options) {
    if(a.d===4) break;
    for(const i of maze.adj[a.i]) if(!seen.has(i)) {
      seen.add(i);
      const b={i,first:a.first??i,d:a.d+1};
      options.push(b);
      const cost=dist(cells()[i],p)+.13*(b.d-1);
      if(cost<score) {score=cost;choice=b.first}
    }
  }
  return choice;
}
const keys={ArrowRight:0,ArrowDown:2,ArrowLeft:4,ArrowUp:6,d:0,s:2,a:4,w:6};
const glyphs=['→','↘','↓','↙','←','↖','↑','↗'];
// Assign distinct keys even where two exits point in similar directions.
// High-degree junctions also accept two-key diagonal directions.
function exits() {
  const a=maze.adj[current].map(i=>{
    const p=cells()[i];
    return {i,p,angle:Math.atan2(p.y-player.y,p.x-player.x)};
  });
  const dirs=a.length<=4?[0,2,4,6]:[0,1,2,3,4,5,6,7];
  let best=Infinity, assignment;
  function tryKey(k,used,total) {
    if(total>=best) return;
    if(k===a.length) {best=total;assignment=a.map(b=>b.dir);return}
    for(const d of dirs) if(!(used&(1<<d))) {
      a[k].dir=d;
      tryKey(k+1,used|(1<<d),total+1-Math.cos(a[k].angle-d*Math.PI/4));
    }
  }
  tryKey(0,0,0);
  a.forEach((b,i)=>b.dir=assignment[i]);
  return a;
}
const pressed=new Set();
function direction() {
  const dir=[...pressed].at(-1);
  if(pressed.size===2) {
    const other=[...pressed][0], delta=(dir-other+8)%8;
    if(delta===2||delta===6) return (dir+(delta===2?7:1))%8;
  }
  return dir;
}
function keyboardMove(d) {
  const list=exits();
  const exact=list.find(b=>b.dir===d);
  if(exact) return exact.i;
  const closest=list.sort((a,b)=>Math.cos(b.angle-d*Math.PI/4)-Math.cos(a.angle-d*Math.PI/4))[0];
  return Math.cos(closest.angle-d*Math.PI/4)>.46 ? closest.i : null;
}
window.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.metaKey||e.altKey) return;
  if(e.key==='Escape' && !statsPanel.hidden) {showStats(false);return}
  if(e.key==='Escape' && highlighted) {highlight();return}
  if(e.key==='Escape') {setAuto(false);fit();return}
  if(e.code==='Space' && e.target.tagName!=='BUTTON' && e.target!==allTrails) {
    e.preventDefault(); if(!e.repeat) setAuto(!automatic);return;
  }
  if(walk.active||!(e.key in keys)||transition) return;
  e.preventDefault();
  if(e.repeat) return;
  highlight();
  if(automatic) setAuto(false);
  keyboard=true; pressed.add(keys[e.key]); held=direction();
  pendingKey=held;lastKey=performance.now()+(maze.adj[current].length>4?64:0);
  dirty=true;
});
window.addEventListener('keyup',e=>{
  if(!(e.key in keys)) return;
  pressed.delete(keys[e.key]);
  held=direction();dirty=true;
});
function release(){walk.release();drag=held=pendingKey=null;pressed.clear()}
window.addEventListener('blur',release);
canvas.addEventListener('pointerdown',e=>{
  if(transition||e.button!==0) return;
  setAuto(false);release();canvas.focus();canvas.setPointerCapture(e.pointerId);
  const p=world(e);
  drag={p,pan:zoom>1&&dist(player,p)>2.6};
  if(!step && !drag.pan) {
    const i=steer(p);if(i!=null) advance(i,performance.now());
  }
});
canvas.addEventListener('pointermove',e=>{
  const p=world(e);
  canvas.style.cursor=zoom>1 && dist(p,player)>2.6 ? (drag?'grabbing':'grab') : 'crosshair';
  if(!drag) return;
  if(drag.pan) {
    view.x+=drag.p.x-p.x;view.y+=drag.p.y-p.y;
    constrain();dirty=true;
  } else drag.p=p;
});
canvas.addEventListener('lostpointercapture',()=>drag=null);
canvas.addEventListener('wheel',e=>{
  e.preventDefault();setZoom(Math.exp(-e.deltaY*.004),world(e));
},{passive:false});
$('solve').onclick=()=>setAuto(!automatic);
function newMaze() {reset(crypto.getRandomValues(new Uint32Array(1))[0])}
$('reset').onclick=newMaze;
$('fit').onclick=fit;
$('plus').onclick=()=>setZoom(1.55);
$('minus').onclick=()=>setZoom(1/1.55);

function paintWalls(map) {
  // Reuse the expensive curves while the marker moves. At high zoom draw
  // vectors directly so the maze stays sharp without a huge backing image.
  if(zoom>1 && !transition) {Art.paint(ctx,map);return}
  const ratio=fitted(map).s*Math.max(dpr,2);
  const w=map.w+1,h=map.h+1;
  if(map.ratio!==ratio) {
    const bitmap=document.createElement('canvas');
    bitmap.width=Math.ceil(w*ratio);bitmap.height=Math.ceil(h*ratio);
    const ink=bitmap.getContext('2d');
    ink.scale(ratio,ratio);ink.translate(w/2-map.x,h/2-map.y);
    Art.paint(ink,map);
    map.bitmap=bitmap;map.ratio=ratio;
  }
  ctx.drawImage(map.bitmap,map.x-w/2,map.y-h/2,map.bitmap.width/ratio,map.bitmap.height/ratio);
}
function strokeRoute(route,tip) {
  const p=cells()[route[0]];
  ctx.moveTo(p.x,p.y);
  for(let j=1;j<route.length;j++) {
    const a=cells()[route[j]],b=cells()[route[j+1]]||tip;
    const q=mix(a,b);
    ctx.quadraticCurveTo(a.x,a.y,q.x,q.y);
  }
  ctx.lineTo(tip.x,tip.y);
}
// Only the ink of an actual wall should interrupt a completed walk.
function drawHistory(progress=1) {
  if(!layers.length) return;
  ctx.save();
  ctx.lineCap=ctx.lineJoin='round';
  if(!allTrails.checked) {
    // Use the original centerline, without offsets from older shared walks.
    const previous=generations[maze.generation-2].completed;
    ctx.beginPath();
    strokeRoute(previous,cells()[previous.at(-1)]);
    ctx.strokeStyle='#285afa42';ctx.lineWidth=.115;ctx.stroke();
    ctx.restore();
    return;
  }
  ctx.lineWidth=.122;
  for(const layer of layers) {
    const before=Art.traceOpacity(layers.length-layer.generation);
    ctx.globalAlpha=highlighted ? .09 : before+(layer.opacity-before)*progress;
    ctx.strokeStyle=layer.color;
    ctx.stroke(layer.path);
  }
  const focus=layers[highlighted-1];
  if(focus) {
    ctx.globalAlpha=1;ctx.strokeStyle=focus.color;ctx.lineWidth=.155;
    ctx.stroke(focus.path);
  }
  ctx.restore();
}
function trace() {
  ctx.lineCap=ctx.lineJoin='round';
  ctx.beginPath();
  strokeRoute(trail,player);
  ctx.save();
  if(highlighted) ctx.globalAlpha*=.18;
  ctx.strokeStyle=color;ctx.lineWidth=allTrails.checked ? .155 : .145;ctx.stroke();
  ctx.restore();
}
function draw(now) {
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);
  ctx.translate(width/2,height/2);ctx.scale(view.s,view.s);ctx.translate(-view.x,-view.y);
  const goal=cells()[maze.goal], t=transition;
  const radius=Math.max(.31,5/view.s);
  if(t?.next) {
    const f=t.progress||0;
    const extent=dist(t.origin,shape)+Math.hypot(shape.w,shape.h)*.53;
    const r=f*extent;
    drawHistory(f);paintWalls(t.old);
    ctx.save();
    ctx.beginPath();ctx.arc(t.origin.x,t.origin.y,r,0,Math.PI*2);ctx.clip();
    ctx.fillStyle=Art.paper;ctx.fillRect(t.origin.x-r,t.origin.y-r,2*r,2*r);
    drawHistory(f);paintWalls(shape);
    ctx.restore();
    ctx.globalAlpha=.48+f*.52;trace();ctx.globalAlpha=1;
    if(f>.69) Art.target(ctx,goal,radius*1.16*(f-.69)/.31);
  } else {
    drawHistory();paintWalls(shape);trace();
    if(!t) Art.target(ctx,goal,radius*1.16);
    else {
      const progress=clamp((now-t.start)/720,0,1);
      ctx.globalAlpha=1-progress;
      ctx.beginPath();ctx.arc(player.x,player.y,.44+progress*1.52,0,2*Math.PI);
      ctx.strokeStyle=Art.orange;ctx.lineWidth=.11;ctx.stroke();ctx.globalAlpha=1;
    }
    if(keyboard && !step && !t) {
      ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.font='bold .46px Arial';
      for(const {dir,p,i} of exits()) if(i!==maze.goal) {
        Art.circle(ctx,p,.285,Art.paper);
        ctx.fillStyle=color;ctx.fillText(glyphs[dir],p.x,p.y);
      }
    }
  }
  Art.player(ctx,player,step?radius*.82:radius,color);
}
const walk=new Walk({
  read() {
    return {field,maze,shape,owner:trail,id:current,trail,color,goal:cells()[maze.goal],peers:[],
      step,position:player,auto:automatic,style:highlighted,
      layers:allTrails.checked ? layers.map(layer=>({...layer,
        opacity:highlighted ? (highlighted===layer.generation?1:.09) : layer.opacity})) : null};
  },
  move(i,now) {
    step={i,to:cells()[i]};
    arrive(now);
    follow();dirty=true;
  },
  takeOver() {
    if(automatic) setAuto(false);
    highlight();
    step=null;player=cells()[current];
  },
  changeView() {
    showStats(false);release();keyboard=false;
    if(!automatic) {step=null;player=cells()[current]}
    dirty=true;
  },
  blocked:()=>!!transition || !statsPanel.hidden
});
function tick(now) {
  if(transition) {animateChange(now);dirty=true}
  else {
    if(!step) {
      let next=null;
      if(automatic && now>=pauseUntil) {
        if(!queue.length) solve();
        next=queue.shift();
      } else if(drag && !drag.pan) next=steer(drag.p);
      else if((pendingKey??held)!=null && now>=lastKey) {
        next=keyboardMove(pendingKey??held);pendingKey=null;lastKey=now+128;
      }
      if(next!=null) advance(next,now);
    }
    if(step) {
      // Carry unused frame time into the next edge for a steady solver speed.
      while(step && now>=step.now+step.duration) {
        const end=step.now+step.duration;
        arrive(now);
        if(automatic && queue.length && !transition) advance(queue.shift(),Math.max(end,now-100));
      }
      if(step) {
        const f=clamp((now-step.now)/step.duration,0,1);
        player=mix(step.from,step.to,automatic?f:ease(f));
      }
      follow();dirty=true;
    }
  }
  if(walk.update(now)) dirty=true;
  if(dirty) {
    if(walk.active) walk.draw();
    else draw(now);
    dirty=false;
  }
  requestAnimationFrame(tick);
}
layout();newMaze();
window.addEventListener('resize',layout);
requestAnimationFrame(tick);
