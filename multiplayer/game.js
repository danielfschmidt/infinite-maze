'use strict';
const $=id=>document.getElementById(id);
const online=typeof Online!=='undefined' ? Online : null;
const canvas=$('map'),ctx=canvas.getContext('2d');
const {mix,dist}=Maze;
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
const ease=t=>t*t*(3-2*t);
const robotDemo=!online && new URLSearchParams(location.search).get('robot')==='1';
const storageKey='infinite-maze.local.v2';
const playerName=i=>{
  if(online) return game.players[i].name;
  let letters='';
  for(++i;i>0;i=Math.floor((i-1)/26)) letters=String.fromCharCode(65+(i-1)%26)+letters;
  return 'Player '+letters;
};
const tint=i=>Art.playerColor(online ? game.players[i].id : i+1,i===game.index);
const cells=()=>game.field.cells;
const autoModes=online?['explore']:['explore','solve'];
const playIcons=Object.fromEntries(autoModes.map(mode=>[mode,$(mode).innerHTML]));
const pauseIcon='<svg viewBox="0 0 20 20" aria-hidden="true"><path stroke-width="4" d="M6 4V16M14 4V16"/></svg><span>Pause</span>';
let game,maze,shape,player,current,transition,historyLayers;
let width,height,dpr,view,zoom=1,drag,keyboard=false;
const touches=new Map();
let pinch=null;
let held=null,lastKey=0,dirty=true,pendingKey=null,returnPreview=null;
let saveTimer,noticeTimer,keepOldSave=false;
let openingPulse,lastLight=0;
let portrait, reviewing=false;
function endExpansion() {
  const resumeWalk=transition?.resumeWalk;
  transition=null;
  fit();
  if(resumeWalk) walk.toggle(true);
}
reduced.addEventListener('change',()=>dirty=true);

function warn(text) {
  $('warning').hidden=!text;
  $('warning').textContent=text;
}
function save() {
  if(online || robotDemo) return;
  clearTimeout(saveTimer);
  saveTimer=null;
  if(keepOldSave) return;
  try {
    localStorage.setItem(storageKey,game.save());
    warn('');
  } catch {warn('Unable to save in this browser')}
}
function saveSoon() {
  if(online || robotDemo) return;
  saveTimer??=setTimeout(save,500);
}
function announce(text) {
  clearTimeout(noticeTimer);
  $('notice').textContent=text;
  noticeTimer=setTimeout(()=>$('notice').textContent='',2400);
}
function freshWorld() {
  const seed=crypto.getRandomValues(new Uint32Array(1))[0];
  return new SharedWorld(seed,clamp(width/height*.97,.58,2.5));
}
function loadWorld() {
  if(robotDemo) {
    // A reproducible fork, isolated from browser saves. The second explorer
    // knows the prefix it walked and one previous solution's shared wear.
    const demo=new SharedWorld(6,1.86),leader=demo.active;
    const path=demo.route(leader);
    for(const id of path) demo.move(leader,id);
    const robot=demo.add();
    for(const id of path.slice(0,47)) demo.move(robot,id);
    robot.mode='explore';
    return demo;
  }
  try {
    const data=localStorage.getItem(storageKey);
    if(data) return SharedWorld.load(data);
  } catch {
    keepOldSave=true;
    warn('Save unavailable. Playing unsaved.');
  }
  return freshWorld();
}
window.addEventListener('pagehide',save);
document.addEventListener('visibilitychange',()=>{
  if(document.hidden) {release(); save()}
});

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
// Keep a point in the maze under a screen position measured from the
// canvas centre. A pinch can move this position as well as change scale.
function zoomTo(level,anchor,offset) {
  if(transition) return;
  zoom=clamp(level,1,12);
  if(zoom===1) return fit();
  view.s=fitted(shape).s*zoom;
  view.x=anchor.x-offset.x/view.s;
  view.y=anchor.y-offset.y/view.s;
  constrain();zoomButtons();dirty=true;
}
function setZoom(factor,anchor=player) {
  preview(null);
  const offset=anchor===player?{x:0,y:0}:
    {x:(anchor.x-view.x)*view.s,y:(anchor.y-view.y)*view.s};
  zoomTo(zoom*factor,anchor,offset);
}
function constrain() {
  for(const [k,len,extent] of [['x',width,shape.w],['y',height,shape.h]]) {
    const margin=Math.max(0,extent*.55-len*.5/view.s);
    view[k]=clamp(view[k],shape[k]-margin,shape[k]+margin);
  }
}
function screenOffset(e) {
  const rect=canvas.getBoundingClientRect();
  return {x:e.clientX-rect.left-width/2,y:e.clientY-rect.top-height/2};
}
function world(e) {
  const offset=screenOffset(e);
  return {x:view.x+offset.x/view.s,y:view.y+offset.y/view.s};
}
function follow() {
  if(zoom<=1) return;
  for(const [k,len] of [['x',width],['y',height]]) {
    const r=len*.31/view.s;
    view[k]=clamp(view[k],player[k]-r,player[k]+r);
  }
  constrain();
}

// Menus stay live when another explorer reaches a goal.
let openMenu=null;
function menu(button=null) {
  if(openMenu) {
    $(openMenu.getAttribute('aria-controls')).hidden=true;
    openMenu.setAttribute('aria-expanded','false');
  }
  openMenu=button;
  if(!button) return;
  release();
  renderMenu();
  const panel=$(button.getAttribute('aria-controls'));
  panel.hidden=false;
  button.setAttribute('aria-expanded','true');
  panel.querySelector('.scroll')?.scrollTo(0,0);
  panel.querySelector('[aria-current]')?.scrollIntoView({block:'nearest'});
  panel.querySelector('button').focus({preventScroll:true});
}
for(const button of document.querySelectorAll('button[aria-controls]')) {
  button.onclick=()=>menu(openMenu===button?null:button);
  const panel=$(button.getAttribute('aria-controls'));
  panel.querySelector('.close').onclick=()=>{menu();button.focus()};
}
document.addEventListener('pointerdown',e=>{
  if(!e.target.closest('.panel,button[aria-controls]')) menu();
});
function item(tag,content) {
  const el=document.createElement(tag);
  el.textContent=content;
  return el;
}
function person(i,compact=false) {
  const p=game.players[i];
  const button=document.createElement(online?'span':'button');
  button.className='person';
  button.dataset.player=i;
  button.style.setProperty('--player',tint(i));
  if(i===game.index) button.setAttribute('aria-current','true');
  const dot=document.createElement('i');
  dot.className='dot';
  button.append(dot,playerName(i));
  if(p.auto) {
    const auto=item('span',p.mode==='explore'?'Exploring':'Solving');
    auto.className='run';
    button.append(auto);
  }
  if(!compact) button.append(item('small','Level '+(p.completed.length+1)));
  if(!online) button.onclick=()=>select(i);
  else if(!p.present) button.classList.add('away');
  return button;
}
function renderMenu() {
  if(!openMenu) return;
  const focused=document.activeElement.dataset.player;
  const players=game.players;
  if(openMenu===$('players')) {
    $('list').replaceChildren(...players.map((_,i)=>person(i)));
  } else if(openMenu===$('ladder')) {
    const n=game.first.length;
    $('summary').textContent=players.length+' player'+(players.length===1?'':'s')+' · '+n+' goal'+(n===1?'':'s')+' discovered';
    if(online) $('summary').textContent=players.filter(p=>p.present).length+' online · '+players.length+' on the ladder';
    const groups=game.goals.map(()=>document.createElement('div'));
    players.forEach((p,i)=>groups[p.completed.length].append(person(i,true)));
    const rows=groups.map((group,i)=>{
      const rung=document.createElement('div');
      rung.className='rung';
      const label=item('strong','Level '+(i+1));
      const first=game.first[i];
      label.append(item('small',first===undefined?'Unsolved':'First by '+playerName(first).slice(online?0:7)));
      rung.append(label,group);
      return rung;
    });
    $('rungs').replaceChildren(...rows.reverse());
  } else if(openMenu===$('stats')) {
    $('stats-rows').replaceChildren(...game.stats.map(({deadEnds,junctions,loops},i)=>{
      const row=document.createElement('tr');
      if(i===game.active.completed.length) row.setAttribute('aria-current','true');
      row.append(item('th',String(i+1).padStart(2,'0')));
      for(const value of [deadEnds,junctions,loops]) row.insertCell().textContent=value.toLocaleString();
      return row;
    }).reverse());
  } else {
    $('auto-title').textContent='Automatic play · '+playerName(game.index);
    $('once').checked=game.active.oneGoal;
    $('pause-all').disabled=!players.some(p=>p.auto);
  }
  if(focused!==undefined) $(openMenu.getAttribute('aria-controls')).querySelector('[data-player="'+focused+'"]')?.focus({preventScroll:true});
}
function refresh() {
  const p=game.active;
  document.documentElement.style.setProperty('--player',tint(game.index));
  $('number').textContent=String(game.map.generation).padStart(2,'0');
  $('name').textContent=playerName(game.index).slice(online?0:7);
  if(!online) $('players').setAttribute('aria-label',playerName(game.index)+', level '+(p.completed.length+1)+'. Switch or add players');
  const running=game.players.filter(other=>other!==p && other.auto);
  $('running').hidden=!running.length;
  const exploring=running.filter(other=>other.mode==='explore').length;
  const solving=running.length-exploring;
  $('running').textContent=[exploring && exploring+' exploring',solving && solving+' solving'].filter(Boolean).join(' · ');
  $('level').textContent='Level '+(p.completed.length+1);
  $('goal').textContent='Goal '+(p.completed.length+1);
  $('traffic').checked=game.showTraffic;
  for(const mode of autoModes) {
    const active=p.auto && p.mode===mode;
    const button=$(mode);
    button.innerHTML=active?pauseIcon:playIcons[mode];
    button.setAttribute('aria-pressed',active);
    button.title=(active?'Pause ':'')+'Auto-'+mode+' for '+playerName(game.index);
    button.setAttribute('aria-label',button.title);
  }
  renderMenu();
  dirty=true;
}
function buildMap() {
  const next=game.view(game.active);
  if(next===maze) return;
  maze=next;
  shape=Art.walls(game.field,maze);
  shape.open=maze.open;
}
function historyForActive() {
  historyLayers=Art.history(game.field,maze,game.solutions(game.active)).layers;
}
function select(i) {
  if(online && i!==game.index) return;
  walk.reset();
  menu();
  release();
  keyboard=false;
  if(!game.active.auto) game.active.step=null;
  game.index=i;
  portrait=null;
  game.onGoal=p=>{
    if(p===game.active) portrait=Journey.capture(game,p,shape);
  };
  openingPulse=null;
  buildMap();
  current=game.active.trail.at(-1);
  player=cells()[current];
  historyForActive();
  transition=null;
  fit();
  refresh();
  save();
  canvas.focus();
}
if(!online) {
  $('add').onclick=()=>{
    if(!game.active.auto) game.active.step=null;
    game.add();
    select(game.index);
  };
  $('once').onchange=()=>{
    game.active.oneGoal=$('once').checked;
    save();
  };
}
$('all-trails').onchange=()=>dirty=true;
$('traffic').onchange=()=>{
  game.showTraffic=$('traffic').checked;
  dirty=true;
  save();
};
$('openings').onchange=()=>dirty=true;
function setAuto(value,mode=game.active.mode) {
  if(value && !autoModes.includes(mode)) return;
  const p=game.active;
  release();
  keyboard=false;
  if(online && p.auto!==value) online.activity(value?'explore':'manual');
  p.auto=value;
  p.mode=mode;
  p.queue=[];
  p.step=null;
  p.wait=0;
  if(value && zoom>1) fit();
  refresh();
  saveSoon();
}
for(const mode of autoModes) $(mode).onclick=()=>{
  menu();
  setAuto(!game.active.auto || game.active.mode!==mode,mode);
};
if(!online) {
  $('pause-all').onclick=()=>{
    for(const p of game.players) if(p.auto) {
      p.auto=false;
      p.queue=[];
      p.step=null;
    }
    menu();
    refresh();
  };
  $('reset').onclick=()=>{menu();$('confirm').showModal()};
  $('confirm').onclose=()=>{
    if($('confirm').returnValue!=='new') return;
    $('confirm').returnValue='';
    keepOldSave=false;
    game=freshWorld();
    select(0);
    announce('New maze · Player A');
  };
}
function advance(p,i,now,pace) {
  const from=p.trail.at(-1);
  if(i>=game.size(p) || !game.map.adj[from].includes(i)) return;
  const duration=walk.active && p===game.active ? 620 : pace ?? (p.auto ? clamp(8200/p.routeLength,18,65) : drag ? 56 : 99);
  p.step={from:cells()[from],to:cells()[i],i,now,duration};
  dirty=true;
}
function position(p,now) {
  const step=p.step;
  if(!step) return cells()[p.trail.at(-1)];
  const t=clamp((now-step.now)/step.duration,0,1);
  return mix(step.from,step.to,p.auto || (online && p!==game.active)?t:ease(t));
}
function finish(p,result,now) {
  const name=playerName(game.players.indexOf(p));
  p.wait=now+1300;
  const edge=result.discovered ? game.field.edges[game.shortcuts.at(-1)] : null;
  if(p===game.active) {
    release();
    keyboard=false;
    const old=shape,from=view;
    buildMap();
    const resumeWalk=walk.active;
    if(resumeWalk) walk.toggle(false);
    const expand=()=>{
      reviewing=false;
      transition={old,from:resumeWalk?fitted(old):from,start:performance.now(),
        to:fitted(shape),origin:cells()[p.trail[0]],progress:0,resumeWalk};
      dirty=true;
    };
    zoom=1;
    zoomButtons();
    historyForActive();
    if(portrait?.level===result.level) {
      menu();
      reviewing=true;
      Journey.show(portrait,p.auto,expand);
      portrait=null;
    } else expand();
  } else if(result.discovered && edge && edge.q.i<game.size(game.active)) {
    // A discovery can open a local wall without moving the camera or
    // interrupting a drag in progress. The outer rim stays out of view.
    buildMap();
    announce(name+' opened a new passage here');
  } else {
    announce(name+' reached Goal '+result.level+(result.discovered?' · World expanded':''));
  }
  if(edge && edge.q.i<game.size(game.active)) {
    openingPulse={edge,start:performance.now()};
  }
  refresh();
  save();
}
function movePlayer(p,now) {
  if(!p.step) {
    let next=null;
    if(p.auto && now>=p.wait) {
      if(p.mode==='explore') {
        const vision=walk.active && walk.vision && p===game.active;
        const plan=vision?walk.vision.plan(game,p,true):game.explore(p);
        advance(p,plan.to,now+plan.delay,plan.duration);
        if(vision) p.step.plan=plan;
      } else {
        if(!p.queue.length) {
          p.queue=game.route(p);
          p.routeLength=p.queue.length;
        }
        next=p.queue.shift();
      }
    } else if(p===game.active && !p.auto) {
      if(drag && !drag.pending && !drag.pan && drag.target==null) next=steer(drag.p);
      else if((pendingKey??held)!=null && now>=lastKey) {
        next=keyboardMove(pendingKey??held);pendingKey=null;lastKey=now+128;
      }
    }
    if(next!=null) advance(p,next,now);
  }
  if(!p.step) return;
  dirty=true;
  while(p.step && now>=p.step.now+p.step.duration) {
    const {i,now:start,duration}=p.step;
    p.step=null;
    if(online) {online.move(i);break}
    const result=game.move(p,i);
    if(result) {finish(p,result,now);break}
    saveSoon();
    if(p.auto && p.queue.length) advance(p,p.queue.shift(),Math.max(start+duration,now-100));
  }
}
const walk=new Walk({
  robotDemo,
  robot:RobotVision,
  toggleExplorer(){menu();setAuto(!game.active.auto,'explore')},
  read() {
    if(!game || !maze) return;
    const p=game.active;
    const peers=[];
    const now=performance.now();
    game.players.forEach((other,i)=>{
      if(other===p || (online && !other.present) || other.trail.at(-1)>=maze.adj.length || other.step?.i>=maze.adj.length) return;
      peers.push({...position(other,now),color:tint(i)});
    });
    return {game,field:game.field,maze,shape,owner:p,id:p.trail.at(-1),trail:p.trail,explored:p.explored,
      auto:p.auto,position:position(p,now),step:p.step,color:tint(game.index),
      goal:cells()[game.target(p)],peers,traffic:game.showTraffic?game.traffic:null,crossings:game.crossings,
      layers:$('all-trails').checked?historyLayers:null,openings:$('openings').checked?
        game.shortcuts.map(id=>game.field.edges[id]):null};
  },
  move(i,now) {
    if(online) online.move(i);
    else {
      const result=game.move(game.active,i);
      if(result) finish(game.active,result,now);
      else saveSoon();
    }
    dirty=true;
  },
  takeOver() {if(game.active.auto||game.active.step) setAuto(false)},
  viewChanged(on) {if(online) online.activity(on?'3d':'map')},
  changeView() {
    menu();release();keyboard=false;
    if(!game.active.auto) game.active.step=null;
    dirty=true;
  },
  blocked:()=>reviewing || !game || !!openMenu || online?.blocked || !!transition || $('confirm')?.open
});

function tick(now) {
  if(online?.animate(now)) dirty=true;
  if(reviewing) {requestAnimationFrame(tick);return}
  if(!$('confirm')?.open) {
    if(transition) {
      const t=transition;
      t.progress=ease(clamp((now-t.start)/(reduced.matches?80:1300),0,1));
      view={...mix(t.from,t.to,t.progress),s:t.from.s+(t.to.s-t.from.s)*t.progress};
      if(t.progress>=1) endExpansion();
      dirty=true;
    } else if(online) {
      if(!online.blocked) movePlayer(game.active,now);
    } else {
      for(const p of game.players) {
        movePlayer(p,now);
        if(transition || reviewing) break;
      }
    }
  }
  if(reviewing) {requestAnimationFrame(tick);return}
  if(walk.update(now)) dirty=true;
  if(openingPulse) {
    if(now-openingPulse.start>=2900) openingPulse=null;
    dirty=true;
  }
  // The wash changes very slowly. Leave the canvas idle when it's hidden
  // or reduced motion is requested, and keep input at full frame rate.
  if(!walk.active && game.showTraffic && shape.wash?.lights.length && !reduced.matches &&
      !document.hidden && !$('confirm')?.open && now-lastLight>=100) {
    lastLight=now;
    dirty=true;
  }
  if(dirty) {
    current=game.active.trail.at(-1);
    player=position(game.active,now);
    if(!transition && (game.active.step || walk.active)) follow();
    if(walk.active) walk.draw();
    else draw(now);
    dirty=false;
  }
  requestAnimationFrame(tick);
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
  if(reviewing || online?.blocked || pinch) return;
  if(e.ctrlKey||e.metaKey||e.altKey||$('confirm')?.open) return;
  if(e.key==='Escape') {
    if(openMenu) {openMenu.focus();menu()}
    else {setAuto(false);fit()}
    return;
  }
  if(openMenu || e.target.tagName==='INPUT') return;
  if(!online && e.code==='Space' && e.target.tagName!=='BUTTON') {
    e.preventDefault();
    if(!e.repeat) setAuto(!game.active.auto);
    return;
  }
  if(walk.active||!Object.hasOwn(keys,e.key)||transition) return;
  e.preventDefault();
  if(e.repeat) return;
  preview(null);
  if(game.active.auto) setAuto(false);
  keyboard=true;pressed.add(keys[e.key]);held=direction();
  pendingKey=held;lastKey=performance.now()+(maze.adj[current].length>4?64:0);
  dirty=true;
});
window.addEventListener('keyup',e=>{
  if(!(e.key in keys)) return;
  pressed.delete(keys[e.key]);
  held=direction();dirty=true;
});
// Hit-test the same rounded strokes that are on screen. The maze moves
// cell by cell, so a tap between cells snaps to the closer visited one.
function trailTarget(at,kind) {
  const p=game.active;
  if(transition || !p.explored.size || shape.owner!==p) return null;
  const tolerance=clamp((kind==='touch'?12:6)/view.s,.14,.4);
  ctx.save();
  ctx.resetTransform();
  ctx.lineWidth=tolerance*2;
  ctx.lineCap=ctx.lineJoin='round';
  const hit=ctx.isPointInStroke(shape.personal,at.x,at.y) ||
    ctx.isPointInStroke(shape.solid,at.x,at.y);
  ctx.restore();
  if(!hit) return null;
  let nearest=null, distance=Infinity;
  for(const cell of game.field.nearby(at,1.5)) {
    if(cell.i==null || !cell.sides.some(edge=>p.explored.has(edge.id))) continue;
    const d=dist(cell,at);
    if(d<distance) {nearest=cell.i;distance=d}
  }
  return nearest===p.trail.at(-1)?null:nearest;
}
function preview(to,hover=false) {
  const hint=hover && to!=null?'Click to return':'Drag to move';
  const label=$('move-hint');
  if(label && label.textContent!==hint) label.textContent=hint;
  if(returnPreview!==to) {returnPreview=to;dirty=true}
}
function release(){
  walk.release();
  drag=held=pendingKey=null;
  touches.clear();
  pinch=null;
  pressed.clear();
  preview(null);
  canvas.style.cursor='';
}
window.addEventListener('blur',release);
function fingers() {
  const [a,b]=touches.values();
  return {
    center:{clientX:(a.clientX+b.clientX)/2,clientY:(a.clientY+b.clientY)/2},
    span:Math.max(1,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY))
  };
}
canvas.addEventListener('pointerdown',e=>{
  if(online?.blocked || transition || e.button!==0) return;
  const touch=e.pointerType==='touch';
  if(!e.isPrimary) {
    if(!touch || touches.size!==1) return;
    canvas.setPointerCapture(e.pointerId);
    touches.set(e.pointerId,e);
    const {center,span}=fingers();
    pinch={anchor:world(center),span,zoom};
    drag=null;
    game.active.step=null;
    preview(null);
    dirty=true;
    return;
  }
  if(game.active.auto) setAuto(false);
  release();canvas.focus();canvas.setPointerCapture(e.pointerId);
  if(touch) touches.set(e.pointerId,e);
  if(keyboard) {keyboard=false;dirty=true}
  const p=world(e);
  const target=trailTarget(p,e.pointerType);
  // The first touch might be the start of a pinch. Wait for an actual
  // drag or a completed tap before committing to a direction.
  drag={p,pan:zoom>1&&dist(player,p)>2.6,target,pending:touch,id:e.pointerId,x:e.clientX,y:e.clientY};
  if(target!=null) {
    // Defer the jump until release so a drag can still pan or steer.
    game.active.step=null;
    preview(target);
  } else if(!touch && !game.active.step && !drag.pan) {
    const i=steer(p);if(i!=null) advance(game.active,i,performance.now());
  }
});
function moved(e) {
  return Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>(e.pointerType==='touch'?9:5);
}
canvas.addEventListener('pointermove',e=>{
  if(online?.blocked || transition) return;
  if(touches.has(e.pointerId)) {
    touches.set(e.pointerId,e);
    if(pinch) {
      const {center,span}=fingers();
      zoomTo(pinch.zoom*span/pinch.span,pinch.anchor,screenOffset(center));
      return;
    }
  }
  if(!e.isPrimary || (e.pointerType==='touch' && !drag)) return;
  const p=world(e);
  if(!drag) {
    const target=trailTarget(p,e.pointerType);
    preview(target,true);
    canvas.style.cursor=target!=null?'pointer':zoom>1 && dist(p,player)>2.6?'grab':'crosshair';
    return;
  }
  if(drag.id!==e.pointerId) return;
  if(drag.pending || drag.target!=null) {
    if(!moved(e)) return;
    drag.pending=false;
    drag.target=null;
    preview(null);
  }
  canvas.style.cursor=drag.pan?'grabbing':'crosshair';
  if(drag.pan) {
    view.x+=drag.p.x-p.x;view.y+=drag.p.y-p.y;
    constrain();dirty=true;
  } else drag.p=p;
});
function endTouch(e) {
  // After a pinch, the remaining finger cannot steer or trigger a jump.
  if(touches.delete(e.pointerId)) pinch=null;
}
canvas.addEventListener('pointerup',e=>{
  endTouch(e);
  if(drag?.id!==e.pointerId) return;
  const to=drag.target;
  if(to!=null && !moved(e) && game.returnTo(game.active,to)) {
    online?.rewind(to);
    current=to;
    player=cells()[to];
    dirty=true;
    save();
  } else if(to==null && drag.pending && !drag.pan && !game.active.step) {
    const i=steer(world(e));
    if(i!=null) advance(game.active,i,performance.now());
  }
  drag=null;
  preview(null);
  canvas.style.cursor='';
});
canvas.addEventListener('pointerleave',()=>{if(!drag) preview(null)});
function cancelPointer(e) {
  endTouch(e);
  if(drag?.id===e.pointerId) {drag=null;preview(null)}
}
canvas.addEventListener('lostpointercapture',cancelPointer);
canvas.addEventListener('pointercancel',cancelPointer);
canvas.addEventListener('wheel',e=>{
  e.preventDefault();setZoom(Math.exp(-e.deltaY*.004),world(e));
},{passive:false});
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
function routePath(route,tip) {
  const path=new Path2D();
  const p=cells()[route[0]];
  path.moveTo(p.x,p.y);
  for(let j=1;j<route.length;j++) {
    const a=cells()[route[j]],b=cells()[route[j+1]]||tip;
    const q=mix(a,b);
    path.quadraticCurveTo(a.x,a.y,q.x,q.y);
  }
  path.lineTo(tip.x,tip.y);
  return path;
}

// Preserve the original six bands at 1, 2, 4, ... solutions.
const wearBands=6;
function passagePaths(open,ids,counts) {
  const paths=Array.from({length:counts?wearBands:1},()=>new Path2D());
  const joints=new Map();
  for(const id of ids) {
    if(!open.has(id)) continue;
    const {p,q}=game.field.edges[id];
    const mid=mix(p,q);
    const band=counts?Math.min(wearBands-1,Math.floor(Math.log2(counts.get(id)))):0;
    for(const point of [p,q]) {
      if(!joints.has(point)) joints.set(point,[]);
      joints.get(point).push({mid,band});
    }
  }
  // Round bends like the player's own trail. At forks the arms meet at
  // the cell centre, so the shading never implies a turn through a wall.
  for(const [point,arms] of joints) {
    const [a,b]=arms;
    if(arms.length===2 && a.band===b.band) {
      const path=paths[a.band];
      path.moveTo(a.mid.x,a.mid.y);
      path.quadraticCurveTo(point.x,point.y,b.mid.x,b.mid.y);
    } else for(const {mid,band} of arms) {
      paths[band].moveTo(mid.x,mid.y);
      paths[band].lineTo(point.x,point.y);
    }
  }
  return paths;
}

// Paint the shared floor once in world coordinates. Thin overlapping
// washes give the pigment a soft edge even on browsers without blur filters.
function floorWash(map) {
  const w=map.w+1,h=map.h+1,x=map.x-w/2,y=map.y-h/2;
  const scale=Math.min(48,2304/Math.max(w,h));
  const paper=document.createElement('canvas');
  paper.width=Math.ceil(w*scale);
  paper.height=Math.ceil(h*scale);
  const ink=paper.getContext('2d');
  ink.scale(scale,scale);
  ink.translate(-x,-y);
  ink.lineCap=ink.lineJoin='round';
  const paths=passagePaths(map.open,game.traffic.keys(),game.traffic);
  paths.forEach((path,i)=>{
    ink.strokeStyle='#daaa47';
    ink.globalAlpha=.023+.011*i;
    for(let j=0;j<10;j++) {
      ink.lineWidth=(.62+.037*i)*(.18+.08*j);
      ink.stroke(path);
    }
  });

  // Break up the even stroke with a translucent, mottled paper texture.
  // This local noise never consumes randomness from the maze or explorers.
  let seed;
  const noise=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  ink.globalCompositeOperation='destination-out';
  ink.globalAlpha=1;
  const lights=[];
  for(const id of game.traffic.keys()) {
    if(!map.open.has(id)) continue;
    seed=Math.imul(id+1,2654435761);
    const {p,q}=game.field.edges[id];
    const mid=mix(p,q);
    for(let i=0;i<5;i++) {
      const a=mid.x+noise()-.5,b=mid.y+noise()-.5;
      const blot=ink.createRadialGradient(a,b,0,a,b,.1+.36*noise());
      blot.addColorStop(0,'rgba(0,0,0,.38)');
      blot.addColorStop(1,'rgba(0,0,0,0)');
      ink.fillStyle=blot;
      ink.fillRect(a-.5,b-.5,1,1);
    }
    // Keep fine flecks inside the wash, stable across reloads and zooms.
    ink.globalCompositeOperation='source-atop';
    ink.fillStyle='rgba(147,99,24,.52)';
    ink.beginPath();
    for(let i=0;i<24;i++) {
      const a=mid.x+noise()-.5,b=mid.y+noise()-.5,r=.008+.023*noise();
      ink.moveTo(a+r,b);
      ink.arc(a,b,r,0,Math.PI*2);
    }
    ink.fill();
    ink.globalCompositeOperation='destination-out';
    if(noise()<.24) lights.push({...mid,phase:noise()*2*Math.PI,rate:.00042+noise()*.00056});
  }
  return {paper,x,y,w,h,lights};
}

function drawFloor(map,now) {
  if(map.crossings!==game.crossings) {
    map.wash=floorWash(map);
    map.crossings=game.crossings;
  }
  const {paper,x,y,w,h,lights}=map.wash;
  ctx.drawImage(paper,x,y,w,h);
  if(reduced.matches) return;
  // Stationary pools of light, with no direction of travel or hint to follow.
  const reachX=width/(2*view.s)+.32,reachY=height/(2*view.s)+.32;
  for(const light of lights) {
    if(Math.abs(light.x-view.x)>reachX || Math.abs(light.y-view.y)>reachY) continue;
    const t=.5+.5*Math.sin(light.phase+now*light.rate);
    if(t<.25) continue;
    const {x,y}=light,r=.16+.15*t;
    const glow=ctx.createRadialGradient(x,y,0,x,y,r);
    glow.addColorStop(0,'#fffef0');
    glow.addColorStop(.18,'rgba(255,253,225,.92)');
    glow.addColorStop(.54,'rgba(255,225,136,.42)');
    glow.addColorStop(1,'rgba(255,225,136,0)');
    ctx.globalAlpha=t*t*.88;
    ctx.fillStyle=glow;
    ctx.fillRect(x-r,y-r,2*r,2*r);
  }
  ctx.globalAlpha=1;
}
function drawTrails(map,now) {
  const p=game.active,color=tint(game.index);
  ctx.lineCap=ctx.lineJoin='round';
  if(game.showTraffic && game.crossings) drawFloor(map,now);
  if($('all-trails').checked) {
    ctx.lineWidth=.122;
    for(const layer of historyLayers) {
      ctx.globalAlpha=layer.opacity;
      ctx.strokeStyle=layer.color;
      ctx.stroke(layer.path);
    }
  }
  if(p.explored.size) {
    if(map.owner!==p || map.exploredSize!==p.explored.size) {
      map.personal=passagePaths(map.open,p.explored)[0];
      map.owner=p;
      map.exploredSize=p.explored.size;
    }
    ctx.globalAlpha=.34;
    ctx.strokeStyle=color;ctx.lineWidth=.14;
    ctx.stroke(map.personal);
  }
  ctx.globalAlpha=1;
  map.solid=routePath(p.trail,player);
  ctx.strokeStyle=color;ctx.lineWidth=.145;ctx.stroke(map.solid);
}
function markOpening(edge,r,opacity) {
  const at=mix(edge.p,edge.q);
  ctx.save();
  ctx.globalAlpha=opacity;
  Art.circle(ctx,at,r,'#008e782c');
  ctx.beginPath();ctx.arc(at.x,at.y,r,0,2*Math.PI);
  ctx.lineWidth=.09;ctx.strokeStyle='#008e78';ctx.stroke();
  ctx.restore();
}
function draw(now) {
  const p=game.active,color=tint(game.index);
  const goal=cells()[game.target(p)],t=transition;
  const radius=Math.max(.32,5/view.s);
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);
  ctx.translate(width/2,height/2);ctx.scale(view.s,view.s);ctx.translate(-view.x,-view.y);
  drawTrails(t?.old??shape,now);
  if(t) {
    paintWalls(t.old);
    ctx.save();
    const r=t.progress*(dist(t.origin,shape)+Math.hypot(shape.w,shape.h)*.53);
    ctx.beginPath();ctx.arc(t.origin.x,t.origin.y,r,0,Math.PI*2);ctx.clip();
    // Clear only old wall ink, then restore this player's traces beneath the new walls.
    ctx.fillStyle=Art.paper;ctx.fillRect(t.origin.x-r,t.origin.y-r,2*r,2*r);
    drawTrails(shape,now);
    paintWalls(shape);
    ctx.restore();
  } else paintWalls(shape);
  if($('openings').checked) {
    for(const id of game.shortcuts) if(maze.open.has(id))
      markOpening(game.field.edges[id],.35,.95);
  }
  if(openingPulse) {
    const f=clamp((now-openingPulse.start)/2900,0,1);
    markOpening(openingPulse.edge,reduced.matches?.5:.42+.52*Math.sin(f*3*Math.PI)**2,1-f*f);
  }
  if(keyboard && !p.step && !t) {
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.font='bold .46px Arial';
    for(const {dir,p:point,i} of exits()) if(i!==game.target(p)) {
      Art.circle(ctx,point,.285,Art.paper);
      ctx.fillStyle=color;ctx.fillText(glyphs[dir],point.x,point.y);
    }
  }
  if(!t || t.progress>.65) Art.target(ctx,goal,radius*1.16*(t?(t.progress-.65)/.35:1));
  // Fan out co-located markers so a new arrival cannot hide another player.
  const groups=new Map();
  game.players.forEach((other,i)=>{
    if(other===p || (online && !other.present) || other.trail.at(-1)>=maze.adj.length || other.step?.i>=maze.adj.length) return;
    const point=position(other,now);
    if(!groups.has(point)) groups.set(point,[]);
    groups.get(point).push(i);
  });
  for(const [point,indices] of groups) {
    const overlap=dist(point,player)<radius || point===goal;
    const spread=overlap?1.55:indices.length>1?.65:0;
    indices.forEach((i,k)=>{
      const angle=2*Math.PI*k/indices.length-Math.PI/4;
      const mark={x:point.x+radius*spread*Math.cos(angle),y:point.y+radius*spread*Math.sin(angle)};
      Art.circle(ctx,mark,radius*.83,Art.paper);
      Art.circle(ctx,mark,radius*.63,tint(i));
    });
  }
  if(returnPreview!=null && returnPreview!==current) {
    const point=cells()[returnPreview];
    Art.circle(ctx,point,radius*.85,Art.paper);
    ctx.beginPath();ctx.arc(point.x,point.y,radius*.65,0,2*Math.PI);
    ctx.lineWidth=radius*.28;ctx.strokeStyle=color;ctx.stroke();
  }
  Art.player(ctx,player,p.step?radius*.88:radius,color);
}
layout();
if(online) online.start();
else {
  game=loadWorld();
  select(game.index);
  requestAnimationFrame(tick);
}
window.addEventListener('resize',()=>{layout();if(transition) endExpansion()});
