'use strict';
const Journey=(()=>{
  function capture(game,p,shape) {
    const route=p.trail.slice(), start=route[0];
    const shortest=Maze.path(Maze.search(game.view(p).adj,start).parent,route.at(-1));
    const replay=p.steps!=null && p.replay.filter(i=>i>=0).length===p.steps
      ? [start,...p.replay] : route;
    const {cells,edges}=game.field;
    return {level:p.completed.length+1,shape,route,replay,shortest,size:game.size(p),open:new Set(shape.open),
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

  // Record the same curves the game paints, at hundredth-cell precision.
  function card(j,heat) {
    const {level,score,route,replay,shortest,shape}=j;
    const walls=[],points=[],lines=[],visited=new Set(j.visited);
    const pack=x=>Math.round(x*100);
    let x,y;
    Art.walls(game.field,{adj:{length:j.size},open:j.open},[],{
      moveTo(a,b){x=a;y=b},
      lineTo(a,b){this.quadraticCurveTo((x+a)/2,(y+b)/2,a,b)},
      quadraticCurveTo(a,b,c,d){
        walls.push(pack(x),pack(y),pack(a),pack(b),pack(c),pack(d));
        x=c;y=d;
      }
    });
    for(let i=0;i<j.size;i++) points.push(pack(j.cells[i].x),pack(j.cells[i].y));
    for(const id of new Set([...j.visited,...heat.keys()])) {
      const {p,q}=j.edges[id];
      lines.push(p.i,q.i,heat.get(id)||0,Number(visited.has(id)));
    }
    const bounds=[shape.x,shape.y,shape.w,shape.h].map(pack);
    return {level,score,bounds,walls,points,lines,route,replay,shortest};
  }
  function restore({level,score,bounds,walls,points,lines,route,replay,shortest}) {
    const [x,y,w,h]=bounds.map(v=>v/100),path=new Path2D();
    const cells=[],edges=[],heat=new Map(),visited=[];
    for(let i=0;i<walls.length;i+=6) {
      path.moveTo(walls[i]/100,walls[i+1]/100);
      path.quadraticCurveTo(walls[i+2]/100,walls[i+3]/100,walls[i+4]/100,walls[i+5]/100);
    }
    for(let i=0;i<points.length;i+=2) cells.push({x:points[i]/100,y:points[i+1]/100});
    for(let i=0;i<lines.length;i+=4) {
      const id=edges.push({p:cells[lines[i]],q:cells[lines[i+1]]})-1;
      if(lines[i+2]) heat.set(id,lines[i+2]);
      if(lines[i+3]) visited.push(id);
    }
    return {level,score,shape:{x,y,w,h,path},cells,edges,heat,visited,route,replay,shortest};
  }
  async function publish(endpoint,data) {
    const url=new URL(endpoint,location.href);
    const response=await fetch(url+'?replay',{method:'POST',body:JSON.stringify(data),
      credentials:'omit',signal:AbortSignal.timeout(20000)});
    if(!response.ok) throw Error('Journey unavailable');
    const {id}=await response.json();
    if(!/^[A-Za-z0-9_-]{16}$/.test(id)) throw Error('Invalid journey');
    return new URL('/journey/?id='+id,location.origin).href;
  }

  function player(root,j,heat,pause=()=>{}) {
    const map=root.querySelector('canvas'),buttons=[...root.querySelectorAll('.stages button')];
    const legend=root.querySelector('.legend');
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    let active=0,frame;
    function play(stage,sequence=false) {
      cancelAnimationFrame(frame);
      active=stage;
      buttons.forEach((btn,i)=>btn.setAttribute('aria-pressed',String(i===stage)));
      legend.hidden=stage!==2;
      map.setAttribute('aria-label',buttons[stage].textContent);
      const start=performance.now(),duration=[2600,1800,550][stage];
      function animate(now) {
        const elapsed=now-start,t=reduced.matches?1:Math.max(0,Math.min(1,elapsed/duration));
        paint(map,j,stage,t,heat);
        if(sequence && stage<2 && elapsed>=duration+850) play(stage+1,true);
        else if(t<1 || sequence && stage<2) frame=requestAnimationFrame(animate);
      }
      animate(start);
    }
    buttons.forEach((btn,i)=>btn.onclick=()=>{pause();play(i)});
    play(0,!reduced.matches);
    return {stop(){cancelAnimationFrame(frame)},refresh(){if(active===2) paint(map,j,2,1,heat)}};
  }

  function shareText(place,level,url) {
    const suffix=place%100>=11 && place%100<=13?'th':({1:'st',2:'nd',3:'rd'}[place%10]??'th');
    return `I was the ${place}${suffix} explorer to finish level ${level} of Infinite Maze!\n\nSee my journey → ${url}`;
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
      <button class="continue" autofocus>Continue to level ${j.level+1} →</button>
      <div class="copy-box">
        <textarea readonly rows="5" spellcheck="false" aria-label="Journey text to share"></textarea>
        <button class="share">Copy text</button>
      </div>
      <div role="status"></div>
      <div class="board"><h3>Level ${j.level} leaderboard</h3>
        <div class="ranking"><button>Full walk</button><button>Final route</button></div>
        <ol aria-label="Rankings"></ol><small></small></div>
      ${auto?'<button class="stay"></button>':''}`;
    const find=s=>dialog.querySelector(s),status=find('[role=status]');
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
    let timer,seconds=15,stopped=false;
    function pause() {
      clearInterval(timer);find('.stay')?.remove();
    }
    function next() {
      stopped=true;pause();film.stop();
      dialog.close();dialog.remove();expand();
    }
    const film=player(dialog,j,heat,pause);
    dialog.oncancel=e=>{e.preventDefault();pause()};
    find('.continue').onclick=next;
    if(auto) {
      const stay=find('.stay');
      const update=()=>stay.textContent=`Continuing in ${seconds}s · Stay here`;
      stay.onclick=pause;update();
      timer=setInterval(()=>{if(!document.hidden && --seconds<=0) next();else update()},1000);
    }
    let heatReady;
    if(online) {
      const legacy=new Map(heat);
      heat.clear();
      for(const entry of fallback) heat.set(...entry);
      heatReady=online.heat(j.level).then(data=>{
        if(stopped) return;
        heat.clear();
        for(const entry of legacy) heat.set(...entry);
        for(const [id,n] of data.heat) heat.set(id,(heat.get(id)||0)+n);
        film.refresh();
      }).catch(()=>{find('.legend').textContent='Completed routes only'});
    }
    const share=find('.share'),box=find('textarea');
    // Compare commit order, including offline finishers and excluding any later
    // finishes received in the same sync response. Local play pauses on finish.
    const revision=game.active.walks[j.level-1]?.revision;
    const place=game.players.filter(p=>online
      ? p.walks?.[j.level-1]?.revision<=revision : p.completed.length>=j.level).length;
    const replayId=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(12))))
      .replaceAll('+','-').replaceAll('/','_');
    function preview(url) {
      box.value=shareText(place,j.level,url);
      box.style.height='auto';
      box.style.height=box.scrollHeight+'px';
    }
    preview(new URL('/journey/?id='+replayId,location.href).href);
    let pending;
    function prepare() {
      return pending??=Promise.resolve(heatReady).then(async()=>{
        const data={...card(j,heat),replayId};
        const url=await (online?online.share(data):publish('/sync',data));
        preview(url);
        return box.value;
      }).catch(error=>{pending=null;throw error});
    }
    list.addEventListener('wheel',pause);
    list.addEventListener('touchstart',pause,{passive:true});
    box.onfocus=pause;
    box.oncopy=()=>prepare().catch(()=>{status.textContent='Link unavailable. Try Copy text again.'});
    share.onclick=async()=>{
      pause();share.disabled=true;
      online?.activity('copy_text',j.level);
      status.textContent='Preparing your journey…';
      try {
        const ready=prepare();
        // Safari needs the clipboard call itself to happen during the click.
        let copied=false;
        if(window.ClipboardItem && navigator.clipboard?.write) {
          const blob=ready.then(text=>new Blob([text],{type:'text/plain'}));
          blob.catch(()=>{});
          try {
            await navigator.clipboard.write([new ClipboardItem({'text/plain':blob})]);
            copied=true;
          } catch {}
        }
        const text=await ready;
        if(stopped) return;
        try {
          if(!copied) await navigator.clipboard.writeText(text);
          status.textContent='Copied. Paste into your post.';
        } catch {
          box.focus();box.select();
          status.textContent='Text selected. Use Copy to put it on your clipboard.';
        }
      } catch {status.textContent='Couldn’t create the journey link. Try again.'}
      finally {share.disabled=false}
    };
  }
  return {capture,show,publish,restore,player,shareText};
})();
