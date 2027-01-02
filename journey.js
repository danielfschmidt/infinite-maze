'use strict';
const Journey=(()=>{
  function capture(game,p,shape) {
    const route=p.trail.slice(), start=route[0];
    const shortest=Maze.path(Maze.search(game.view(p).adj,start).parent,route.at(-1));
    const replay=p.steps!=null && p.replay.filter(i=>i>=0).length===p.steps
      ? [start,...p.replay] : route;
    const {cells,edges}=game.field;
    return {level:p.completed.length+1,shape,route,replay,shortest,
      score:game.efficiency(p),visited:[...p.explored],cells,edges};
  }


  // Old saves have the successful route but no record of the side trips.
  function results(j) {
    const rows=[],routes=[],heat=new Map(),fallback=new Map();
    const add=(map,id,n=1)=>map.set(id,(map.get(id)||0)+n);
    game.players.forEach((p,i)=>{
      const run=p.walks?.[j.level-1],route=run?.route??p.completed[j.level-1];
      if(!run && !route) return;
      if(route?.length>1) {
        const best=run?.best??(j.shortest.length-1);
        routes.push({name:playerName(i),me:p===game.active,score:Math.round(100*best/(route.length-1))});
      }
      if(run?.efficiency!=null) {
        rows.push({name:playerName(i),score:run.efficiency,me:p===game.active});
        if(p===game.active) j.score=run.efficiency;
      }
      if(run?.passages) for(const id of run.passages) add(heat,id);
      else if(route) {
        const ids=new Set(route.slice(1).map((to,k)=>game.passage(route[k],to)));
        for(const id of ids) add(fallback,id);
        if(!run?.recorded) for(const id of ids) add(heat,id);
      }
    });
    rankRows(rows);
    rankRows(routes);
    return {rows,routes,heat,fallback};
  }

  function rankRows(rows) {
    rows.sort((a,b)=>b.score-a.score);
    let rank=0;
    rows.forEach((row,i)=>{
      if(row.score!==rows[i-1]?.score) rank=i+1;
      row.rank=rank;
    });
  }

  function paint(canvas,j,stage,t,heat) {
    const c=canvas.getContext('2d'), {shape,cells,edges}=j;
    const W=canvas.width,H=canvas.height,s=Math.min(W/(shape.w+2),H/(shape.h+2));
    c.fillStyle=Art.paper;c.fillRect(0,0,W,H);
    c.save();c.translate(W/2,H/2);c.scale(s,s);c.translate(-shape.x,-shape.y);
    c.lineCap=c.lineJoin='round';
    c.lineWidth=Math.max(.12,1/s);c.strokeStyle='#cecfc7';c.stroke(shape.path);
    const width=Math.max(.39,4/s),radius=Math.max(.46,10/s);
    function trace(path,f,color) {
      const end=Math.floor(f*(path.length-1));
      c.beginPath();
      for(let k=0;k<=end;k++) {
        const i=path[k],point=cells[i<0?-1-i:i];
        if(k===0 || i<0) c.moveTo(point.x,point.y);
        else c.lineTo(point.x,point.y);
      }
      c.lineWidth=width;c.strokeStyle=color;c.stroke();
      if(f<1 && path[end]>=0) Art.player(c,cells[path[end]],radius,color);
    }
    if(stage===2) {
      let max=1;
      for(const n of heat.values()) max=Math.max(max,n);
      c.globalAlpha=t;
      for(const [id,n] of heat) {
        const e=edges[id];
        if(!e) continue;
        const value=max===1?.56:(n-1)/(max-1);
        const palette=['#658fe0','#37aea9','#f2ba41','#ff782e','#dd3924'];
        Art.line(c,e.p,e.q,palette[Math.round(value*4)],width*(.75+value*.82));
      }
      c.globalAlpha=1;
    } else {
      if(stage===1 || t===1 || j.replay===j.route) {
        c.beginPath();
        for(const id of j.visited) {
          const {p,q}=edges[id];c.moveTo(p.x,p.y);c.lineTo(q.x,q.y);
        }
        c.strokeStyle='#a1c3fa';c.lineWidth=width*.8;c.stroke();
      }
      if(stage===0) trace(t===1?j.route:j.replay,t,Art.blue);
      else {
        trace(j.route,1,'#91b1ec');
        trace(j.shortest,t,'#f05b19');
      }
    }
    Art.player(c,cells[j.route[0]],radius);
    Art.target(c,cells[j.route.at(-1)],radius*1.2);
    c.restore();
  }

  function card(j) {
    const {shape,cells}=j,s=Math.min(1080/shape.w,840/shape.h);
    const point=p=>[Math.round(600+(p.x-shape.x)*s),Math.round(640+(p.y-shape.y)*s)];
    const lines=[[],[]];
    for(const id of j.visited) {
      const {p,q}=j.edges[id];
      lines[0].push(...point(p),...point(q));
    }
    for(let i=1;i<j.route.length;i++) lines[1].push(...point(cells[j.route[i-1]]),...point(cells[j.route[i]]));
    return {level:j.level,score:j.score,lines};
  }
  async function publish(endpoint,data) {
    const url=new URL(endpoint,location.href);
    const response=await fetch(url+'?share',{method:'POST',body:JSON.stringify(data),
      credentials:'omit',signal:AbortSignal.timeout(12000)});
    if(!response.ok) throw Error('Image unavailable');
    return url+'?image='+(await response.json()).image;
  }

  function show(j,auto,expand) {
    const {rows,routes,heat,fallback}=results(j);
    const routeScore=routes.find(row=>row.me)?.score;
    const dialog=document.createElement('dialog');
    dialog.id='journey';dialog.setAttribute('aria-labelledby','victory');
    dialog.innerHTML=`
      <h2 id="victory">Level ${j.level} complete</h2>
      <section class="film">
        <canvas width="1260" height="1010" aria-label="Your path through the maze"></canvas>
        <div class="stages">
          <button>Your route</button><button>Shortest route</button><button>Heatmap</button>
        </div>
        <div class="legend" hidden>Fewer explorers <i></i> More explorers</div>
      </section>
      <div class="score"><strong>${j.score??routeScore}%</strong> ${j.score==null?'Final route':'Full walk'} efficiency</div>
      <p class="note">${j.score==null?'Only the final route was saved for this walk.':'Every detour is a chance to see more of the maze.'}</p>
      <button class="share">Share your victory</button>
      <div role="status"></div>
      <div class="board"><h3>Level ${j.level} leaderboard</h3>
        <div class="ranking"><button>Full walk</button><button>Final route</button></div>
        <ol aria-label="Rankings"></ol><small></small></div>
      <button class="continue" autofocus>Continue to level ${j.level+1} →</button>
      ${auto?'<button class="stay"></button>':''}`;
    const find=s=>dialog.querySelector(s),map=find('canvas'),status=find('[role=status]');
    const buttons=[...dialog.querySelectorAll('.stages button')];
    const list=find('ol');
    const [full,final]=dialog.querySelectorAll('.ranking button');
    function board(byRoute) {
      full.setAttribute('aria-pressed',String(!byRoute));
      final.setAttribute('aria-pressed',String(byRoute));
      list.replaceChildren();
      for(const row of byRoute?routes:rows) {
        const li=document.createElement('li');
        if(row.me) li.className='me';
        for(const label of [row.rank,row.me?'You':row.name,row.score+'%']) {
          const span=document.createElement('span');span.textContent=label;li.append(span);
        }
        list.append(li);
      }
      find('.board small').textContent=byRoute
        ? 'All finishers · excludes backtracking and side trips'
        : 'Includes detours · only walks with recorded steps';
      const me=list.querySelector('.me');
      list.scrollTop=me?Math.max(0,me.offsetTop-list.clientHeight+me.offsetHeight):0;
    }
    full.hidden=!rows.length;
    full.onclick=()=>{pause();board(false)};
    final.onclick=()=>{pause();board(true)};
    document.body.append(dialog);
    dialog.showModal();
    board(routes.length>rows.length);
    let frame,timer,seconds=15,active=0,stopped=false;
    function pause() {
      clearInterval(timer);find('.stay')?.remove();
    }
    function next() {
      stopped=true;pause();cancelAnimationFrame(frame);
      dialog.close();dialog.remove();expand();
    }
    function play(stage,sequence=false) {
      cancelAnimationFrame(frame);
      active=stage;
      buttons.forEach((btn,i)=>btn.setAttribute('aria-pressed',String(i===stage)));
      find('.legend').hidden=stage!==2;
      map.setAttribute('aria-label',buttons[stage].textContent);
      const start=performance.now(),duration=[2600,1800,550][stage];
      function animate(now) {
        const elapsed=now-start,t=reduced.matches?1:clamp(elapsed/duration,0,1);
        paint(map,j,stage,t,heat);
        if(sequence && stage<2 && elapsed>=duration+850) play(stage+1,true);
        else if(t<1 || sequence && stage<2) frame=requestAnimationFrame(animate);
      }
      animate(start);
    }
    buttons.forEach((btn,i)=>btn.onclick=()=>{pause();play(i)});
    dialog.oncancel=e=>{e.preventDefault();pause()};
    find('.continue').onclick=next;
    if(auto) {
      const stay=find('.stay');
      const update=()=>stay.textContent=`Continuing in ${seconds}s · Stay here`;
      stay.onclick=pause;update();
      timer=setInterval(()=>{if(!document.hidden && --seconds<=0) next();else update()},1000);
    }
    if(online) {
      const legacy=new Map(heat);
      heat.clear();
      for(const entry of fallback) heat.set(...entry);
      online.heat(j.level).then(data=>{
        if(stopped) return;
        heat.clear();
        for(const entry of legacy) heat.set(...entry);
        for(const [id,n] of data.heat) heat.set(id,(heat.get(id)||0)+n);
        if(active===2) paint(map,j,2,1,heat);
      }).catch(()=>{find('.legend').textContent='Completed routes only'});
    }
    play(0,true);

    let image;
    const share=find('.share');
    list.addEventListener('wheel',pause);
    list.addEventListener('touchstart',pause,{passive:true});
    share.onclick=async()=>{
      pause();share.disabled=true;
      status.textContent='Preparing your journey…';
      try {
        image??=await (online?online.share(card(j)):publish('/sync',card(j)));
        const text=`I finished level ${j.level} of Infinite Maze${j.score==null?'':' with '+j.score+'% efficiency'}!\n\nMy route → ${image}\nFind yours → https://infinite-maze.danielfschmidt.com/`;
        try {
          await navigator.clipboard.writeText(text);
          status.textContent='Copied. Paste into your post.';
        } catch {
          const area=document.createElement('textarea');
          area.readOnly=true;area.value=text;status.replaceChildren(area);area.select();
        }
      } catch {status.textContent='Couldn’t create the image link. Try again.'}
      finally {share.disabled=false}
    };
  }
  return {capture,show,publish};
})();
