'use strict';

// A local lens on SharedWorld.explore. Keep one decision until the walker
// moves or its evidence changes. Inspecting the fork must never reroll it.
function RobotVision(panel,toggleExplorer) {
  const angle=(a,b)=>Math.atan2(b.y-a.y,b.x-a.x);
  const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
  const fixed=x=>(x<0?'−':'+')+Math.abs(x).toFixed(2);
  const letter=i=>String.fromCharCode(65+i);
  let cached,last;
  function plan(game,p,commit=false){
    const from=p.trail.at(-1),back=p.trail.at(-2),cells=game.field.cells;
    const key=[from,back,p.seen.size,game.crossings,game.showTraffic,p.completed.length].join('/');
    if(cached?.owner!==p||cached.map!==game.map||key!==cached.key){
      // explore may replace the search memory on returning to the entrance.
      // Do that only when the user actually starts the explorer.
      const preview={...p},arms=[];
      const next=game.explore(preview,Math.random,arms);
      const goal=game.target(p);
      if(!arms.some(a=>a.first===next.to)){
        arms.length=0;
        arms.push({first:next.to,path:[next.to]});
      }
      const returning=next.to===back;
      const status=next.to===goal?'Goal in reach':returning?'Backtracking':
        arms.length>1?'Comparing exits':next.delay===90?'Goal detected':'Following passage';
      const heading=a=>angle(cells[from],cells[a.first]);
      const chosen=arms.find(a=>a.first===next.to);
      let center=heading(chosen);
      if(arms.length>1){
        const second=arms.filter(a=>a!==chosen).sort((a,b)=>b.score-a.score)[0];
        center+=wrap(heading(second)-center)*.5;
      }
      arms.sort((a,b)=>wrap(heading(a)-center)-wrap(heading(b)-center));
      cached={owner:p,map:game.map,key,seen:preview.seen,plan:{...next,from,arms,center,status,returning,
        delay:arms.length>1?3400:returning&&next.delay?950:next.delay}};
    }
    if(commit) p.seen=cached.seen;
    return cached.plan;
  }

  panel.insertAdjacentHTML('beforeend',`
    <div id="sensor">
      <div id="telemetry"><span id="sensor-cell"></span><strong id="mode"></strong></div>
      <div id="goal-range"></div>
      <div id="sight"></div>
      <div id="signals"></div>
      <div id="pilot"><button id="run-robot"></button><button id="inspect" aria-expanded="false">Scores</button></div>
      <div id="weights" hidden></div>
    </div>`);
  panel.classList.add('robot');
  $('run-robot').onclick=()=>{toggleExplorer();$('world').focus()};
  $('inspect').onclick=()=>{
    $('weights').hidden=!$('weights').hidden;
    $('inspect').setAttribute('aria-expanded',!$('weights').hidden);
  };
  // Only an actual Auto-explore step carries a decision, projected paths
  // and a scan.
  function current(s){
    if(s.auto && s.owner.mode==='explore' && s.step?.plan) return s.step.plan;
    return {from:s.id,arms:[],status:!s.auto?'Manual walk':
      s.owner.mode==='explore'?'Exploring':'Auto-solve'};
  }
  function aim(s,now){
    const v=s.step?.plan;
    if(!s.auto || s.owner.mode!=='explore' || !v) return null;
    const target=angle(s.step.from,s.step.to);
    const remaining=s.step.now-now;
    if(v.arms.length<2||remaining<650||reduced.matches) return target;
    // Inspect both openings, then turn towards the committed exit.
    const t=Math.max(0,1-remaining/v.delay);
    return v.center+.29*Math.sin(t*Math.PI*2.4);
  }
  function draw(s,pos,yaw,pitch,height){
    const v=s.vision,fields=s.field.cells;
    const width=panel.clientWidth,h=panel.clientHeight;
    const moving=s.step && performance.now()>=s.step.now;
    const comparing=v.arms.length>1;
    const selected=v.arms.findIndex(a=>a.first===v.to);
    const run=$('run-robot'),mode=$('mode');
    const label=s.auto?'Pause': 'Run explorer';
    if(run.textContent!==label) {
      run.innerHTML='<svg viewBox="0 0 20 20">'+(s.auto?'<path stroke-width="4" d="M6 4V16M14 4V16"/>':'<path fill="currentColor" d="M5 3L16 10L5 17Z"/>')+'</svg>'+label;
    }
    const state=comparing && moving?'Taking '+letter(selected):v.status;
    if(mode.textContent!==state)mode.textContent=state;
    if(last!==v && (comparing || last?.from!==v.from || last?.status!==state)){
      last=v;
      $('sensor-cell').textContent='Cell '+v.from+'  /  '+s.owner.seen.size+' seen';
      $('inspect').hidden=!comparing;
      if(!comparing) {
        $('weights').hidden=true;
        $('inspect').setAttribute('aria-expanded',false);
      }
      $('weights').innerHTML=comparing?'<div>Exit <span>Goal</span><span>Gold</span><span>Chance</span><span>Block</span><b>Total</b></div>'+
        v.arms.map((a,i)=>'<div class="'+(i===selected?'preferred':'')+'">'+letter(i)+
          [a.closer*.5,a.gold,a.luck,a.blocked?-6:0].map(x=>'<span>'+fixed(x)+'</span>').join('')+
          '<b>'+a.score.toFixed(2)+'</b></div>').join(''):'';
      $('signals').innerHTML=comparing?v.arms.map((a,i)=>{
        const gain=Math.abs(a.closer)<.05?'No change':Math.abs(a.closer).toFixed(1)+(a.closer>=0?' closer':' farther');
        const wear=a.count?a.count+' gold':'No gold';
        const evidence=a.blocked?'Blocked ahead':gain+' · '+wear;
        return '<div class="signal '+(i===selected?'preferred':'')+'"><b>'+letter(i)+'</b><div><strong>'+
          (i===selected?'Selected':'Alternative')+' &nbsp; '+a.score.toFixed(2)+'</strong><small>'+evidence+'</small></div></div>';
      }).join(''):'';
    }
    const dir=wrap(angle(pos,s.goal)-yaw),turn=Math.round(Math.abs(dir)*180/Math.PI);
    $('goal-range').textContent='Goal  '+Maze.dist(pos,s.goal).toFixed(1)+' u   '+turn+'° '+(dir>0?'R':'L');
    // Use the renderer's projection to pin each tag to its own opening.
    const tags=$('signals').children;
    for(let i=0;i<tags.length;i++){
      const tag=tags[i],p=fields[v.arms[i].first];
      const dx=p.x-pos.x,dy=p.y-pos.y;
      const f=dx*Math.cos(yaw)+dy*Math.sin(yaw),side=-dx*Math.sin(yaw)+dy*Math.cos(yaw);
      const depth=f*Math.cos(pitch)-height*Math.sin(pitch);
      const x=.5+.5*side/(depth*s.lens.x);
      const y=.5+.5*(height*Math.cos(pitch)+f*Math.sin(pitch))/(depth*s.lens.y);
      tag.hidden=depth<.1||x<-.04||x>1.04||y>1.04||y<.27||moving;
      if(tag.hidden) continue;
      const bound=tag.offsetWidth/2+10;
      const left=Math.max(bound,Math.min(width-bound,x*width));
      tag.style.left=left+'px';
      tag.style.top=(y*h)+'px';
      tag.style.setProperty('--tip',(x*width-left)+'px');
    }
  }
  function radar(c,s,pos){
    const v=s.vision,origin=s.field.cells[v.from];
    c.save();
    c.lineWidth=.025;c.strokeStyle='#34372e36';
    for(let r=1;r<3.2;r++){
      c.beginPath();c.arc(pos.x,pos.y,r,0,Math.PI*2);c.stroke();
    }
    c.strokeStyle='#8b96b6';c.lineWidth=.1;c.beginPath();
    for(const id of s.explored){
      const {p,q}=s.field.edges[id];
      if(Maze.dist(p,pos)>5) continue;
      c.moveTo(p.x,p.y);c.lineTo(q.x,q.y);
    }
    c.stroke();
    for(const a of v.arms){
      const chosen=a.first===v.to;
      let p=origin;
      for(const i of a.path){
        const q=s.field.cells[i];
        if(s.traffic?.get(s.game.passage(p.i,q.i))) Art.line(c,p,q,'#ba883f',.28);
        const ink=chosen?Art.blue:Art.ink;
        if(!chosen) c.setLineDash([.09,.11]);
        Art.line(c,p,q,ink,.085);
        c.setLineDash([]);c.fillStyle=ink;
        c.beginPath();c.arc(q.x,q.y,.108,0,Math.PI*2);c.fill();
        p=q;
      }
    }
    c.restore();
  }
  return {radar,plan,current,aim,draw,reset(){cached=last=null}};
}
