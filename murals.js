'use strict';
// Both fields use open passages, including shortcuts. A cell is on course
// when going through it costs no extra steps, even if shortest routes tie.
const Murals=(()=>{
function flood(adj,roots){
 const queue=[...roots],d=new Int32Array(adj.length).fill(-1);
 for(const j of queue)d[j]=0;
 for(const i of queue)for(const j of adj[i]){
  if(d[j]>=0)continue;
  d[j]=d[i]+1;queue.push(j)
 }
 return d
}
function analyze({adj,goal,generation=1},start){
 const toGoal=flood(adj,[goal]),fromStart=flood(adj,[start]);
 const length=toGoal[start],route=[];
 let hash=2166136261;
 function add(value){hash=Math.imul(hash^value,16777619)}
 add(generation);add(start);add(goal);
 for(let i=0;i<adj.length;i++){
  if(fromStart[i]+toGoal[i]===length)route.push(i);
  add(i);for(const j of [...adj[i]].sort((a,b)=>a-b))if(i<j)add(j);
 }
 const off=flood(adj,route);
 // The starting distance defines the cold end. Reserve a small range
 // for detours even farther from the goal than the starting cell.
 const span=Math.max(1,length);
 const cells=adj.map((_,i)=>{
  const remaining=toGoal[i],deviation=off[i];
  const warmth=Math.max(0,1-remaining/(span*1.1));
  // A deep detour stays unsettling, with relief in the last few turns.
  const tension=(1-Math.exp(-deviation/8))*(1-.89*warmth**3);
  return {remaining,deviation,warmth,tension}
 });
 return {cells,hash}
}
function rng(seed){
 let state=seed;
 return (a=0,b=1)=>{
  state=(Math.imul(state,1664525)+1013904223)>>>0;
  return a+(b-a)*state/4294967296
 }
}
// Extract a local passage tree and retain cycle edges separately. Its ends,
// branch density, directions and level identity drive each printing plate.
function topology(field,maze,analysis,origin){
 const {adj}=maze,root=field.cells[origin],nodes=[{i:origin,x:0,y:0,d:0,children:[]}];
 const seen=new Map([[origin,nodes[0]]]),edges=[],loops=[];
 let branches=0,hash=Math.imul(analysis.hash^origin,2246822519);
 for(const node of nodes){
  if(node.d===9)continue;
  if(adj[node.i].length>=3)branches++;
  for(const j of [...adj[node.i]].sort((a,b)=>a-b)){
   if(seen.has(j)){
    if(j>node.i&&node.parent!==seen.get(j))loops.push([node,seen.get(j)]);
    continue
   }
   const p=field.cells[j],child={i:j,x:p.x-root.x,y:p.y-root.y,d:node.d+1,parent:node,children:[]};
   hash=Math.imul(hash^j,16777619);
   nodes.push(child);seen.set(j,child);node.children.push(child);edges.push([node,child])
  }
 }
 const tips=nodes.filter(n=>!n.children.length),reach=Math.max(1,...nodes.map(p=>Math.hypot(p.x,p.y)));
 const variant=analysis.styles[origin];
 return {origin,nodes,edges,tips,branches,loops,reach,hash,variant}
}
// Resolve old multiplayer views against the start of that player's leg.
// Pre-assign in cell order, never in camera order. A spatial bucket keeps
// adjacent corridors from repeating a composition even through a thin wall.
const common=26,rare=4;
function prepare(field,maze,game){
 const start=maze.start??game?.goals?.[maze.generation-2]??game?.start;
 if(!Number.isInteger(start)||!Number.isInteger(maze.goal))return null;
 const info=analyze(maze,start);
 const buckets=new Map(),styles=new Int8Array(maze.adj.length).fill(-1);
 for(let i=0;i<styles.length;i++){
  if(maze.adj[i].length!==1)continue;
  const p=field.cells[i],x=Math.floor(p.x/4),y=Math.floor(p.y/4);
  const seed=Math.imul(info.hash^i,0x9e3779b1),roll=rng(seed);
  const special=roll()<.018;
  const count=special?rare:common,offset=special?common:0;
  const scores=Array.from({length:count},()=>roll());
  for(let u=x-1;u<=x+1;u++)for(let v=y-1;v<=y+1;v++){
   for(const j of buckets.get(u+','+v)||[]){
    const idx=styles[j]-offset;
    if(idx<0||idx>=count)continue;
    const q=field.cells[j],d=(q.x-p.x)**2+(q.y-p.y)**2;
    if(d<16)scores[idx]-=18-d
   }
  }
  styles[i]=scores.indexOf(Math.max(...scores))+offset;
  const bin=x+','+y;
  if(!buckets.has(bin))buckets.set(bin,[]);
  buckets.get(bin).push(i)
 }
 return {...info,styles}
}
function tour(n,roll){
 const stride=2*n,points=new Int32Array(stride*stride);
 // Start with small clockwise walks and splice adjacent walks across
 // the edges of a randomized tree.
 const walls=[],roots=new Int32Array(n*n);
 for(let i=0;i<n*n;i++){
  roots[i]=i;
  const x=i%n,y=Math.floor(i/n),u=2*(x+stride*y);
  points[u]=u+1;points[u+1]=u+1+stride;
  points[u+stride+1]=u+stride;points[u+stride]=u;
  if(x)walls.push([i,i-1,u+stride,u-1]);
  if(y)walls.push([i,i-n,u,u-stride+1])
 }
 function root(i){while(i!==roots[i])i=roots[i];return i}
 for(let i=walls.length-1;i>=0;i--){
  const k=Math.floor(roll(0,i+1)),[a,b,u,v]=walls[k];
  walls[k]=walls[i];
  if(root(a)===root(b))continue;
  roots[root(a)]=root(b);[points[u],points[v]]=[points[v],points[u]]
 }
 const out=[];let j=0;
 do{out.push([j%stride,Math.floor(j/stride)]);j=points[j]}while(j!==0);
 return out
}
function paint(c,plate,feeling){
 const {warmth:t,tension:f}=feeling,{nodes,tips,edges,loops,branches,hash,reach}=plate;
 const s=c.canvas.width/640,tau=Math.PI*2,rand=rng(hash);
 function blend(a,b,v){
  return 'rgb('+a.map((x,i)=>Math.round(x+(b[i]-x)*v)).join(',')+')'
 }
 function ramp(a,b,d){return t<.5?blend(a,b,t*2):blend(b,d,2*t-1)}
 // Eight ink sets combined with four ground washes. Keep luminosity tied
 // to the goal regardless of which inks a dead end receives.
 const sets=[
  ['ea3433','2752b7','efae26'],['dc4758','116876','f3bd58'],
  ['ba333a','593190','ee7730'],['de4b29','204379','ffce45'],
  ['c23556','14554c','dc9754'],['e33f2c','1684a4','dfaf27'],
  ['b5462d','3d3773','e49358'],['ca3253','3453a3','ef8d38']
 ];
 const [ruby,sea,ochre]=sets[(hash>>>9)%sets.length].map(hex=>hex.match(/../g).map(v=>parseInt(v,16)));
 const [night,dawn,noon]=[
  [[22,13,37],[67,70,113],[255,224,134]],
  [[9,21,32],[41,99,108],[255,239,192]],
  [[31,10,27],[102,60,91],[255,194,112]],
  [[15,13,26],[52,77,118],[252,228,179]]
 ][(hash>>>6)%4];
 const base=t<.5?blend(night,dawn,t*2):t<.75?
  blend(dawn,[224,139,110],(t-.5)*4):blend([224,139,110],noon,(t-.75)*4);
 const wash=ramp([45,32,66],[120,155,165],[255,246,211]);
 const maze=ramp([140,110,166],[36,55,83],ruby);
 const red=blend(ruby,[255,94,40],.45*t);
 const blue=blend(sea,[20,150,142],t*.62);
 const gold=blend([212,126,140],ochre,Math.min(1,t*1.7));
 const paper=ramp([220,200,219],[255,244,215],[255,254,236]),ink='#16141d';
 const roll=rng(hash^234871),slant=rand(-.23,.23);
 c.save();c.scale(s,s);c.lineCap=c.lineJoin='round';c.fillStyle=base;c.fillRect(0,0,640,640);
 function at(x,y,k,a,fn,h=k){c.save();c.translate(x,y);c.rotate(a);c.scale(k,h);fn();c.restore()}
 function mirror(fn){for(const k of [-1,1])at(0,0,k,0,()=>fn(k),1)}
 function draw(path,fill,width=0,col=ink){
  const p=typeof path==='string'?new Path2D(path):path;
  if(fill){c.fillStyle=fill;c.fill(p)}
  if(width){c.lineWidth=width;c.strokeStyle=col;c.stroke(p)}
  return p
 }
 function line(path,width=5,col=ink){draw(path,null,width,col)}
 function circle(x,y,r,col=ink,b=0,l=ink){const path=new Path2D();path.arc(x,y,r,0,tau);return draw(path,col,b,l)}
 function ribbon(d,w,color,edge=ink,b=5){line(d,w+2*b,edge);line(d,w,color)}
 function path(pts){return 'M'+pts.map(a=>a.join(' ')).join('L')}
 function fillMaze(region,soft,col=maze,bg=wash,density=1,centered=false){
  const p=draw(region,bg);c.save();c.clip(p);
  const n=round((13+Math.min(branches,6))*density),step=700/(2*n);
  const phase=roll(0,tau),jitter=soft?.115:.035;
  const pts=tour(n,roll),offset=centered?350:30;
  for(const pt of pts){
   let x=(pt[0]+.5+roll(-jitter,jitter))*step-offset;
   let y=(pt[1]+.5+roll(-jitter,jitter))*step-offset;
   if(soft){
    x+=6*Math.cos(phase+y*.041)+step*.22*Math.sin(x*.075+y*.07);
    y+=7*Math.sin(phase+x*.031)+step*.21*Math.cos(x*.065-y*.069)
   }
   pt[0]=x;pt[1]=y
  }
  const q=new Path2D();q.moveTo(...pts[0]);
  for(let i=1;i<pts.length;i++){
   const [x,y]=pts[i],[u,v]=pts[(i+1)%pts.length];
   if(soft)q.quadraticCurveTo(x,y,(x+u)/2,(y+v)/2);else q.lineTo(x,y)
  }
  q.closePath();line(q,step*(.34-.105*t),col);c.restore();line(p,6)
 }
 function eye(x,y,k=1){
  at(x,y,k,0,()=>{
   if(f<.25){
    line('M-13 4 Q1 -14 14 3',5);
   }else if(f<.68){
    circle(0,1,5);line('M-14 -19 Q-6 -10 13 -12',4)
   }else{
    draw('M-20 -5L19 -17Q14 14 -20 7Z',ink);circle(2,-2,4,red)
   }
  })
 }
 function face(expression){
  mirror(()=>eye(21,-9,.87));
  if(expression===1){
   if(f<.25)draw('M-19 9Q0 15 19 9Q0 47 -19 9Z',ink);
   else if(f<.68)circle(0,17,8);
   else line('M-23 18L-13 10L-5 20L5 10L13 19L22 10',6);
   return
  }
  if(expression===2){
   if(f<.25)mirror(()=>line('M18 10L32 7',6,red));
   else if(f<.68)line('M-13 15L15 20',5);
   else draw('M-15 8L-7 34H6L15 8Z',ink);
   return
  }
  if(f<.25)line('M-16 11 Q0 32 16 11',4.7);
  else if(f<.68)line('M-14 20 Q0 4 14 20',4.5);
  else{
   draw('M-24 11Q0 0 24 11Q0 40 -24 11',ink);
   draw('M-15 10L-11 21L-6 9M6 9L12 21L15 10',paper)
  }
 }
 // Anatomy and expression have separate inputs. The same odd creature
 // can welcome someone on the route or snarl in a branch.
 function head(x,y,k,a,kind){
  const species=(kind+(hash>>>13))%14;
  const expression=(kind+(hash>>>21))%3;
  at(x,y,k,a,()=>{
   const lobe=[red,blue,gold,wash][(kind+(hash>>>4))%4];
   if(species===2||species===5){
    const n=species===2?8:13;
    for(let j=0;j<n;j++)at(0,0,1,tau*j/n,()=>{
     if(species===2)circle(0,-46,21,lobe,4);
     else draw('M-15 -35L0 -72L15 -35Z',lobe,4)
    })
   }
   if(species===4||species===7)mirror(()=>at(19,-22,1,species===4?.38:1.09,()=>{
    draw('M-11 0Q-41 -89 0 -90Q32 -83 12 0Z',paper,6);
    line('M0 -20L-2 -68',9,lobe)
   }));
   if(species===8)mirror(()=>ribbon('M8 -23Q9 -59 42 -67',7,lobe,ink,3));
   if(f>.68&&species%4===1)mirror(()=>draw('M17 -25Q56 -55 52 -87Q82 -43 33 3Z',red,5));
   const outline=[
    'M-47 -11L-59 -62L-16 -39Q0 -45 16 -39L59 -62L47 -11Q54 32 0 51Q-54 32 -47 -11Z',
    'M-40 -35Q-18 -62 35 -42L53 -7L38 37L-14 50L-47 16Z',
    'M-45 -12Q-51 -63 0 -41Q59 -59 47 -10Q68 38 0 51Q-67 40 -45 -12Z',
    'M-58 -44L0 -25L58 -44L47 18L0 59L-47 18Z'
   ];
   if(species<4)draw(outline[species],paper,6);
   else if(species===10){
    // Antlers fork like the passages in the outer ring.
    mirror(()=>ribbon('M23 -18L44 -60L38 -89M44 -60L71 -70L78 -84',9,lobe,ink,4));
    draw('M-47 -31Q0 -65 47 -31L23 42Q0 74 -23 42Z',paper,6)
   }else if(species===11){
    draw('M-48 19C-113 -63 33 -82 66 -41Q32 -38 52 1Q62 43 18 54L-29 48Z',paper,6);
    line('M-43 16Q-61 -34 -16 -31Q8 -28 -3 -12',6,lobe)
   }else if(species===12){
    mirror(()=>circle(39,-34,23,lobe,6));
    draw('M-51 1Q-56 -48 1 -46Q55 -48 51 1Q60 52 0 46Q-60 52 -51 1Z',paper,6)
   }else if(species===13){
    draw('M-45 -15Q-57 -66 0 -64Q57 -66 45 -15L43 14Q49 56 31 67L10 35L-15 61L-24 34L-50 61Z',paper,6)
   }else circle(0,0,47,paper,6);
   if(species===6){
    circle(0,-10,27,lobe,4);circle(0,-10,20,paper);eye(0,-10);
    line(f<.25?'M-12 25Q0 38 12 25':'M-12 33Q0 19 12 33',4)
   }else if(species===3){
    mirror(()=>circle(24,-7,21,gold,4));
    mirror(()=>eye(24,-7,.79));draw('M-10 19L0 10L10 19L0 36Z',red,3)
   }else{
    if(species===9)draw('M-36 -30Q26 -56 36 -30L0 -32L-18 2Z',gold);
    face(expression)
   }
  },k*(.92+(kind%5)*.043))
 }
 function body(x,y,k,a,kind){
  at(x,y,k,a,()=>{
   const up=round(105*f-56+rand(-18,16));
   mirror(()=>ribbon('M0 11 Q43 '+(up+15)+' 73 '+up,14,paper));
   ribbon('M0 3V67M-44 118L0 65L44 118',22,kind%2?red:blue);
   head(0,-42,.8,0,kind)
  })
 }
 function round(v){return Math.round(v)}
 function surround(){
  const count=Math.min(21,8+branches);
  for(let j=0;j<count;j++){
   const n=nodes[j%nodes.length],a=Math.atan2(n.y,n.x)+j*.25;
   at(320,320,1,a,()=>{circle(0,rand(235,307),rand(3,11),j%2?gold:blue,3)})
  }
 }
 function gathering(){
  const count=Math.max(5,Math.min(10,4+tips.length)),phase=slant;
  function loop(scale,shift){
   const p=new Path2D();
   for(let j=0;j<=360;j++){
    const a=j*tau/360;
    const r=scale*(.85+.13*Math.cos(a*count+shift)+.044*Math.sin(a*3+branches));
    p.lineTo(320+r*Math.cos(a+phase),320+r*Math.sin(a+phase))
   }
   p.closePath();return p
  }
  fillMaze(loop(285,0),true);
  for(let i=0;i<count;i++){
   const a=phase+i*tau/count;
   body(320+206*Math.cos(a),320+206*Math.sin(a),.75,a+Math.PI/2,nodes[i%nodes.length].i)
  }
  draw(loop(142,.3),paper,6);
  for(let j=0;j<11;j++)line(loop(134-j*9,.25+j*.16),5,[red,ink,blue,gold][j%4]);
  head(320,320,.8,slant,2)
 }
 function mask(){
  const side='M0 -216Q92 -237 161 -181Q223 -163 238 -258Q290 -177 235 -89Q287 72 156 192Q69 274 0 236Z';
  at(320,325,1,slant*.62,()=>{
   mirror(k=>{
    fillMaze(side,k<0,k<0?maze:blue,wash,1,true);
    const socket=k<0?'M28 -16Q40 -126 94 -107Q149 -153 182 -64Q221 -14 184 13Q110 64 28 -16Z':'M28 -73H79V-118H157V-85H201V15H148V36H55V4H28Z';
    draw(socket,k<0?red:blue,7);
    draw('M48 -27Q125 -120 182 -38Q131 22 48 -27Z',paper,6);
    eye(116,-42,2.21);
    if(f>.68)line('M57 -52L173 -104',11)
   });
   draw('M0 7L28 61H-28Z',ink);
   if(f<.25)ribbon('M-126 81Q0 216 126 81',19,red);
   else if(f<.68)ribbon('M-96 148Q0 58 96 148',21,blue);
   else{
    draw('M-138 124Q3 32 138 124Q0 264 -138 124Z',ink,5,paper);
    for(let j=-3;j<=3;j++)draw('M'+(j*30-12)+' '+(85+3*j*j)+'l14 35 11 -31Z',paper)
   }
  })
 }
 function orchard(){
  const cloud='M60 324C12 258 85 243 72 184Q98 96 167 122Q208 34 278 79Q368 -4 422 84Q511 43 514 131Q665 151 573 256Q654 365 533 394Q558 488 460 466Q413 542 326 492Q245 561 208 470Q93 509 112 417Q7 429 60 324Z';
  fillMaze(cloud,true);
  // Each path to a terminal in the local graph becomes a branching stem.
  const ends=tips.slice(0,7);
  while(ends.length<4)ends.push(nodes[ends.length%nodes.length]);
  const stems=ends.map((tip,i)=>{
   let list=[];for(let n=tip;n;n=n.parent)list.unshift(n);
   const x=114+i*406/(ends.length-1),y=145+(i%2)*148+Math.abs(tip.y)*8;
   const pts=list.map((n,j)=>{
    const u=j/Math.max(1,list.length-1);
    return [320+(x-320)*u+14*(n.x-u*tip.x),573+(y-573)*u]
   });
   return {x,y,d:path([[320,655],[320,573],...pts,[x,y]])}
  });
  for(const [size,color] of [[34,ink],[23,red],[8,paper]])for(const {d} of stems)line(d,size,color);
  stems.forEach(({x,y},i)=>at(x,y,.91,rand(-.42,.42),()=>{
   draw('M0 68Q-56 60 -72 -14Q-79 -65 -26 -47Q0 -132 29 -50Q101 -70 64 4Q44 59 0 68Z',i%2?red:blue,6);
   head(0,3,.78,0,2)
  }))
 }
 function climb(){
  fillMaze('M-14 -14H654V654H-14Z',true,maze,base);
  const ridge=[[320,123]],n=5+branches%4;
  for(let i=1;i<=n;i++){
   const node=nodes[i%nodes.length];
   ridge.push([320+(i%2?1:-1)*(40+185*i/n)+node.x*6,123+i*455/n])
  }
  fillMaze('M-40 670L320 123L680 670Z',false,blue,wash);
  const road=path([...ridge,[320,670]]);
  ribbon(road,25,ink,paper,5);
  strokeFlag();
  function strokeFlag(){
   line('M320 128V24',7);draw('M320 28H410L385 56L414 82H320Z',red,5)
  }
  for(const i of [2,n-1]){
   const [x,y]=ridge[i];head(x,y-29,.86,slant,i)
  }
  body(142,505,.79,-.32,1)
 }
 function wings(){
  // Mirror the actual neighborhood of the selected cell. Edges and
  // junctions become colored channels and eyes inside the two wings.
  at(320,320,1,slant,()=>{
   mirror(k=>{
    const wing='M10 28 Q15 -197 265 -258Q315 -69 146 22Q327 109 102 253L23 121Z';
    fillMaze(wing,k===1,k===1?maze:blue,wash,1,true);
    const map=n=>[125+n.x*87/reach,-27+n.y*156/reach];
    c.save();c.clip(new Path2D(wing));
    for(const [size,col] of [[25,ink],[16,k<0?red:gold],[5,paper]])
     for(const [a,b] of [...edges,...loops])line(path([map(a),map(b)]),size,col);
    for(const n of nodes)if(n.children.length>1)circle(...map(n),10,blue,4);
    c.restore();
    head(155,-109,1,-.31,0);circle(119,99,38,red,6);circle(119,99,21,paper,5);
    ribbon('M0 -80Q14 -169 62 -183',9,gold);
   });
   draw('M0 -101Q59 33 0 176Q-54 12 0 -101Z',ink);
   head(0,-73,.72,0,2)
  })
 }
 function procession(){
  const n=5+branches%4;
  for(let j=0;j<n;j++){
   const node=nodes[(3*j)%nodes.length];
   const x=62+j*514/(n-1),y=229+90*Math.sin(j*2.75)+node.y*11;
   const a=slant*.46+Math.atan2(node.y,node.x)*.032;
   at(x,y,1,a,()=>{
    draw('M-39 491Q-93 311 -47 197Q9 95 -37 8H36Q75 89 21 209Q-20 305 48 491Z',j%2?maze:wash,5);
    ribbon('M0 409Q-28 284 11 183Q41 95 0 23',10,j%2?red:blue);
    body(0,0,Math.min(.84,4.1/n),0,node.i)
   })
  }
 }
 // A piece of the actual passage graph in fifteen different projections.
 // Subdivide edges before projecting so bends and whorls follow the passages.
 const mode=(hash>>>17)%15;
 const angle=rand(0,tau),twist=rand(.4,2.2)*(hash%2?1:-1);
 function project({x,y},which=mode){
  const r=Math.hypot(x,y)/reach,a=Math.atan2(y,x)+angle;
  let u=r*Math.cos(a),v=r*Math.sin(a);
  switch(which){
   case 0:return [u,v];
   case 1:return [u+.19*Math.sin(v*6),v];
   case 2:return [u,v+.2*Math.sin(7*u)];
   case 3:return [u+.5*v,.8*v];
   case 4:return [Math.abs(u)*1.5-.55,v];
   case 5:return [u/(.95+.45*v),v];
   case 6:return [u*Math.cos(3*v),v*Math.cos(3*u)];
   case 7:return [u+.18*Math.sin(v*7),v+.14*Math.cos(8*u)];
   case 8:return [u*(1-v*v),v];
   default:{
    const k=which-9,b=a*(1+k%3)+r*twist*(k<3?1:3);
    const rad=k%2?Math.sqrt(r):r;
    return [rad*Math.cos(b),rad*Math.sin(b)]
   }
  }
 }
 function graph(which=mode){
  const pts=[...edges,...loops].map(([a,b])=>Array.from({length:9},(_,j)=>
   project({x:a.x+(b.x-a.x)*j/8,y:a.y+(b.y-a.y)*j/8},which)));
  // Normalize even long, unbranched cul-de-sacs into the available area.
  const xs=pts.flat().map(p=>p[0]),ys=pts.flat().map(p=>p[1]);
  const x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y;
  const norm=([a,b])=>[320+(a-x-w/2)*464/Math.max(w,.45*h,.01),320+(b-y-h/2)*464/Math.max(h,.45*w,.01)];
  return {paths:pts.map(segment=>path(segment.map(norm))),point:n=>norm(project(n,which))}
 }
 function radial(count,r,fn,start=angle){
  for(let i=0;i<count;i++){
   const a=start+tau*i/count;
   at(320+r*Math.cos(a),320+r*Math.sin(a),1,a+Math.PI/2,()=>fn(i,a))
  }
 }
 function contour(x,y,r,petals,depth,phase=angle){
  const q=new Path2D();
  for(let j=0;j<=150;j++){
   const a=j*tau/150,b=r*(1+depth*Math.sin(petals*a+phase)+.07*Math.cos(a*3+slant));
   q.lineTo(x+b*Math.cos(a),y+b*Math.sin(a))
  }
  q.closePath();return q
 }
 function visitor(x,y,k,a=slant,i=branches){
  // Some branches end in a small leaf, eye or inhabited maze of their own.
  at(x,y,k,a,()=>{
   switch((i+(hash>>>10))%5){
    case 0:draw('M-83 3Q0 -88 83 -3Q0 85 -83 3',paper,7);eye(0,0,2.24);break;
    case 1:draw('M-54 64Q-89 -64 58 -75Q92 45 -54 64',blue,6);line('M-57 66L38 -47',6);head(0,0,.72,0,i);break;
    case 2:body(0,-13,.81,0,i);break;
    case 3:for(let j=6;j>0;j--)line(contour(0,0,42+j*6,4,.14,j*.26),5,j%2?gold:blue);head(0,0,.74,0,i);break;
    default:head(0,0,1.17,0,i)
   }
  })
 }
 const palette=[red,blue,gold,paper],box='M-10 -10H650V650H-10Z';
 function roads(style){
  const g=graph();
  if(style===1)for(let i=0;i<3;i++){
   c.globalAlpha=.42;
   for(const d of g.paths)at(rand(-17,17),rand(-21,21),1,0,()=>line(d,rand(24,65),palette[i]));
   c.globalAlpha=1
  }
  if(style===0)for(let j=0;j<7;j++)line(contour(320,320,34+j*41,3,.075),1.8,maze);
  for(const [size,col] of (style===2?[[42,ink],[30,paper],[8,red]]:[[13,ink],[6,gold]])){
   for(const d of g.paths)line(d,size,col)
  }
  for(const n of nodes)if(n.children.length>1)circle(...g.point(n),10,red,4);
  const used=[];
  for(const n of tips.slice().reverse()){
   const [x,y]=g.point(n);
   if(used.every(([a,b])=>Math.hypot(x-a,y-b)>98)){
    visitor(x,y,used.length?.58:.99,slant,n.i);used.push([x,y])
   }
   if(used.length===6)break
  }
  if(used.length<2)head(...g.point(nodes[0]),.72,-slant,1)
 }
 function mapLines(){roads(0)}
 function fossils(){roads(1)}
 function labyrinth(){
  fillMaze(box,hash%2,maze,base,1.2);
  roads(2)
 }
 function spiral(){
  const q=new Path2D(),turns=2.4+Math.min(3,branches*.32);
  for(let i=0;i<=340;i++){
   const u=i/340,a=angle+u*tau*turns,r=58+226*u+8*Math.cos(a*3);
   q.lineTo(320+r*Math.cos(a),320+r*Math.sin(a))
  }
  ribbon(q,148/turns,ink,maze,6);line(q,17,gold);line(q,6,red);
  head(320,320,1.47,slant,branches);
  radial(4,267,i=>circle(0,0,11,paper,5))
 }
 function inscription(){
  const n=3+branches%3,gap=560/n;
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
   const i=y*n+x,node=nodes[i%nodes.length],a=Math.atan2(node.y,node.x);
   at(40+(x+.5)*gap,40+(y+.5)*gap,gap/146,a,()=>{
    const col=palette[(node.i+y)%4];
    if(i===round(n*n/2)||i%7===2){head(0,0,.91,-a,i);return}
    switch(node.i%4){
     case 0:line('M-48 38L0 0L48 28M0 0V-48',10,col);break;
     case 1:{const q=new Path2D();q.arc(0,0,42,.2,5.25);line(q,8,col);line('M0 0L43 -45',8,paper);break}
     case 2:draw('M-59 0L0 -55L59 0L0 55Z',col);circle(0,0,25,base);break;
     case 3:line('M-42 -45V45H42V-45M-42 0H42',8,col)
    }
    circle(33,-47,8,red)
   })
  }
 }
 function profiles(){
  const p='M-360 -355H-105Q-9 -265 -44 -126L-8 -37L-49 -19L-23 8L-58 34Q2 123 -126 137L-93 359H-360Z';
  at(320,320,1,0,()=>mirror(k=>{
   fillMaze(p,k<0,k<0?blue:maze,wash,.89,true);
   draw('M-231 -137Q-147 -228 -77 -125Q-162 -56 -231 -137Z',paper,7);
   eye(-145,-137,2.6);
   ribbon('M-180 -94C-256 -2 -111 23 -189 94S-295 175 -210 287',12,k<0?red:gold);
   circle(-210,287,17,paper,6)
  }));
  visitor(320,515,.86,slant,3)
 }
 function hive(){
  const count=6+tips.length%4;
  for(let band=2;band>=1;band--){
   radial(count*band,band*116,(i,a)=>{
    const n=nodes[(i*band)%nodes.length];
    draw(contour(0,0,57,6,.09),n.i%3?wash:maze,5);
    if(i%4===1)head(0,0,.66,-a-Math.PI/2,n.i);
    else for(let j=0;j<3;j++)line(contour(0,0,16+j*11,4,.12,j),5,palette[(i+j)%4])
   })
  }
  visitor(320,320,1.14)
 }
 function knot(){
  const n=3+branches%5,m=n+1;
  for(let i=0;i<9;i++){
   const q=new Path2D();
   for(let j=0;j<=400;j++){
    const a=j*tau/400;
    q.lineTo(320+(190+10*i)*Math.sin(a*n+slant+.04*i),320+(190+10*i)*Math.cos(a*m))
   }
   line(q,rand(2,5),palette[i%4])
  }
  draw(contour(320,320,94,n,.15),base,6,paper);visitor(320,320,1.1)
 }
 function forest(){
  const count=4+branches%5;
  for(let j=0;j<count;j++){
   const x=(j+.5)*640/count,h=rand(70,350);
   const trunk='M'+x+' 682Q'+(x+rand(-95,95))+' 310 '+x+' '+h;
   ribbon(trunk,24,maze);line(trunk,6,paper);
   for(let i=0;i<4;i++)at(x,h+64+i*63,.67,i%2?-1.07:1.07,()=>{
    draw('M0 0Q-82 -42 0 -153Q51 -60 0 0',i%2?gold:blue,6);
    line('M0 0L-9 -100',4)
   });
   head(x,h,Math.min(1.16,4.5/count),slant,nodes[j%nodes.length].i)
  }
 }
 function clearing(){
  // Keep the landmark small as the negative space opens.
  fillMaze(box,true,maze,base,1.14);
  at(320,320,.78+.27*t,slant*.4,()=>{
   draw('M-292 -11Q-272 -180 -176 -111C-101 -52 -76 -233 47 -127S238 -194 290 -4Q180 34 140 134T-37 115Q-133 169 -296 20Z',paper,7);
   line('M-255 17L253 17',5);
   for(let n=-5;n<6;n++)if(n)at(n*39,16,rand(.53,1),0,()=>{
    line('M0 0V-35',6);draw('M-17 -20L-2 -72L17 -20Z',blue,4)
   });
   draw('M-21 13V-23H21V13Z',wash,4);
   draw('M-29 -23L0 -58L29 -23Z',red,5);
   head(0,-5,.27,0,0);line('M-97 95Q102 51 0 18',6,red)
  })
 }
 function shoal(){
  for(let j=0;j<6;j++){
   const y=50+j*109,direction=(j===2||j===3)?-1:1;
   for(let i=0;i<4;i++){
    at(42+i*171+39*(j%2),y,rand(.64,.85)*direction,slant,()=>{
     draw('M-90 0Q-19 -97 57 0Q-20 94 -90 0M47 0L99 -46V47Z',palette[(nodes[(i+j)%nodes.length].i+i)%4],6);
     circle(-44,0,23,paper,4);eye(-44,0,1);
     line('M-5 -29Q-24 0 -5 29M17 -20Q3 0 17 20',4)
    },.82)
   }
  }
 }
 function waves(){
  const r=rand(.013,.043),distance=rand(11,22),n=1+branches%3;
  at(320,320,1,angle,()=>{
   for(let j=0;j<n;j++)for(let y=-508;y<504;y+=distance){
    const q=new Path2D();
    for(let x=-475;x<479;x+=6)q.lineTo(x,y+34*Math.sin(x*r+y*.022+j*2)+23*Math.sin(x*.016-y*.021+angle));
    line(q,rand(1.6,4.9),palette[j])
   }
  });
  at(320,320,1,slant,()=>{
   draw('M-190 0Q0 -222 190 0Q0 223 -190 0Z',base,8,paper);
   visitor(0,0,1.17,0,1)
  })
 }
 function wheel(){
  const count=20+branches*3;
  radial(count,180,i=>{
   const node=nodes[i%nodes.length],bearing=Math.atan2(node.y,node.x);
   line('M0 55V-'+(36+78*Math.abs(Math.sin(bearing+angle))),rand(6,21),palette[(node.i+i)%4]);
   if(i%4===0)circle(0,-102,10,ink,4,paper)
  });
  fillMaze(contour(320,320,143,5,.06),false);
  visitor(320,320,1.28)
 }
 function panels(){
  const n=hash%2?2:3,gap=564/n;
  const g=graph(3);
  for(let j=0;j<n*n;j++)at(38+gap*(j%n),38+gap*Math.floor(j/n),gap/640,0,()=>{
   draw('M5 5H635V635H5Z',j%3?wash:blue,12);
   at(320,320,1,(nodes[j%nodes.length].i%4)*tau/4,()=>{
    c.translate(-320,-320);
    for(const d of g.paths)ribbon(d,23,j%2?red:paper,ink,10)
   });
   if(j%3===0)head(320,320,2.28,slant,j)
  })
 }
 function gorge(){
  fillMaze(box,false,maze,base);
  const spine=[];
  for(let i=0;i<11;i++)spine.push([320+Math.sin(i+angle)*75+nodes[i%nodes.length].x*8,69*i-18]);
  ribbon(path(spine),171,ink,paper,8);line(path(spine),10,gold);
  for(let i=1;i<10;i+=2)head(...spine[i],.94,slant*i*.7,i+branches)
 }
 function medallion(){
  const n=3+branches%6;
  for(let j=0;j<23;j++){
   const r=260-9*j;
   line(contour(320,320,r,n,.19,angle+j*.16),rand(3,9),palette[(j+hash%4+4)%4])
  }
  head(320,320,.94,slant,1)
 }
 function bodyMap(){
  // Voronoi fragments keep their real adjacency under an affine map.
  const {cells,center}=plate;
  at(320,320,1,angle,()=>{
   c.beginPath();c.arc(0,0,284,0,tau);c.clip();
   for(const p of cells){
    const vertices=[...new Set(p.sides.flatMap(e=>[e.a,e.b]))];
    vertices.sort((a,b)=>Math.atan2(a.y-p.y,a.x-p.x)-Math.atan2(b.y-p.y,b.x-p.x));
    const map=v=>[(v.x-center.x)*77,(v.y-center.y)*77];
    draw(path(vertices.map(map))+'Z',[wash,maze,base,red,blue,gold][p.i%6],6,ink);
    if(p.i%7===0)head(...map(p),.54,-angle,p.i)
   }
  });
  line(contour(320,320,291,4,.01),8,paper);
  visitor(320,320,.91)
 }
 function divided(){
  const split=path([[0,0],[165,0],[241,134],[448,251],[188,460],[504,640],[0,640]])+'Z';
  fillMaze(box,false,blue,base);fillMaze(split,true,maze,wash);
  const g=graph(2);
  for(const d of g.paths)ribbon(d,18,red,paper,4);
  head(314,314,1.65,slant,0)
 }
 function sanctuary(){
  fillMaze(box,true,maze,base);
  for(let j=0;j<9;j++){
   const y=627-j*51,x=32+j*26;
   draw('M'+x+' '+y+'V'+(y-37)+'H'+(640-x)+'V'+y+'Z',palette[j%4],5)
  }
  circle(320,136,103,gold,7);body(320,127,1,slant,2)
 }
 function curls(){
  for(let i=0;i<6;i++){
   const q=new Path2D(),x=rand(38,602),y=rand(49,590);
   for(let j=0;j<175;j++){
    const a=j*.16+angle,r=j*1.16;
    q.lineTo(x+Math.cos(a)*r,y+Math.sin(a)*r)
   }
   ribbon(q,10,palette[i%4],base,5);head(x,y,.62,slant,i)
  }
  visitor(320,320,1.34)
 }
 // Rare prints place other compositions inside a bounded shape.
 function inset(x,y,scale,a,fn){
  at(x,y,scale,a,()=>{
   c.translate(-320,-320);
   const p=circle(320,320,312,base,13,paper);c.clip(p);fn()
  })
 }
 function cabinet(){
  for(let i=0;i<3;i++)at(320,316,1,i*tau/3,()=>{
   draw('M0 0L-260 -148L0 -299L260 -148Z',palette[i],9);
   inset(0,-152,.312,0,[wheel,mapLines,medallion][i])
  });
  visitor(320,318,.92)
 }
 function twins(){
  fillMaze(box,false,maze,base);
  inset(204,217,.57,slant,gathering);inset(438,425,.55,-slant,wings);
  head(325,311,1,0,1)
 }
 function nesting(){
  knot();inset(320,320,.54,angle,wheel);inset(320,320,.22,-angle,mask)
 }
 function clock(){
  for(let i=0;i<3;i++){
   c.save();const p=new Path2D();p.moveTo(320,320);p.arc(320,320,300,i*tau/3,(i+1)*tau/3);p.closePath();c.clip(p);
   [waves,panels,forest][i]();c.restore();line(p,6,paper)
  }
  inset(320,320,.32,0,gathering)
 }
 if(rand()<.5){c.translate(640,0);c.scale(-1,1)}
 surround();
 const scenes=[gathering,mask,orchard,climb,wings,procession,mapLines,fossils,labyrinth,spiral,
  inscription,profiles,hive,knot,forest,clearing,shoal,waves,wheel,panels,gorge,medallion,
  bodyMap,divided,sanctuary,curls,cabinet,twins,nesting,clock];
 scenes[plate.variant]();
 // Paper tooth is fixed to the wall, independent of camera motion.
 for(let i=0;i<850;i++){
  c.fillStyle=i%2?'#fff9df24':'#0c08111a';c.fillRect(roll(0,640),roll(0,640),roll(1,4),roll(1,4))
 }
 c.restore()
}
function paintWall(ctx,field,maze,info,i){
 const p=topology(field,maze,info,i);
 if(p.variant===22){
  p.center=field.cells[i];
  p.cells=field.nearby(p.center,5.6).filter(c=>c.i<maze.adj.length).sort((a,b)=>a.i-b.i)
 }
 paint(ctx,p,info.cells[i])
}
return {prepare,paintWall,common,rare}
})();
if(typeof module!=='undefined')module.exports=Murals;
