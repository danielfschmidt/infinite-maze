'use strict';

// Slide a circular walker along the same round-ended walls used by the
// renderer. A small substep cannot jump a wall, even at a narrow corner.
function walkStep(field,maze,id,pos,dx,dy) {
  const next={x:pos.x+dx,y:pos.y+dy};
  const cell=field.cells[id];
  const walls=new Set(cell.sides);
  for(const i of maze.adj[id]) for(const edge of field.cells[i].sides) walls.add(edge);
  for(let k=0;k<3;k++) for(const {a,b,width,id} of walls) {
    if(maze.open.has(id)) continue;
    const t=Math.max(0,Math.min(1,((next.x-a.x)*(b.x-a.x)+(next.y-a.y)*(b.y-a.y))/(width*width)));
    const x=next.x-a.x-(b.x-a.x)*t,y=next.y-a.y-(b.y-a.y)*t,d=Math.hypot(x,y);
    if(d<.119 && d>0) {
      next.x+=x*(.119/d-1);next.y+=y*(.119/d-1);
    }
  }
  let nearest=cell;
  for(const {p,q} of cell.sides) {
    const other=p===cell?q:p;
    if(Math.hypot(next.x-other.x,next.y-other.y)<Math.hypot(next.x-nearest.x,next.y-nearest.y)) nearest=other;
  }
  if(nearest!==cell && !maze.adj[id].includes(nearest.i)) return {pos,id};
  return {pos:next,id:nearest.i};
}

function Walk({read,move,takeOver,changeView,viewChanged,blocked,robot,robotDemo,toggleExplorer}) {
  const garden=!robot && new URLSearchParams(location.search).get('garden')==='1';
  const main=document.querySelector('main'),footer=document.querySelector('footer');
  const panel=document.createElement('div');
  panel.id='walk';panel.hidden=true;
  panel.innerHTML=`
    <canvas id="world" tabindex="0" aria-label="3D maze. Up to walk forward, down to back up, left and right to turn. WASD to move, drag or Q and E to turn, F to look down, M for map."></canvas>
    <canvas id="bearing" aria-hidden="true"></canvas>
    <button id="inset" title="Return to map (M)" aria-label="Return to map"><canvas aria-hidden="true"></canvas></button>
    <button id="tracks" title="Look down (F)" aria-label="Look down" aria-pressed="false">
      <svg viewBox="0 0 24 24"><path d="M2 9Q12 -2 22 9Q12 20 2 9ZM8 18l4 4 4-4"/><circle cx="12" cy="9" r="2.5"/></svg>
    </button>
    <button id="wide" title="Hide controls (H)" aria-label="Hide controls" aria-pressed="false">
      <svg viewBox="0 0 24 24"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg>
    </button>
    <div id="stick"><i></i></div>`;
  panel.classList.toggle('garden',garden);
  main.prepend(panel);
  const views=document.createElement('div');
  views.id='views';views.setAttribute('role','group');views.setAttribute('aria-label','Maze view');
  views.innerHTML=`
    <button title="Map (M)" aria-pressed="true"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16m6-14v16"/></svg>Map</button>
    <button title="Walk in 3D (V)" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5m-9 5v10"/></svg>3D Walk</button>`;
  footer.querySelector('.zoom').before(views);
  const [mapButton,walkButton]=views.children;
  const hints=document.createElement('div');
  hints.id='walk-hints';
  hints.innerHTML='<span><kbd>↑</kbd> Walk</span><span><kbd>←</kbd><kbd>→</kbd> or drag to turn</span><span><kbd>↓</kbd> Back up</span><span><kbd>F</kbd> Look down</span>';
  views.before(hints);
  const world=$('world'),inset=$('inset'),stick=$('stick'),tracks=$('tracks');
  const keys=new Set(),memories=new WeakMap();
  const limit=(x,l,h)=>Math.max(l,Math.min(x,h));
  const angle=(p,q)=>Math.atan2(q.y-p.y,q.x-p.x);
  const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
  const restingPitch=garden?-.105:-.166;
  let render,active=false,pos,yaw,pitch=restingPitch,lookingDown=false,owner,level,id;
  let joyX=0,joyY=0,thumb,drag,prevTime,dirty=true,stride=0,revision=0,signature;
  let memory,previous,autoCamera=false,lastDraw=0;
  let panTap=0;
  const vision=robot?robot(panel,toggleExplorer):null;
  let startWalking=robotDemo||location.hash==='#walk';
  function release() {
    keys.clear();thumb=drag=null;joyX=joyY=0;panTap=0;
    stick.firstChild.style.transform='';
    world.style.cursor='';
  }
  function reset() {
    owner=null;vision?.reset();release();
  }
  function locate(s) {
    const cell=s.field.cells[s.id];
    const same=owner===s.owner && level===s.maze.generation;
    if(same && id===s.id) return;
    if(same && autoCamera && s.auto) {
      const edge=cell.sides.find(e=>e.p.i===id||e.q.i===id);
      if(edge) memory.edges.add(edge.id);
      record(cell);
      id=s.id;pos=previous=cell;revision++;
      return;
    }
    id=s.id;pos=cell;level=s.maze.generation;owner=s.owner;
    memory=memories.get(owner);
    if(memory?.level!==level) {
      memory={level,lines:[],edges:new Set()};
      memories.set(owner,memory);
    }
    // Face an open corridor, preferring an unwalked continuation.
    const options=s.maze.adj[id].filter(i=>i!==s.trail.at(-2));
    const exit=options.find(i=>s.maze.adj[i].length>1)??options[0]??s.maze.adj[id][0];
    yaw=angle(pos,s.field.cells[exit]);
    // Frame the demo fork before a choice is made, without running the explorer.
    if(robotDemo && !same && options.length===2){
      const other=options.find(i=>i!==exit);
      yaw+=wrap(angle(pos,s.field.cells[other])-yaw)/2;
    }
    memory.lines.push([pos]);
    previous=pos;stride=0;revision++;dirty=true;
  }
  function immersive(on){
    const button=$('wide'),action=on?'Show controls':'Hide controls';
    document.body.classList.toggle('immersive',on);
    button.setAttribute('aria-pressed',on);
    button.setAttribute('aria-label',action);
    button.title=action+' (H)';
    button.querySelector('path').setAttribute('d',on?
      'M4 9h5V4M15 4v5h5M20 15h-5v5M9 20v-5H4':'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5');
    dirty=true;
  }
  $('wide').onclick=()=>immersive(!document.body.classList.contains('immersive'));
  function toggle(on) {
    if(active===on || !read()) return;
    if(on && !render) {
      try {render=WalkRenderer(world,garden)}
      catch(error) {
        console.error(error);
        walkButton.disabled=true;
        walkButton.title='3D Walk needs WebGL 2';
        const notice=document.createElement('div');
        notice.className='walk-error';notice.setAttribute('role','alert');
        notice.textContent='3D Walk needs WebGL 2. You can still play on the map.';
        main.append(notice);setTimeout(()=>notice.remove(),5000);return;
      }
    }
    if(!on) immersive(false);
    changeView();
    release();active=on;dirty=true;prevTime=0;
    document.body.classList.toggle('walking',on);
    viewChanged?.(on);
    panel.hidden=!on;
    $('map').inert=on;
    mapButton.setAttribute('aria-pressed',!on);walkButton.setAttribute('aria-pressed',on);
    (on?world:$('map')).focus({preventScroll:true});
  }
  mapButton.onclick=inset.onclick=()=>toggle(false);
  walkButton.onclick=()=>toggle(true);
  function lookDown(value) {
    lookingDown=value;
    tracks.setAttribute('aria-pressed',value);
    pitch=value?-Math.PI/2:restingPitch;
    dirty=true;
  }
  tracks.onclick=()=>lookDown(!lookingDown);
  world.addEventListener('webglcontextlost',e=>{
    e.preventDefault();render=null;toggle(false);
  });
  window.addEventListener('blur',release);
  window.addEventListener('keydown',e=>{
    if(e.metaKey||e.ctrlKey||e.altKey||e.target.tagName==='INPUT'||blocked()) return;
    const k=e.key.toLowerCase();
    if(k==='v'||k==='m'||(active&&k==='escape')) {
      if(!e.repeat) toggle(k==='escape'?false:!active);
    } else if(active && k==='h') {
      if(!e.repeat) $('wide').click();
    } else if(active && k==='f') {
      if(!e.repeat) lookDown(!lookingDown);
    } else if(active && ['w','a','s','d','q','e','arrowup','arrowdown','arrowright','arrowleft'].includes(k)) {
      if(!e.repeat && !keys.has(k)) {
        takeOver();
        keys.add(k);
        if(k==='arrowleft'||k==='arrowright'){
          // Guarantee a small nudge for very short taps, even at low frame rates.
          panTap=.07*(Number(keys.has('arrowright'))-Number(keys.has('arrowleft')));
        }
      }
    } else return;
    e.preventDefault();e.stopImmediatePropagation();
  },true);
  window.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
  world.onpointerdown=e=>{
    if(e.button!==0 || drag || blocked()) return;
    takeOver();world.focus();world.setPointerCapture(e.pointerId);
    drag=e;world.style.cursor='grabbing';
  };
  world.onpointermove=e=>{
    if(e.pointerId!==drag?.pointerId) return;
    panTap=0;
    yaw-=(e.clientX-drag.clientX)*.006;
    pitch=limit(pitch+(e.clientY-drag.clientY)*.005,-1.48,.68);
    lookingDown=pitch<-.7;tracks.setAttribute('aria-pressed',lookingDown);
    drag=e;dirty=true;
  };
  world.onlostpointercapture=e=>{if(drag?.pointerId===e.pointerId){drag=null;world.style.cursor=''}};
  function steer(e) {
    if(e.pointerId!==thumb) return;
    const box=stick.getBoundingClientRect();
    const u=e.clientX-box.left-box.width/2,v=e.clientY-box.top-box.height/2;
    const r=Math.max(34,Math.hypot(u,v));
    joyX=u/r;joyY=-v/r;
    stick.firstChild.style.transform='translate('+joyX*34+'px,'+(-joyY*34)+'px)';
  }
  stick.onpointerdown=e=>{
    if(thumb!=null || blocked()) return;
    takeOver();thumb=e.pointerId;stick.setPointerCapture(thumb);steer(e);
  };
  stick.onpointermove=steer;
  stick.onlostpointercapture=e=>{
    if(e.pointerId===thumb){thumb=null;joyX=joyY=0;stick.firstChild.style.transform=''}
  };

  function record(to) {
    const distance=Maze.dist(previous,to);
    if(distance>.001 && distance<.4) {
      stride=(stride+distance)%.172;
      const line=memory.lines.at(-1);
      if(Maze.dist(line.at(-1),to)>.074) {
        if(line.length<100) line.push(to);
        else memory.lines.push([line.at(-1),to]);
        revision++;
      }
    } else if(distance>=.4) memory.lines.push([to]);
    if(memory.lines.length>80){
      // Fall back to the recorded passages for walks beyond the local cache.
      memory.lines.shift();memory.edges.clear();
    }
    previous=to;
  }
  function update(now) {
    if(startWalking) {
      startWalking=false;
      toggle(true);
      if(active && robotDemo && vision) immersive(true);
    }
    if(!active) return false;
    const s=read();
    locate(s);
    const dt=prevTime?Math.min(.055,(now-prevTime)/1000):0;
    prevTime=now;
    if(s.auto || s.step) {
      if(s.step) {
        const a=vision?.aim(s,now)??angle(s.step.from,s.step.to);
        yaw+=wrap(a-yaw)*(reduced.matches?1:Math.min(1,dt*7));
        pos=s.position;
        if(!autoCamera) {previous=pos;memory.lines.push([pos])}
        record(pos);autoCamera=true;
      }
      return true;
    }
    if(autoCamera) {pos=previous=s.field.cells[id];memory.lines.push([pos]);autoCamera=false;dirty=true}
    if(!blocked()) {
      const axis=(a,b)=>Number(keys.has(a))-Number(keys.has(b));
      const nudge=limit(panTap,-dt,dt);
      panTap-=nudge;
      const pan=axis('arrowright','arrowleft')*dt || nudge;
      const turn=limit(pan+axis('e','q')*dt,-dt,dt);
      yaw+=turn*2.12;
      const forward=axis('w','s')+axis('arrowup','arrowdown')+joyY;
      const right=axis('d','a')+joyX;
      const mag=Math.hypot(forward,right);
      if(turn||mag>.08) dirty=true;
      if(mag>.08) {
        const heading=yaw+Math.atan2(right,forward);
        for(let left=dt*1.24*Math.min(1,mag);left>0;left-=.024) {
          const d=Math.min(left,.024);
          const next=walkStep(s.field,s.maze,id,pos,d*Math.cos(heading),d*Math.sin(heading));
          pos=next.pos;
          record(pos);
          if(next.id!==id) {
            const edge=s.field.cells[id].sides.find(e=>e.p.i===next.id||e.q.i===next.id);
            memory.edges.add(edge.id);
            id=next.id;
            move(id,now);revision++;
            if(id===s.maze.goal||blocked()) break;
          }
        }
      }
    }
    return dirty || (garden && !document.hidden && !reduced.matches && now-lastDraw>=50);
  }
  function hud(s,sharedPaths) {
    const plan=inset.firstChild;
    const c=plan.getContext('2d');
    if(plan.width!==340) plan.width=plan.height=340;
    c.resetTransform();c.clearRect(0,0,340,340);
    c.translate(170,170);
    const scale=garden?44:53;
    if(!garden) c.rotate(-Math.PI/2-yaw);
    c.scale(scale,scale);c.translate(-pos.x,-pos.y);
    c.lineCap=c.lineJoin='round';
    if(s.vision) vision.radar(c,s,pos);
    else {
      c.strokeStyle='#ecba5d';
      for(const {path,width} of sharedPaths){
        c.lineWidth=width+.06;c.stroke(path);
      }
      c.strokeStyle=s.color;c.lineWidth=.14;c.beginPath();
      for(let i=0;i<s.trail.length-1;i++) {
        const p=s.field.cells[s.trail[i]];c.lineTo(p.x,p.y);
      }
      c.lineTo(pos.x,pos.y);c.stroke();
      c.fillStyle=c.strokeStyle=garden?'#26442f':Art.ink;c.lineWidth=.15;
      c.fill(s.shape.fillets);c.stroke(s.shape.path);
    }
    // Keep the goal visible on the rim when it is outside the local plan.
    const goalDist=Maze.dist(pos,s.goal),rim=170/scale-.42;
    for(const peer of s.peers) Art.player(c,peer,.215,peer.color);
    if(garden || goalDist<=rim) Art.target(c,s.goal,.34);
    else {
      c.save();c.translate(pos.x,pos.y);c.rotate(angle(pos,s.goal));
      c.translate(rim,0);
      c.beginPath();c.moveTo(.39,0);c.lineTo(-.22,.34);c.lineTo(-.12,0);c.lineTo(-.22,-.34);c.closePath();
      c.strokeStyle=Art.paper;c.lineWidth=.16;c.stroke();c.fillStyle='#ff5b1a';c.fill();
      c.restore();
    }
    c.translate(pos.x,pos.y);c.rotate(yaw);
    c.beginPath();c.moveTo(0,0);c.arc(0,0,1.7,-.72,.72);c.closePath();
    c.fillStyle=s.color;c.globalAlpha=.19;c.fill();c.globalAlpha=1;
    c.beginPath();c.moveTo(.52,0);c.lineTo(-.32,.36);c.lineTo(-.2,0);c.lineTo(-.32,-.36);c.closePath();
    c.lineWidth=.10;c.strokeStyle='#fffdfa';c.stroke();c.fill();
    if(!garden) return;
    const compass=$('bearing'),g=compass.getContext('2d');
    if(compass.width!==640) {compass.width=640;compass.height=88}
    g.setTransform(2,0,0,2,0,0);g.clearRect(0,0,320,44);
    g.textAlign='center';g.font='bold 11px Menlo,monospace';g.fillStyle='#22372b';
    const names=['E','SE','S','SW','W','NW','N','NE'];
    for(let i=0;i<72;i++) {
      const x=160+wrap(i*Math.PI/36-yaw)*116;
      if(x<10||x>310) continue;
      g.globalAlpha=limit((150-Math.abs(x-160))/35,0,1);
      if(i%9===0) g.fillText(names[i/9],x,29);
      else g.fillRect(x-.5,21,1,i%3?4:8);
    }
    g.globalAlpha=1;g.fillStyle=s.color;
    g.beginPath();g.moveTo(155,6);g.lineTo(165,6);g.lineTo(160,13);g.fill();
    const offset=wrap(angle(pos,s.goal)-yaw);
    const x=limit(160+offset*116,20,300);
    Art.target(g,{x,y:36},5.2);
    if(Math.abs(offset)>1.21) {
      g.fillStyle='#ff5b1a';g.font='bold 16px Arial';g.fillText(offset>0?'›':'‹',x+Math.sign(offset)*10,40);
    }
  }
  function draw() {
    const s=read();
    locate(s);
    const key=[s.trail.length,s.trail.at(-1),s.traffic?.size,s.crossings,s.layers?.length,s.openings?.length,s.style].join('/');
    if(signature!==key) {revision++;signature=key}
    const bob=reduced.matches?0:Math.sin(stride/.172*Math.PI*2)*.004;
    const height=.397+bob+Math.max(0,-pitch-.7)*.34;
    s.vision=vision?.current(s);
    const tilt=s.vision && !lookingDown?pitch-.065:pitch;
    const sharedPaths=render(s,pos,yaw,tilt,height,revision,memory);
    if(s.vision) vision.draw(s,pos,yaw,tilt,height);
    hud(s,sharedPaths);dirty=false;lastDraw=performance.now();
  }
  return {get active(){return active},vision,update,draw,release,reset,toggle};
}
if(typeof module!=='undefined') module.exports=walkStep;
