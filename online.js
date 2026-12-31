'use strict';
const Online=(()=>{
  const endpoint=location.hostname==='infinite-maze.danielfschmidt.com' ?
    'https://br-blue-cell-boq9j1w0-mazeplay.compute.c-11.us-east-2.aws.neon.tech/' : '/sync';
  const identity='infinite-maze.online.v1';
  const random=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)),b=>b.toString(16).padStart(2,'0')).join('');
  let token,id,seq,since=0,busy=false,timer,retries=0,waiting=false,batch;
  const queue=[],indices=new Map();
  const blocked=()=>!game || waiting || queue.length>=64;

  function previewMaze() {
    const panel=$('preview'),ink=panel.getContext('2d');
    const field=new Maze.Field(451205,1.32);
    const walls=Art.walls(field,Maze.generate(field));
    function render() {
      const scale=Math.min(2,devicePixelRatio);
      panel.width=innerWidth*scale;
      panel.height=innerHeight*scale;
      const s=1.26*Math.max(panel.width/walls.w,panel.height/walls.h);
      ink.translate(panel.width/2,panel.height/2);
      ink.scale(s,s);
      ink.translate(-walls.x,-walls.y);
      Art.paint(ink,walls);
    }
    render();
    window.addEventListener('resize',render);
    return ()=>window.removeEventListener('resize',render);
  }

  async function request(data) {
    const response=await fetch(endpoint,{method:'POST',credentials:'omit',referrerPolicy:'no-referrer',
      body:JSON.stringify({token,since,...data}),keepalive:true,signal:AbortSignal.timeout(15000)});
    const result=await response.json();
    if(!response.ok) throw Error(result.error);
    return result;
  }

  // Only successful routes are public. Replaying them in commit order
  // reproduces each expansion, the gold and the original discoveries.
  function receive(data,joining=false) {
    seq=data.seq;
    const me=game.active;
    const oldLevel=me.completed.length;
    if(joining) game.players=[];
    let changed=false,last;
    for(const peer of data.players) {
      let p=game.players[indices.get(peer.id)];
      if(!p) {
        p=peer.id===id?me:{completed:[],trail:[],queue:[]};
        p.id=peer.id;
        p.name=peer.name;
        indices.set(p.id,game.players.length);
        game.players.push(p);
        changed=true;
      }
      const present=peer.at!=null;
      if(p.present!==present) changed=true;
      p.present=present;
      if(p!==me && p.trail[0]!==peer.at) {
        p.trail=[peer.at];
        dirty=true;
      }
    }
    game.index=indices.get(id);
    for(const e of data.events) {
      const index=indices.get(e.player);
      const p=game.players[index];
      const discovered=e.level>game.first.length;
      game.contribute(e.route);
      if(p===me) p.completed.push(e.route);
      else p.completed.length=e.level;
      if(discovered) game.expand(index,e.route);
      since=e.revision;
      last={p,level:e.level,discovered};
    }
    // A lost response may be retried after more local movement. Preserve
    // those later steps unless the server advanced or rejected the batch.
    if(data.state && (joining || data.conflict || me.completed.length>oldLevel)) {
      me.trail=data.state.trail;
      me.explored=new Set(data.state.explored);
      me.seen=new Set(me.trail);
      // Resume the explorer with knowledge of this player's detours too.
      for(const edge of me.explored) {
        const {p,q}=game.field.edges[edge];
        me.seen.add(p.i);
        me.seen.add(q.i);
      }
    }
    if(joining) return;
    if(data.conflict) {
      queue.length=0;
      waiting=false;
      me.auto=false;
      select(game.index);
      announce('Restored your latest saved position');
    } else if(me.completed.length>oldLevel) {
      waiting=false;
      finish(me,{level:me.completed.length,discovered:game.first[me.completed.length-1]===game.index},performance.now());
      reportLevel();
    } else if(last) {
      buildMap();
      finish(last.p,last,performance.now());
    } else if(changed) refresh();
  }

  function schedule(delay) {
    clearTimeout(timer);
    if(!document.hidden || queue.length) timer=setTimeout(sync,delay);
  }
  async function sync() {
    if(!game || busy || (document.hidden && !queue.length)) return;
    busy=true;
    clearTimeout(timer);
    // Retries carry the same sequence and batch ID, even if the player
    // keeps moving while a response is in flight.
    if(!batch && queue.length) batch={batch:random(16),moves:queue.slice()};
    try {
      const data=await request({seq,...batch});
      if(batch) queue.splice(0,batch.moves.length);
      batch=null;
      receive(data);
      retries=0;
      warn('');
    } catch {
      retries++;
      warn('Reconnecting…');
    } finally {
      busy=false;
      schedule(retries ? Math.min(10000,500*2**retries) : queue.length?0:1100);
    }
  }
  function enqueue(action) {
    queue.push(action);
    if(blocked()) release();
    if(!busy&&!retries) schedule(blocked()?0:Math.max(0,180-queue.length*40));
  }

  function start() {
    const stopPreview=previewMaze();
    const input=$('nickname'),button=$('enter'),error=$('join-error');
    if(location.protocol==='file:') {
      error.textContent='Open the live site to play online.';
      button.onclick=e=>{e.preventDefault();location.href='https://infinite-maze.danielfschmidt.com/'};
      return;
    }
    try {
      const saved=JSON.parse(localStorage.getItem(identity));
      token=saved?.token??random(32);
      localStorage.setItem(identity,JSON.stringify({...saved,token}));
      if(saved?.name) {
        input.value=saved.name;
        input.readOnly=true;
        $('join').querySelector('p').textContent='Welcome back. Continue from your last saved position in the shared maze.';
        button.firstChild.textContent='Continue playing ';
        button.focus();
      }
    } catch {
      error.textContent='Enable browser storage to keep your player and join.';
      button.disabled=true;
      return;
    }
    $('join').onsubmit=async event=>{
      event.preventDefault();
      if(button.disabled) return;
      const name=input.value.normalize('NFKC').trim().replace(/\s+/gu,' ');
      error.textContent='';
      button.disabled=true;
      const label=button.firstChild.textContent;
      button.firstChild.textContent='Joining… ';
      try {
        const data=await request({name});
        localStorage.setItem(identity,JSON.stringify({token,name}));
        id=data.id;
        game=new SharedWorld(data.seed,data.aspect);
        indices.clear();
        since=0;
        receive(data,true);
      } catch(e) {
        game=null;
        error.textContent=e.name==='Error'?e.message:'Couldn’t connect to the maze. Try again.';
        button.firstChild.textContent=label;
        button.disabled=false;
        return;
      }
      stopPreview();
      $('welcome').remove();
      document.body.classList.remove('joining');
      for(const element of document.querySelectorAll('[inert]')) element.inert=false;
      layout();
      select(game.index);
      requestAnimationFrame(tick);
      reportLevel();
      window.addEventListener('online',sync);
      document.addEventListener('visibilitychange',sync);
      window.addEventListener('pagehide',sync);
      schedule(900);
    };
  }
  return {start,get blocked(){return blocked()},
    move(to) {
      waiting=game.step(game.active,to);
      enqueue(to);
    },
    rewind(to){enqueue(-1-to)}
  };
})();
