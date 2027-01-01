'use strict';

// World x/y are the plan coordinates. Height is z. Only build geometry
// around the walker so a late generation costs about as much as the first.
function pathWear(count) {
  const band=count<1?0:count<=2?1:count<=7?2:count<=15?3:count<=31?4:5;
  return {width:[0,.154,.201,.266,.324,.392][band],value:[0,63,121,164,207,255][band]};
}
if(typeof module!=='undefined') module.exports=pathWear;

// One gallery wall per terminal cell, facing the incoming passage.
function galleryWall(cell,field,maze) {
  if(maze.adj[cell.i]?.length!==1) return;
  const entry=field.cells[maze.adj[cell.i][0]];
  const dx=cell.x-entry.x,dy=cell.y-entry.y;
  let best,score=-Infinity;
  for(const edge of cell.sides){
    if(maze.open.has(edge.id)||edge.width<.24) continue;
    const x=(edge.a.x+edge.b.x)/2-cell.x,y=(edge.a.y+edge.b.y)/2-cell.y;
    const facing=(x*dx+y*dy)/(Math.hypot(x,y)*Math.hypot(dx,dy));
    const value=facing+.42*Math.min(edge.width,1);
    if(value>score){best=edge;score=value}
  }
  return best;
}

function galleryData(cell,edge,field,maze) {
  const nearby=field.nearby(cell,3.2).filter(p=>p.i<maze.adj.length&&Maze.dist(p,cell)<3.2);
  const passages=[];
  for(const p of nearby) for(const q of maze.adj[p.i]){
    if(q>p.i&&Maze.dist(field.cells[q],cell)<3.2) passages.push([p,field.cells[q]]);
  }
  passages.sort((a,b)=>a[0].i-b[0].i||a[1].i-b[1].i);
  // The local graph, absolute coordinates and wall face determine the artwork.
  // Growing elsewhere in the maze therefore cannot change an existing mural.
  const key=[edge.id,cell.i,cell.x.toFixed(5),cell.y.toFixed(5),
    ...passages.map(([a,b])=>`${a.i}/${b.i}`)].join(':');
  let seed=2166136261;
  for(let i=0;i<key.length;i++) seed=Math.imul(seed^key.charCodeAt(i),16777619);
  return {key,seed:seed>>>0,cell,passages};
}

function paintGallery(ctx,{seed,cell,passages}) {
  const size=256,mid=size/2,tau=Math.PI*2;
  let n=seed;
  const roll=()=>((n=Math.imul(n,1664525)+1013904223>>>0)/4294967296);
  const range=(a,b)=>a+(b-a)*roll();
  const pick=items=>items[Math.floor(roll()*items.length)];
  const palettes=[
    ['#ecdfc2','#202d44','#b34530','#c9a34c'],['#e0e6d8','#175657','#c46030','#91a2b7'],
    ['#e5d7c9','#3e254a','#ae454a','#a49b6d'],['#d8ded8','#243f69','#b95b34','#738f80'],
    ['#182b36','#eccba1','#dd7254','#71b3a4'],['#27233b','#f6dfa3','#eb9baa','#7a8cdb'],
    ['#f4efdf','#252421','#e6b331','#9e3029'],['#e6edf1','#1d398d','#eb6047','#e4b359'],
    ['#c04c35','#f5dfac','#2f3938','#eaa753'],['#e4c3a4','#3c5136','#924939','#f6e9c9'],
    ['#eae4d6','#454749','#9f9e94','#c9c4b4'],['#183d3b','#eac09e','#da985c','#8cbcb1'],
    ['#e0c9d8','#543458','#253b67','#e8a63e'],['#f2d9a1','#293753','#17878c','#e76e54']
  ];
  // A regional palette is only one of the possibilities; individual galleries
  // can be monochrome, inverted, or use a different set of pigments.
  const region=(Math.floor(cell.x/7)*31+Math.floor(cell.y/7)*17)>>>0;
  const colors=(roll()<.25?palettes[region%palettes.length]:pick(palettes)).slice();
  if(roll()<.18)[colors[0],colors[1]]=[colors[1],colors[0]];
  if(roll()<.15)colors[2]=colors[3]=colors[1];
  const [paper,ink,accent,gold]=colors;
  const pigments=[ink,accent,gold];
  ctx.globalAlpha=1;ctx.fillStyle=paper;ctx.fillRect(0,0,size,size);
  ctx.lineCap='round';ctx.lineJoin='round';
  const angle=range(0,tau),twist=range(-1.8,1.8),zoom=range(26,39);
  const ox=range(98,158),oy=range(98,158),transform=Math.floor(roll()*5);
  const point=(x,y)=>{
    const dx=x-cell.x,dy=y-cell.y,r=Math.hypot(dx,dy),a=Math.atan2(dy,dx)+angle;
    let u=Math.cos(a)*r,v=Math.sin(a)*r;
    if(transform===0){u=Math.cos(a+r*twist)*r;v=Math.sin(a+r*twist)*r}
    if(transform===1){u=Math.cos(a*2+r*twist)*r;v=Math.sin(a*2+r*twist)*r}
    if(transform===2){u+=.8*Math.sin(v*1.7+angle);v+=.5*Math.sin(u*2.4)}
    if(transform===3){u=Math.cos(a)*Math.sqrt(r)*1.7;v=Math.sin(a)*Math.sqrt(r)*1.7}
    if(transform===4){u*=.65;v*=1.2;u+=v*.35}
    return [ox+u*zoom,oy+v*zoom];
  };
  const line=(points,color,width)=>{
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();
    points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.stroke();
  };
  const dot=(x,y,r,color)=>{ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.fill()};
  const polygon=(points,color)=>{
    ctx.fillStyle=color;ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.fill();
  };
  const arc=(x,y,r,start,end,color,width)=>{
    ctx.beginPath();ctx.arc(x,y,r,start,end);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
  };
  const graph=passages.map(([a,b])=>({a,b,points:Array.from({length:15},(_,i)=>point(a.x+(b.x-a.x)*i/14,a.y+(b.y-a.y)*i/14))}));
  const style=Math.floor(roll()*8);
  const density=range(.65,1.45),weight=range(1.3,5.5);
  ctx.save();
  // Some works have open edges, others have a contained field or medallion.
  const margin=pick([8,14,22,34]);
  if(roll()<.25){ctx.beginPath();ctx.arc(mid,mid,mid-margin,0,tau);ctx.clip()}
  else {ctx.beginPath();ctx.rect(margin,margin,size-2*margin,size-2*margin);ctx.clip()}
  if(style===0){
    // Cartographic fragments, from sparse diagrams to broad enamel ribbons.
    const mapStyle=pick(['outline','ribbon','fine','constellation']);
    if(roll()<.45){
      ctx.globalAlpha=.23;
      const gap=range(12,32);
      for(let r=gap;r<170;r+=gap)arc(ox,oy,r,0,tau,ink,.9);
      ctx.globalAlpha=1;
    }
    for(const {points} of graph){
      const color=pick([ink,ink,accent,gold]);
      if(mapStyle==='outline'){line(points,ink,weight+5);line(points,paper,weight+2)}
      if(mapStyle==='ribbon'){line(points,gold,weight*3.2);line(points,color,weight*1.9)}
      if(mapStyle==='fine')line(points,color,range(.8,2.1));
      if(mapStyle==='constellation'){line(points,color,.9);dot(...points[0],range(1.4,4.8),color)}
    }
    if(roll()<.7)dot(...point(cell.x,cell.y),range(2,8),accent);
  }else if(style===1){
    // Interference can be straight, radial, or orbital, with widely varying periods.
    ctx.translate(ox,oy);ctx.rotate(angle);ctx.scale(range(.8,1.2),range(.8,1.2));
    const waveScale=range(7,36),frequency=range(.025,.08),period=range(5,15),waves=Math.floor(range(1,4));
    const radial=roll()<.5;
    for(let k=0;k<waves;k++){
      ctx.globalAlpha=range(.55,1);
      for(let i=-170;i<170;i+=period){
        if(radial&&i<=period)continue;
        const points=[];
        for(let t=0;t<=tau+.06;t+=.06){
          const phase=t+i*.039+k*1.9;
          if(radial){const r=i+waveScale*Math.sin(phase*3)+waveScale*.5*Math.sin(t*5+k);points.push([r*Math.cos(t),r*Math.sin(t)])}
          else {const x=(t/tau-.5)*410,y=i+waveScale*Math.sin(x*frequency+i*.025+k*2)+.4*waveScale*Math.sin(x*frequency*.53+i*.09);points.push([x,y])}
        }
        line(points,pigments[k%3],range(.65,2.7));
      }
    }
  }else if(style===2){
    // Inscriptions vary from individual sigils to a grid or a circular codex.
    const count=pick([4,9,16,25,36]),columns=Math.sqrt(count),step=202/columns;
    const orbit=roll()<.38,stagger=roll()<.5,scale=range(.25,.46)*step;
    for(let i=0;i<count;i++){
      const {a,b}=graph[i%Math.max(1,graph.length)]||{a:cell,b:cell};
      const direction=Math.atan2(b.y-a.y,b.x-a.x)+angle;
      const t=i/count*tau;
      const x=orbit?mid+Math.cos(t)*85:27+(i%columns+.5)*step+(stagger&&Math.floor(i/columns)%2?step*.16:0);
      const y=orbit?mid+Math.sin(t)*85:27+(Math.floor(i/columns)+.5)*step;
      ctx.save();ctx.translate(x,y);ctx.rotate(direction);
      const glyph=pick([0,1,2,3]);
      if(glyph===0){line([[-scale,scale],[0,0],[scale,scale*.4]],ink,weight);line([[0,0],[0,-scale]],ink,weight)}
      if(glyph===1){arc(0,0,scale*.78,.2,Math.PI*1.6,ink,weight);line([[0,0],[scale,-scale]],accent,weight)}
      if(glyph===2){polygon([[0,-scale],[scale,0],[0,scale],[-scale,0]],ink);dot(0,0,scale*.39,paper)}
      if(glyph===3){line([[-scale,-scale],[-scale,scale],[scale,scale],[scale,-scale]],ink,weight);line([[-scale,0],[scale,0]],gold,weight)}
      if(roll()<.65)dot(scale*.7,-scale*.8,Math.max(1.2,scale*.15),accent);
      ctx.restore();
    }
  }else if(style===3){
    // Geometric compositions range from spare hard-edge shapes to layered grids.
    const count=pick([5,9,18,32]);
    const layout=pick(['grid','diagonal','scattered']);
    for(let i=0;i<count;i++){
      let x=range(12,244),y=range(12,244),w=range(24,108)*density,h=w*range(.35,1.3);
      if(layout==='grid'){const grid=Math.ceil(Math.sqrt(count));w=220/grid;x=18+(i%grid+.5)*w;y=18+(Math.floor(i/grid)+.5)*w;h=w}
      if(layout==='diagonal'){x=18+i/count*220;y=x+range(-45,45)}
      ctx.save();ctx.translate(x,y);ctx.rotate(layout==='grid'?pick([0,Math.PI/2]):range(-Math.PI,Math.PI));
      const color=pick(colors),shape=pick([0,1,2,3,4]);
      ctx.fillStyle=color;
      if(shape===0)ctx.fillRect(-w/2,-h/2,w,h);
      if(shape===1)dot(0,0,w*.46,color);
      if(shape===2)polygon([[-w/2,h/2],[w/2,h/2],[range(-w/2,w/2),-h/2]],color);
      if(shape===3){ctx.beginPath();ctx.arc(0,0,w*.5,0,Math.PI);ctx.fill()}
      if(shape===4){for(let r=w*.16;r<w*.5;r+=weight+3)arc(0,0,r,0,tau,color,weight)}
      ctx.restore();
    }
  }else if(style===4){
    // Tessellated regions use the actual local Voronoi polygons.
    const cells=[...new Set(passages.flat())];
    const outline=roll()<.6;
    for(const p of cells){
      const vertices=[...new Set(p.sides.flatMap(e=>[e.a,e.b]))].sort((a,b)=>Math.atan2(a.y-p.y,a.x-p.x)-Math.atan2(b.y-p.y,b.x-p.x));
      const points=vertices.map(v=>point(v.x,v.y));
      polygon(points,pick(colors));
      if(outline)line([...points,points[0]],paper,range(1.5,4));
      if(roll()<.25)dot(...point(p.x,p.y),range(2,8),ink);
    }
    if(roll()<.65)for(const {points} of graph)line(points,ink,range(.8,2.6));
  }else if(style===5){
    // Harmonic curves encode the angular distribution of passages in a rosette.
    const bearings=passages.slice(0,12).map(([a,b])=>Math.atan2(b.y-a.y,b.x-a.x));
    const lobes=pick([3,4,5,6,7,9]),rings=pick([5,9,17,32]);
    const eccentricity=range(.55,1.15),phase=range(0,tau),orbit=roll()<.35;
    const drift=range(3,22);
    for(let i=1;i<=rings;i++){
      const points=[];
      for(let t=0;t<=tau+.025;t+=.025){
        const r=i/rings*110*(.65+.24*Math.cos(lobes*t+phase+i*.12)+.09*Math.sin(t*3+angle));
        const cx=orbit?Math.sin(i*.7)*drift:0,cy=orbit?Math.cos(i*.7)*drift:0;
        points.push([ox+cx+r*Math.cos(t),oy+cy+r*Math.sin(t)*eccentricity]);
      }
      line(points,pick(pigments),range(.8,2.6));
    }
    for(const bearing of bearings){const r=range(55,99);dot(ox+Math.cos(bearing)*r,oy+Math.sin(bearing)*r,range(1,4),accent)}
  }else if(style===6){
    // Layered fossils: broad translucent contours reveal older-looking traces.
    for(let k=0;k<3;k++)for(const {points} of graph){
      const dx=range(-8,8),dy=range(-8,8);
      ctx.globalAlpha=range(.12,.4);
      line(points.map(([x,y])=>[x+dx,y+dy]),pigments[k],range(5,22));
    }
    ctx.globalAlpha=.85;
    for(const {points} of graph)line(points,ink,range(.7,1.8));
  }else{
    // A maze-derived musical score: each bearing becomes a vertical mark.
    const count=pick([7,13,22,36]),gap=230/count,mode=roll()<.5;
    const layout=pick(['vertical','horizontal','diagonal','radial']);
    ctx.translate(mid,mid);
    ctx.rotate(layout==='horizontal'?Math.PI/2:layout==='diagonal'?angle:0);
    ctx.translate(-mid,-mid);
    for(let i=0;i<count;i++){
      const edge=graph[i%Math.max(1,graph.length)],a=edge?.a||cell,b=edge?.b||cell;
      const bearing=Math.atan2(b.y-a.y,b.x-a.x)+angle,x=13+(i+.5)*gap,h=40+Math.abs(Math.sin(bearing))*170;
      ctx.fillStyle=pick(pigments);
      const y=mode?mid-h/2:range(12,80);
      ctx.save();
      if(layout==='radial'){
        ctx.translate(mid,mid);ctx.rotate(i/count*tau);ctx.translate(-x,-mid);
      }
      ctx.fillRect(x-gap*range(.12,.45),y,gap*range(.18,.85),h);
      if(roll()<.4)dot(x,y,Math.min(gap*.5,7),gold);
      if(roll()<.6)line([[x,22],[x,234]],paper,range(.7,1.8));
      ctx.restore();
    }
  }
  ctx.restore();ctx.globalAlpha=1;
  // Presentation varies too: thin frames, corner marks, or no ornament.
  if(roll()<.3){ctx.strokeStyle=ink;ctx.lineWidth=1;ctx.strokeRect(margin-3,margin-3,size-2*margin+6,size-2*margin+6)}
  if(roll()<.45)for(let i=0;i<32;i++)if(seed&(1<<i)){
    ctx.fillStyle=ink;ctx.fillRect(18+i*6.8,245,3,2);
  }
  for(let i=0;i<1250;i++){
    ctx.fillStyle=roll()<.5?'rgba(24,20,13,.04)':'rgba(255,255,255,.10)';
    ctx.fillRect(roll()*size,roll()*size,1+roll()*2,1+roll()*2);
  }
}

function WalkRenderer(canvas,isGarden=false) {
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:true});
  if(!gl) throw Error('3D Walk needs WebGL 2. The map is still available.');
  const program=gl.createProgram();
  function shader(type,source) {
    const s=gl.createShader(type);
    gl.shaderSource(s,'#version 300 es\nprecision highp float;\n'+source);
    gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
    gl.attachShader(program,s);
    gl.deleteShader(s);
  }
  // Geometry uses plan x/y and height z. A strip follows a wall, and
  // each plant grows from an anchor in the same coordinate system.
  const common=`
    uniform highp sampler3D volume;
    uniform sampler2D trails;
    uniform vec2 origin;
    uniform float seconds;
    float noiseAt(vec3 p){return textureLod(volume,p/64.,0.).r;}
  `;
  const profile=isGarden?`
    float wear(vec2 p){
      vec2 warp=vec2(noiseAt(vec3(p*6.,.5)),noiseAt(vec3(p*7.,7.5)))-.5;
      float fine=noiseAt(vec3(p*32.,3.));
      vec2 uv=(p+warp*.071+.019*(fine-.5)-origin)/12.+.5;
      return max(0.,textureLod(trails,uv,0.).r+.105*(fine-.5));
    }
    float crest(vec2 p){
      return .84+.12*sin(p.x*3.+p.y*2.)+.074*cos(p.y*5.-p.x*3.)+.06*noiseAt(vec3(p*7.,2.));
    }
    vec3 stone(vec2 p,vec2 n,float h){
      float z=h*crest(p);
      float r=.068+.013*sin(dot(p,vec2(8.,7.))+h*11.)+.014*cos(p.x*15.-p.y*4.-h*6.);
      r+=.082*exp(-h*13.);
      r*=sqrt(max(0.,1.-pow(h,13.)));
      return vec3(p+n*r+.017*sin(p.yx*8.+h*vec2(5.,7.)),z);
    }
  `:`
    vec3 stone(vec2 p,vec2 n,float h){
      // A round end and a small radius on the top catch light at turns.
      float t=clamp((h-.96)*25.,0.,1.);
      float r=.068-.03*(1.-sqrt(max(0.,1.-t*t)));
      return vec3(p+n*r,h*.75);
    }
  `;
  shader(gl.VERTEX_SHADER,common+profile+`
    layout(location=0) in vec3 pos;
    layout(location=1) in vec2 normal;
    layout(location=2) in vec3 tag;
    layout(location=3) in vec4 tint;
    layout(location=4) in vec4 endpoints;
    layout(location=5) in vec4 normals;
    layout(location=6) in vec4 gallery;
    uniform vec3 eye;
    uniform vec4 rotation;
    uniform vec2 lens;
    uniform bool baking;
    out vec4 pigment;
    out vec3 world,label,sun;
    out vec2 N,muralUV;
    flat out float muralLayer;
    void main(){
      label=tag; pigment=tint; N=normal; world=pos;
      muralLayer=gallery.x;
      muralUV=vec2(0.,0.);
      if(tag.x>0. && tag.z==0.){
        label=vec3(float(gl_VertexID%2),float(gl_VertexID/2),tag.x);
      }
      if(tag.z==-5.){gl_Position=vec4(pos.xy,1.,1.);return;}
      if(label.z==0.){
        vec2 p=mix(endpoints.xy,endpoints.zw,pos.x);
        N=mix(normals.xy,normals.zw,pos.x);
        world=stone(p,N,pos.z);
        label.x=pos.z;
        muralUV=vec2((mix(gallery.y,gallery.z,pos.x)-.5)*gallery.w+.5,(pos.z-.16)/.67);
      }${isGarden?`else if(label.z==1.){
        // Individual blades with splayed bases and bent tips. Each tuft
        // uses one instance and immutable seeds for the surrounding blades.
        float k=float(gl_VertexID/3);
        vec3 seed=fract(vec3(pos.xy*32.,normal.x)+vec3(.4142,.2417,.6361)*k);
        seed=fract((seed+seed.yxz)*vec3(13.27,18.56,8.32)+seed.zxy);
        vec2 root=pos.xy+(seed.xy-.5)*normal.y;
        float press=smoothstep(.02,.395,wear(root));
        vec2 axis=vec2(cos(k+normal.x),sin(k+normal.x));
        float w=.0012+.00172*seed.z;
        float top=gl_VertexID%3==2?1.:0.;
        float h=tint.w*(seed.z*.75+.28);
        vec2 bend=axis.yx*vec2(-1.,1.)*(.24+press*.22)+vec2(.18+.13*sin(seconds*1.9+root.x*6.+root.y*4.),.1);
        world=vec3(root+h*top*bend+axis*w*(float(gl_VertexID%3)*2.-1.)*(1.-top),h*top*(1.-press));
        if(press>=.98) world.z=-.02;
        pigment.rgb=mix(pigment.rgb,vec3(.89,.74,.33),.35*press);
        pigment.rgb=tint.rgb*mix(vec3(.22,.36,.095),vec3(.78,.838,.298),top*(.58+.42*seed.y));
        label.y=top;
      }else if(label.z>0.){
        // The same wear map that reveals soil presses the grass down.
        // Height and density both decrease with sustained use.
        float h=label.y;
        float press=label.z<=5.?smoothstep(.055,.49,wear(pos.xy)):0.;
        vec2 axis=vec2(cos(normal.x),sin(normal.x));
        float sway=sin(seconds*1.35+pos.x*6.+pos.y*3.)*.048;
        world.z+=tint.a*h*(1.-press);
        world.xy+=normal.y*(label.x-.5)*axis+h*h*abs(tint.a)*(vec2(sway,.026)+axis.yx*.13);
        if(label.z>=6.) world.z+=crest(pos.xy);
        if(label.z==8.)world.xy+=vec2(-axis.y,axis.x)*(h-.5)*.43;
        if(label.z==6.) world.xy+=vec2(axis.y,-axis.x)*sin(h*3.14)*.022;
        if(press>.96) world.z=-.01;
      }else if(tag.z==-9.){
        world.xy+=normal.x*tag.x*vec2(-rotation.y,rotation.x);
        world.xy+=.045*sin(vec2(tint.w,tint.w*5.)+seconds*vec2(.38,.6));
        world.z+=normal.x*tag.y+.058*sin(seconds*.52+tint.w);
      }`:""}
      sun=vec3((world.xy-origin-vec2(.42,-.37)*world.z)/12.+.5,.94-world.z*.55);
      if(baking){gl_Position=vec4(sun*2.-1.,1.);return;}
      vec3 d=world-eye;
      float f=dot(d.xy,rotation.xy);
      float z=f*rotation.z+d.z*rotation.w;
      gl_Position=vec4(dot(d.xy,vec2(-rotation.y,rotation.x))/lens.x,
        (d.z*rotation.z-f*rotation.w)/lens.y,z*1.001-.023,z);
    }`);
  const fragment=common+`
    in vec3 world,label,sun;
    in vec2 N,muralUV;
    flat in float muralLayer;
    uniform highp sampler2DArray murals;
    vec3 wallArt(vec3 base){
      if(muralLayer<1. || any(lessThan(muralUV,vec2(0.))) || any(greaterThan(muralUV,vec2(1.)))) return base;
      vec3 art=texture(murals,vec3(muralUV.x,1.-muralUV.y,muralLayer-1.)).rgb;
      return art*(.8+.2*base);
    }
    in vec4 pigment;
    out vec4 color;
    uniform vec3 eye;
    uniform vec4 rotation;
    uniform vec2 lens;
    uniform sampler2D plants,plan,marks;
    uniform highp sampler2DShadow shade;
    uniform bool baking;
    float noise3(vec3 p){return texture(volume,p/64.).r;}
    float fbm(vec3 p){
      return .55*noise3(p)+.26*noise3(p*2.1)+.13*noise3(p*4.3)+.06*noise3(p*8.7);
    }
    float grain(vec2 p){
      vec3 q=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
      q+=dot(q,q.yzx+33.33);
      return fract((q.x+q.y)*q.z)-.5;
    }
  `;
  const neutral=`
    uniform bool robot;
    const vec3 cobalt=vec3(.1569,.3529,.9804);
    uniform int links;
    // xy and zw are observed passage endpoints. x of info is distance
    // along that candidate, y its status and z marks its first waypoint.
    uniform vec4 link[16];
    uniform vec3 info[16];
    const vec3 paper=vec3(.98,.977,.961);
    float beam(float d,float w){return 1.-smoothstep(w,w+max(fwidth(d),.0003),abs(d));}
    vec3 overlay(vec2 p,vec3 c){
      for(int i=0;i<16;i++){
        if(i>=links) break;
        vec2 a=link[i].xy,b=link[i].zw;
        vec2 v=normalize(b-a),u=p-a;
        float x=dot(u,v),y=dot(u,vec2(-v.y,v.x)),len=length(b-a);
        float t=x+info[i].x;
        float radial=length(p-b);
        float d=length(u-v*clamp(x,0.,len));
        bool chosen=info[i].y>0.;
        vec3 ink=chosen?cobalt:vec3(.23,.24,.26);
        float dash=chosen?1.:step(.39,fract(t*11.));
        float dotSize=info[i].z>.5?.055:.024;
        float mark=beam(radial-dotSize,.0035)+beam(radial,.008);
        float path=beam(d,chosen?.006:.003)*dash*smoothstep(dotSize*.8,dotSize,radial);
        if(chosen && x>0. && x<len){
          float tip=fract(t*2.8-seconds*.78);
          float bar=abs(tip-.55+abs(y)*8.);
          float arrow=(1.-smoothstep(.019,.042,bar))*(1.-smoothstep(.028,.038,abs(y)));
          arrow*=smoothstep(.06,.12,min(x,len-x));
          path=max(path,arrow)*smoothstep(.045,.055,x);
        }
        float halo=exp(-d*43.)*(chosen?.44:.11);
        c=mix(c,ink,halo*.58);
        c=mix(c,ink,clamp(max(path,mark),0.,1.));
      }
      return c;
    }
    // Surface samples are attached to world space, so they stay fixed as
    // the camera pans. A rolling range measurement lights nearby returns.
    vec3 sensor(vec2 uv,float dist){
      vec3 p=world;
      float range=length(p.xy-eye.xy);
      // On the bright floor a second pulse keeps the sweep visible
      // in short corridors while the first is beyond the nearest wall.
      float phase=seconds*.91+1.25;
      float wave=range-mod(phase,3.95);
      float echo=range-mod(phase+1.975,3.95);
      wave=min(abs(wave),abs(echo));
      // No planned links during manual walking, pause or Auto-solve.
      float flash=links>0?exp(-abs(wave)*16.):0.;
      float pulse=links>0?beam(wave,.005):0.;
      const vec3 ice=vec3(.72,.86,1.);
      vec3 c;
      if(label.z< -3.5){
        vec2 grid=abs(fract(p.xy*5.+.5)-.5);
        vec2 ticks=1.-smoothstep(vec2(.0),max(fwidth(p.xy*5.)*1.3,vec2(.006)),grid);
        float ao=texture(plan,uv).a;
        float gridInk=.079*(ticks.x+ticks.y)+.42*ticks.x*ticks.y+.03*grain(p.xy*530.);
        float scan=.23*flash+.43*pulse;
        float grit=noise3(world*85.)-.5;
        vec2 track=texture(trails,uv+grit*.0015).rg;
        float gold=smoothstep(.0,.48,track.r)*(.68+track.r*.41+grit*.32);
        float personal=smoothstep(.05,.88,track.g);
        c=vec3(.946,.943,.917);
        c=mix(c,vec3(1.,.68,.12),min(1.,gold*1.56));
        c=mix(c,vec3(.22,.45,.93),.72*personal);
        c*=1.-.37*ao;
        c-=vec3(.83,.81,.77)*gridInk;
        c=mix(c,cobalt,scan);
        vec4 paint=texture(marks,uv);
        c=mix(c,paint.rgb,paint.a);
        c=overlay(p.xy,c);
      }else{
        vec2 n=normalize(N);
        float facing=abs(dot(n,normalize(eye.xy-p.xy)));
        float side=.5+.5*dot(n,vec2(.8,-.6));
        float height=p.z/.75;
        float rim=pow(1.-facing,3.);
        float border=min(.75-p.z,p.z);
        float layer=abs(fract(p.z*40.+.5)-.5);
        float pitch=dot(p.xy,vec2(n.y,-n.x))*44.;
        // Sample a wider band on curved wall ends.
        if(fwidth(n.x)+fwidth(n.y)>.001) pitch=atan(n.y,n.x)*3.;
        float column=abs(fract(pitch+.5)-.5);
        float fade=1.-smoothstep(.18,.76,fwidth(pitch));
        float dotField=beam(column,.038)*beam(layer,.039)*fade;
        float stripe=beam(layer,.009);
        float line=beam(border,.0027);
        float bounce=exp(-border*18.);
        float speck=grain(floor(vec2(pitch,p.z*40.)+.5));
        float light=.38+.57*side+.32*rim;
        // Keep the map's black wall silhouette, including during a scan.
        vec3 wall=mix(vec3(.025,.027,.025),vec3(.133,.137,.127),side);
        c=wall*(.8+.33*height);
        c+=ice*(light*(.092*stripe+(.6+.58*speck)*dotField)+.12*bounce+.47*rim);
        const vec3 sweep=vec3(.27,.62,1.);
        c+=ice*.5*line+sweep*1.55*(.097*flash+.19*pulse+flash*(.84*dotField+.26*stripe));
        c+=vec3(.026)*exp(-abs(p.z-.38)*10.);
        c=wallArt(c);
      }
      float mist=smoothstep(.85,4.2,dist);
      if(label.z> -3.5) mist*=.24;
      return mix(c,paper,mist)+grain(gl_FragCoord.xy)*.012;
    }
    uniform vec3 player;
    const vec3 orange=vec3(1.,.357,.102);
    void main(){
      if(baking){color=vec4(1.);return;}
      if(label.z < -4.5){
        float up=(rotation.w+world.y*lens.y*rotation.z)/length(vec3(world.xy*lens,1.));
        vec3 sky=mix(paper,vec3(.81,.85,.89),smoothstep(.0,.74,up));
        color=vec4(sky,1.);
        return;
      }
      if(label.z > -3.5 && label.z < -1.5){
        // Match the plan's concentric goal and the other players' dots.
        float r=length(label.xy);
        float aa=max(.002,fwidth(r)*.5);
        float ring=smoothstep(.33-aa,.33+aa,r)-smoothstep(.54-aa,.54+aa,r);
        vec3 ink=label.z < -2.5?mix(orange,paper,ring):pigment.rgb;
        ink=mix(ink,paper,smoothstep(.79-aa,.79+aa,r));
        color=vec4(ink,1.-smoothstep(.91-aa,.91+aa,r));
        return;
      }
      vec2 uv=(world.xy-origin)/12.+.5;
      float dist=distance(eye,world);
      if(robot){color=vec4(sensor(uv,dist),1.);return;}
      float fog=smoothstep(.5,5.,dist)*.84;
      vec3 base;
      if(label.z < -3.5){
        // Two independent masks preserve the personal trace on shared routes.
        // Slight variation at the edges keeps the wear from looking painted.
        float grit=noise3(world*145.)-.5;
        vec2 jitter=vec2(noise3(world*7.),noise3(world*8.+4.))-.5;
        vec2 track=texture(trails,uv+(jitter*.026+grit*.012)/12.).rg;
        float gold=smoothstep(.035,.35,track.r)*(.57+.43*track.r);
        base=mix(vec3(.756,.748,.718),vec3(.974,.688,.235),gold);
        base=mix(base,player,.79*smoothstep(.04,.88,track.g));
        vec4 paint=texture(marks,uv);
        base=mix(base,paint.rgb,paint.a);
        base+=.037*grit+.011*(noise3(world*19.)-.5);
        // Soft contact shading anchors walls without outlining the floor.
        float contact=texture(plan,uv,.45).a;
        float sunlit=0.;
        for(int i=-2;i<=2;i++)for(int j=-2;j<=2;j++)
          sunlit+=texture(shade,sun+vec3(float(i)*.0012,float(j)*.0012,-.003))*.04;
        base*=mix(vec3(.832,.855,.888),vec3(1.04,1.035,1.015),sunlit)*(1.-.57*contact);
      }else{
        vec2 normal=normalize(N);
        float facing=dot(normal,normalize(vec2(.42,-.37)));
        float top=smoothstep(.96,1.,label.x);
        float corner=textureLod(plan,uv+normal*.015,2.4).a;
        float foot=exp(-world.z*17.);
        base=mix(vec3(.637,.672,.7),vec3(1.,.989,.958),.5+.5*facing);
        base*=.978+.047*label.x-.42*corner-.29*foot;
        // Separate overlapping walls even when they face the same light.
        base*=.865+.135*smoothstep(.05,1.07,dist);
        base*=.69+.31*smoothstep(.0,.012,world.z);
        base=mix(wallArt(base),vec3(1.),top*.86);
      }
      color=vec4(mix(base,paper,fog)+grain(gl_FragCoord.xy)*.009,1.);
    }`;
  const garden=profile+`
    float canopy(vec2 p){
      vec2 gust=.028*vec2(sin(seconds*.62+p.y*4.),cos(seconds*.71+p.x*5.));
      float sunfleck=fbm(vec3((p+gust)*4.3,8.9));
      return smoothstep(.33,.52,sunfleck);
    }
    float sunlight(){
      float s=0.;
      for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)
        s+=texture(shade,sun+vec3(float(i)*.0006,float(j)*.0006,-.003))/9.;
      return s*(.34+.66*canopy(world.xy-vec2(.42,-.37)*world.z));
    }
    vec3 sky(vec3 ray){
      vec3 c=mix(vec3(1.,.965,.78),vec3(.29,.73,.83),smoothstep(.0,.72,ray.z));
      vec3 p=ray*(5./max(.06,ray.z));
      float cloud=fbm(p+vec3(seconds*.018,0.,5.));
      c=mix(c,vec3(1.,1.,.95),.85*smoothstep(.52,.76,cloud));
      return c+vec3(1.,.83,.53)*pow(max(0.,dot(ray,normalize(vec3(.53,-.47,1.)))),19.);
    }
    void main(){
      vec4 plant=vec4(0.);
      if(label.z>1.5){
        float k=floor(label.z-.5);
        vec2 tile=vec2(mod(k,4.),floor(k/4.));
        plant=texture(plants,(tile+vec2(label.x,1.-label.y))/vec2(4.,2.));
        if(plant.a<.34) discard;
        plant.rgb/=plant.a;
      }
      if(baking){color=vec4(1.);return;}
      if(label.z< -4.5 && label.z> -5.5){
        vec2 v=world.xy*lens;
        vec2 dir=rotation.xy*(rotation.z-v.y*rotation.w)+vec2(-rotation.y,rotation.x)*v.x;
        color=vec4(sky(normalize(vec3(dir,rotation.w+v.y*rotation.z))),1.);
        return;
      }
      float dist=distance(eye,world);
      float fog=1.-exp(-.10*max(0.,dist-.55)-.034*dist*dist);
      float z=world.z;
      vec2 xy=world.xy,uv=(xy-origin)/12.+.5;
      vec3 view=normalize(eye-world);
      if(label.z< -8.5){
        float r=length(label.xy);
        float intensity=.72+.28*sin(pigment.w+seconds*1.1);
        color=vec4(vec3(1.,.92,.55)*(exp(-r*r*17.)+.19*exp(-r*r*5.))*intensity
            *smoothstep(.13,.39,dist)*(1.-fog),1.);
        return;
      }
      if(label.z> -3.5 && label.z< -1.5){
        float r=length(label.xy);
        if(r>1.)discard;
        if(label.z< -2.5){
          float a=1.-smoothstep(.29,.32,r);
          vec3 orb=mix(vec3(1.,.28,.03),vec3(1.,.65,.095),1.-smoothstep(.0,.28,r));
          orb+=vec3(.15,.3,.25)*exp(-120.*dot(label.xy-vec2(-.07,.11),label.xy-vec2(-.07,.11)));
          color=vec4(orb,max(a,.86*exp(-4.*r*r)));
        }else color=vec4(mix(pigment.rgb,vec3(1.),smoothstep(.8,.88,r)),1.);
        return;
      }
      float light=sunlight();
      vec3 base;
      float ambient=1.;
      float ao=texture(plan,uv).a;
      if(label.z>.5){
        base=label.z<1.5?pigment.rgb:plant.rgb*pigment.rgb;
        ambient=.74+.32*label.y;
        if(label.z<5.5) ambient*=1.-ao*.46;
        if(label.z>5.5) ambient*=.89+.18*noise3(world*17.);
        light=.85*light+.15*smoothstep(.51,1.,z);
        if(label.z>2.5&&label.z<4.5)light=max(.48,light);
        if(label.z>=7.) light=max(.26+.49*label.y,light);
      }else if(label.z< -3.5){
        float band=wear(xy);
        float leaf=fbm(world*34.);
        float sand=noise3(world*185.);
        float large=fbm(world*7.);
        vec3 meadow=mix(vec3(.162,.274,.126),vec3(.616,.682,.234),leaf*.65+large*.35);
        meadow=mix(meadow,vec3(.688,.63,.276),smoothstep(.05,.32,band)*.77);
        vec3 earth=mix(vec3(.45,.267,.137),vec3(.82,.61,.36),large+.32*(leaf-.5));
        vec3 path=mix(earth,vec3(.98,.716,.366),smoothstep(.57,.98,band)*(.84+.15*leaf));
        base=mix(meadow,path,smoothstep(.22,.43,band));
        base+=(sand-.5)*.124+(leaf-.5)*.20+.09*(large-.5);
        float pebbles=smoothstep(.77,.9,noise3(world*67.))*(1.-smoothstep(.73,.96,band));
        base+=pebbles*(leaf-.46)*1.35;
        base+=vec3(.36,.29,.175)*pow(max(0.,dot(view,normalize(vec3(-.53,.47,1.)))),14.)*smoothstep(.74,1.,band);
        ambient=.94-ao*.65;
        // Dry leaves and small stones collect at the edges of the bare track.
        vec2 grid=xy*12.,cell=floor(grid);
        float scatter=grain(cell);
        vec2 stone=fract(grid)-.5+.28*vec2(grain(cell+.17),grain(cell+.65));
        float a=scatter*23.;
        vec2 chips=mat2(cos(a),-sin(a),sin(a),cos(a))*stone;
        float r=length(chips*vec2(4.,8.));
        if(scatter>.29 && band<.83){
          base*=.78+.22*smoothstep(.38,1.,r);
          base=mix(base,vec3(.81,.548,.207)+chips.y*.91,1.-smoothstep(.35,.49,r+abs(chips.x)*.56));
        }
        vec4 paint=texture(marks,uv);
        base=mix(base,paint.rgb,paint.a);
      }else{
        float mass=fbm(world*3.7);
        vec3 p=world+vec3(.027,.024,.057)*(mass-.5);
        float mottled=fbm(p*17.);
        float grit=noise3(p*165.);
        float bed=p.z+.007*(mottled-.5)+.013*sin(p.x*5.+p.y*3.);
        float layer=fbm(vec3(p.xy*2.6,bed*76.));
        float veins=fbm(vec3(p.xy*6.5,bed*12.));
        float erode=smoothstep(.33,.82,veins*.81+mottled*.45);
        float seam=smoothstep(.82,.976,noise3(vec3(p.xy*4.,bed*32.)));
        vec3 rock=mix(vec3(.64,.37,.226),vec3(1.,.868,.619),mass*.56+mottled*.34+layer*.29);
        rock+=.16*(layer-.5)+.124*(grit-.5)-.2*seam+.12*(erode-.5);
        float crown=smoothstep(.66,1.,label.x);
        float moss=smoothstep(.56,.74,mass*.53+mottled*.48+.14*(grit-.5)+crown*.32+.4*exp(-z*11.));
        vec3 green=mix(vec3(.095,.217,.107),vec3(.598,.682,.247),mottled*.65+grit*.35);
        base=wallArt(mix(rock,green,moss));
        vec3 n=normalize(vec3(N,crown));
        float relief=.014*mass+.011*mottled+.002*layer+.0006*grit;
        vec3 displaced=world+n*relief;
        vec3 bump=normalize(cross(dFdx(displaced),dFdy(displaced)));
        if(dot(bump,n)<0.) bump=-bump;
        n=normalize(mix(n,bump,.58));
        float diffuse=dot(n,normalize(vec3(.53,-.47,.84)));
        light*=.18+.82*smoothstep(-.08,.55,diffuse);
        float corner=texture(plan,uv+N*.012,1.).a;
        ambient=(.46+.55*smoothstep(.0,.28,z))*(1.-corner*.46)*(.92+.12*diffuse+.075*crown);
      }
      vec3 lit=base*vec3(1.21,1.143,.94)+vec3(.045,.04,.008);
      vec3 cool=base*vec3(.66,.747,.83)+vec3(.018,.038,.066);
      vec3 c=mix(cool,lit,light)*ambient;
      c+=grain(gl_FragCoord.xy)*.012;
      vec3 mist=mix(vec3(.63,.807,.727),vec3(1.,.941,.754),smoothstep(.25,1.4,z));
      color=vec4(mix(c,mist,fog),1.);
    }`;
  shader(gl.FRAGMENT_SHADER,fragment+(isGarden?garden:neutral));
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const uniform=name=>gl.getUniformLocation(program,name);
  const eye=uniform('eye'),rotation=uniform('rotation'),lens=uniform('lens');
  const player=uniform('player');
  const robot=uniform('robot'),links=uniform('links'),link=uniform('link[0]'),info=uniform('info[0]');
  function scan(plan,cells) {
    gl.uniform1i(robot,plan?1:0);
    if(!plan) return;
    const segments=[],style=[];
    for(const arm of plan.arms){
      let a=cells[plan.from],distance=0;
      for(const id of arm.path){
        if(segments.length>=64) break;
        const b=cells[id];
        segments.push(a.x,a.y,b.x,b.y);
        style.push(distance,arm.first===plan.to?1:0,distance===0?1:0);
        distance+=Maze.dist(a,b);a=b;
      }
    }
    gl.uniform1i(links,segments.length/4);
    if(segments.length){gl.uniform4fv(link,segments);gl.uniform3fv(info,style)}
  }
  const origin=uniform('origin'),time=uniform('seconds');
  function texture(name,unit,w,h) {
    const tex=gl.createTexture();
    gl.uniform1i(uniform(name),unit);
    const bind=()=>{gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,tex)};
    bind();
    const param=(k,v)=>gl.texParameteri(gl.TEXTURE_2D,k,v);
    param(gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    param(gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    param(gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    param(gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    const c=document.createElement('canvas');
    c.width=w;c.height=h;
    return {ctx:c.getContext('2d'),upload(){
      bind();
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,c);
      gl.generateMipmap(gl.TEXTURE_2D);
    }};
  }
  // Use a private seed so the artwork never consumes a maze or explorer roll.
  function seeded(n) {
    return ()=>((n=Math.imul(n,1664525)+1013904223>>>0)/4294967296);
  }
  const rand=seeded(70913);
  const noise=Uint8Array.from({length:64**3},()=>rand()*256);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_3D,gl.createTexture());
  gl.uniform1i(uniform('volume'),0);
  gl.texImage3D(gl.TEXTURE_3D,0,gl.R8,64,64,64,0,gl.RED,gl.UNSIGNED_BYTE,noise);
  gl.texParameteri(gl.TEXTURE_3D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  gl.generateMipmap(gl.TEXTURE_3D);
  const plants=isGarden&&texture('plants',1,2048,1024);
  const plan=texture('plan',2,1024,1024),marks=texture('marks',3,1024,1024);
  const trails=texture('trails',4,1024,1024);
  const muralTexture=gl.createTexture(),muralSlots=new Map();
  const muralCapacity=64;
  const muralCanvas=document.createElement('canvas');
  muralCanvas.width=muralCanvas.height=256;
  const muralContext=muralCanvas.getContext('2d');
  gl.activeTexture(gl.TEXTURE6);gl.bindTexture(gl.TEXTURE_2D_ARRAY,muralTexture);
  gl.uniform1i(uniform('murals'),6);
  gl.texStorage3D(gl.TEXTURE_2D_ARRAY,9,gl.RGBA8,256,256,muralCapacity);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  function updateGalleries(galleries){
    const keys=new Set(galleries.map(g=>g.key));
    for(const key of muralSlots.keys()) if(!keys.has(key)) muralSlots.delete(key);
    const used=new Set(muralSlots.values());
    let changed=false;
    gl.activeTexture(gl.TEXTURE6);gl.bindTexture(gl.TEXTURE_2D_ARRAY,muralTexture);
    for(const gallery of galleries){
      if(muralSlots.has(gallery.key))continue;
      let slot=0;while(used.has(slot))slot++;
      if(slot>=muralCapacity)break;
      paintGallery(muralContext,gallery);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY,0,0,0,slot,256,256,1,gl.RGBA,gl.UNSIGNED_BYTE,muralCanvas);
      muralSlots.set(gallery.key,slot);used.add(slot);changed=true;
    }
    if(changed)gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  }
  const baking=uniform('baking');
  const shadow=gl.createTexture(),target=gl.createFramebuffer();
  gl.activeTexture(gl.TEXTURE5);
  gl.bindTexture(gl.TEXTURE_2D,shadow);
  gl.uniform1i(uniform('shade'),5);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.DEPTH_COMPONENT24,2048,2048,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null);
  gl.bindFramebuffer(gl.FRAMEBUFFER,target);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,shadow,0);
  gl.drawBuffers([gl.NONE]);gl.readBuffer(gl.NONE);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  gl.enable(gl.DEPTH_TEST);

  // Botanical textures are drawn once and scattered in clusters.
  // The last three grow on the walls, clear of the worn ground.
  function botanicalAtlas(){
    const c=plants.ctx,tau=2*Math.PI;
    const palette=['#264d28','#427033','#669035','#85a539','#a7ba48','#bdc956'];
    const pick=a=>a[Math.floor(rand()*a.length)];
    const oval=(x,y,w,h,a,color)=>{
      c.fillStyle=color;c.beginPath();c.ellipse(x,y,w,h,a,0,tau);c.fill();
    };
    function leaf(x,y,a,len,w,color){
      c.save();c.translate(x,y);c.rotate(a);
      c.beginPath();c.moveTo(0,0);
      c.bezierCurveTo(-w*.3,-len*.5,-w,-len*.48,0,-len);
      c.bezierCurveTo(w,-len*.6,w*.49,-len*.2,0,0);
      c.fillStyle=color;c.fill();
      c.fillStyle='#fff7ab42';c.beginPath();c.moveTo(0,0);
      c.bezierCurveTo(w,-len*.16,w*.45,-len*.63,0,-len);c.fill();
      c.restore();
    }
    function flower(x,y,r,purple){
      const n=purple?5:9;
      for(let i=0;i<n;i++){
        const a=i*tau/n;
        oval(x+Math.cos(a)*r*.58,y+Math.sin(a)*r*.48,r*.58,r*(purple?.39:.24),a,
          pick(purple?['#9e88ed','#8974cf','#cfb5ff']:['#fffbe1','#fffffb','#fff2bf']));
      }
      oval(x,y,r*.33,r*.27,0,purple?'#fff5ca':'#ec9820');
      oval(x-r*.05,y-r*.09,r*.22,r*.12,0,'#ffe860');
    }
    function line(x,y,u,v,w,color){
      c.lineWidth=w;c.strokeStyle=color;c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke();
    }
    for(let k=3;k<=8;k++){
      c.save();c.translate(((k-1)%4)*512,k>4?512:0);
      c.beginPath();c.rect(4,4,504,504);c.clip();
      if(k===3||k===4){
        for(let i=0;i<8;i++){
          const sx=145+rand()*222,tx=sx+rand()*173-89,ty=53+rand()*283;
          line(sx,514,tx,ty,4,'#537c33');
          for(let j=0;j<6;j++){
            const t=.65*rand();
            leaf(sx+(tx-sx)*t,514+(ty-514)*t,(j%2?1:-1)*(.6+rand()*.5),57+rand()*59,21,pick(palette));
          }
          flower(tx,ty,17+rand()*22,k===4);
        }
      }else if(k===5){
        for(let i=0;i<10;i++){
          const a=(i/9-.5)*2.65,len=(.77+rand()*.23)*(407-Math.abs(a)*142);
          const x=256+rand()*45-22;
          const point=t=>[x+Math.sin(a)*t*len,515-Math.cos(a)*len*t-81*Math.sin(t*2.45)];
          const color=pick(palette.slice(1,5));
          for(let j=1;j<=23;j++){
            const t=j/23,[u,v]=point(t);
            line(...point(t-1/23),u,v,5-3*t,'#799340');
            for(const sign of [-1,1]) leaf(u,v,a+sign*(1.16-t*.53),len*(.052+.145*Math.sin(t*3.18)),19-12*t,color);
          }
        }
      }else if(k===6){
        for(let i=0;i<6;i++){
          const x=38+i*82,y=110+rand()*340;
          let u=x,v=510;
          for(let j=1;j<=21;j++){
            const nx=x+Math.sin(j*.43+i)*24,ny=510-y*j/21;
            line(u,v,nx,ny,4,'#425a21');
            const size=21+rand()*31;
            leaf(nx,ny,Math.PI+(j%2?-1:1)*(.15+rand()*.93),size,size*.75,pick(palette.slice(0,5)));
            u=nx;v=ny;
          }
        }
      }else{
        // Broken silhouettes in the canopy let patches of sky show through.
        for(let i=0;i<62;i++){
          const a=rand()*tau,r=Math.sqrt(rand());
          const x=256+Math.cos(a)*182*r,y=264+Math.sin(a)*154*r;
          const index=Math.floor(rand()*3+(1-y/512)*2);
          for(let j=0;j<27;j++){
            const dx=rand()*98-49,dy=rand()*95-47;
            const col=palette[Math.min(5,Math.max(0,index+(dy<0?1:0)-(k===8?1:0)))];
            leaf(x+dx,y+dy,rand()*tau,18+rand()*35,11+rand()*17,col);
          }
        }
      }
      c.restore();
    }
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
    plants.upload();
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,false);
  }
  if(isGarden) botanicalAtlas();
  const colors=new Map();
  const swatch=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
  function rgb(color) {
    if(!colors.has(color)) {
      swatch.fillStyle=color;swatch.fillRect(0,0,1,1);
      colors.set(color,Array.from(swatch.getImageData(0,0,1,1).data.slice(0,3),n=>n/255));
    }
    return colors.get(color);
  }
  function mesh(tinted=false) {
    const vao=gl.createVertexArray(),buffer=gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    const sizeInFloats=tinted?12:8;
    (tinted?[3,2,3,4]:[3,2,3]).forEach((size,i)=>{
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i,size,gl.FLOAT,false,sizeInFloats*4,[0,12,20,32][i]);
    });
    let count=0;
    return {
      set(data) {
        count=data.length/sizeInFloats;
        gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
        gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW);
      },
      draw(){gl.bindVertexArray(vao);gl.drawArrays(gl.TRIANGLES,0,count)}
    };
  }
  // Stream one record per strip instead of rebuilding the tessellation
  // whenever the walker crosses into a new neighbourhood.
  function wallMesh(){
    const vao=gl.createVertexArray(),buffer=gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    const strip=[];
    const heights=isGarden?[0,.08,.16,.24,.32,.4,.48,.56,.64,.72,.8,.88,.93,.97,1]:[0,.96,.98,.995,1];
    for(const h of heights){
      strip.push(0,0,h,1,0,h);
    }
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(strip),gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0,3,gl.FLOAT,false,0,0);
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    for(const i of [4,5,6]){
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i,4,gl.FLOAT,false,48,(i-4)*16);
      gl.vertexAttribDivisor(i,1);
    }
    let count=0;
    return {
      set(data){
        count=data.length/12;
        gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
        gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.DYNAMIC_DRAW);
      },
      draw(){
        gl.bindVertexArray(vao);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,strip.length/3,count);
      }
    };
  }
  function vegetation(blades=false){
    const vao=gl.createVertexArray(),buffer=gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    [3,2,1,4].forEach((n,i)=>{
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i,n,gl.FLOAT,false,40,[0,12,20,24][i]);
      gl.vertexAttribDivisor(i,1);
    });
    let count=0;
    return {
      set(data){
        count=data.length/10;
        gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
        gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW);
      },
      draw(){
        gl.bindVertexArray(vao);
        if(blades) gl.drawArraysInstanced(gl.TRIANGLES,0,3*21,count);
        else gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,count);
      }
    };
  }
  const walls=wallMesh(),ground=mesh(),markers=mesh(true),motes=isGarden&&mesh(true);
  const meadow=isGarden&&vegetation(),ivy=isGarden&&vegetation(),grass=isGarden&&vegetation(true);
  const quad=(v,a,b,c,d)=>v.push(...a,...b,...c,...a,...c,...d);
  let center,model,painted,worn;
  const sharedPaths=[];
  const localEdges=new Set();
  function build(pos,field,maze) {
    center={x:Math.round(pos.x),y:Math.round(pos.y)};
    model=maze;
    const {x,y}=center;
    const data=[],caps=new Set(),dust=[],high=[],low=[],tufts=[],galleries=[];
    localEdges.clear();
    for(const cell of field.nearby(center,5.4).sort((a,b)=>Maze.dist(center,a)-Maze.dist(center,b))){
      if(!(cell.i<maze.adj.length)||Maze.dist(center,cell)>6.1) continue;
      for(const e of cell.sides) localEdges.add(e);
      const wall=galleryWall(cell,field,maze);
      if(wall&&galleries.length<muralCapacity)galleries.push({...galleryData(cell,wall,field,maze),wall});
      if(!isGarden) continue;
      const roll=seeded(cell.i*9039+101);
      for(let i=0;i<12;i++){
        const px=cell.x+roll()-.5,py=cell.y+roll()-.5,pz=.06+roll()*.98;
        const size=.002+roll()**3*.013,phase=roll()*40;
        const vertex=(u,v)=>[px,py,pz,size,0,u,v,-9,1,1,1,phase];
        quad(dust,vertex(-1,-1),vertex(1,-1),vertex(1,1),vertex(-1,1));
      }
    }
    if(isGarden) motes.set(dust);
    updateGalleries(galleries);
    const galleryFaces=new Map(galleries.map(g=>[g.wall.id+':'+g.cell.i,g]));
    const c=plan.ctx;
    c.resetTransform();c.clearRect(0,0,1024,1024);
    const scale=1024/12;
    c.setTransform(scale,0,0,scale,512-x*scale,512-y*scale);
    c.beginPath();
    function surface(a,b,n,m,art=[0,0,0,0]) {
      data.push(a.x,a.y,b.x,b.y,n.x,n.y,m.x,m.y,...art);
    }
    for(const e of localEdges) {
      if(maze.open.has(e.id)) continue;
      const {a,b,p,q,width}=e;
      c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);
      caps.add(a);caps.add(b);
      const d=Maze.dist(p,q),n={x:(p.x-q.x)/d,y:(p.y-q.y)/d};
      const back={x:-n.x,y:-n.y};
      function art(cell,normal,start=0,end=1){
        const gallery=galleryFaces.get(e.id+':'+cell.i);
        const slot=gallery&&muralSlots.get(gallery.key);
        if(slot===undefined)return [0,0,0,0];
        const forward=(b.x-a.x)*normal.y-(b.y-a.y)*normal.x>0;
        return [slot+1,forward?start:1-start,forward?end:1-end,Math.max(1.14,width/.55)];
      }
      if(!isGarden){surface(a,b,n,n,art(p,n));surface(a,b,back,back,art(q,back));continue}
      const parts=Math.ceil(width*(Maze.dist(a,center)<3.6?14:5));
      let prev=a;
      for(let i=1;i<=parts;i++){
        const point=Maze.mix(a,b,i/parts);
        surface(prev,point,n,n,art(p,n,(i-1)/parts,i/parts));
        surface(prev,point,back,back,art(q,back,(i-1)/parts,i/parts));
        prev=point;
      }
      const roll=seeded(17821*e.id+10001);
      const axis=Math.atan2(b.y-a.y,b.x-a.x);
      for(let i=0;i<width*4;i++){
        const u=Maze.mix(a,b,roll());
        const side=roll()<.5?1:-1;
        const green=.75+.4*roll();
        const tx=u.x+side*n.x*.128,ty=u.y+side*n.y*.128;
        if(roll()<.65){
          const size=.13+roll()*.16;
          for(let j=0;j<2;j++) low.push(tx,ty,0,axis+j*1.57,size*1.42,5,green,green,green,size);
        }
        if(roll()<.48) high.push(tx,ty,0,axis+(side>0?0:Math.PI),.17+roll()*.28,6,green,green,green,-(.24+roll()*.68));
        const size=.25+roll()*.39;
        high.push(u.x,u.y,-.082,axis+roll()*.6,size,7,green,green,green,size*.56);
      }
      if(roll()<.10){
        const u=Maze.mix(a,b);
        for(let j=0;j<6;j++){
          high.push(u.x+roll()*.23-.115,u.y+roll()*.23-.115,-.16+roll()*.18,roll()*3.15,.59+roll()*.62,8,1,1,1,.55+roll()*.46);
        }
      }
    }
    // Grid jitter keeps each patch in place across local mesh rebuilds.
    if(isGarden) for(let i=x-4;i<x+4;i++) for(let j=y-4;j<y+4;j++){
      if(Math.hypot(i+.5-x,j+.5-y)>4.6)continue;
      const roll=seeded(Math.imul(i,981723)^Math.imul(j,410971)^1423);
      const density=Math.hypot(i+.5-x,j+.5-y)<3.3?13:6;
      for(let u=0;u<density;u++) for(let v=0;v<density;v++){
        const px=i+(u+roll())/density,py=j+(v+roll())/density;
        const height=.046+.055*roll(),width=.114+.032*roll();
        const green=.78+roll()*.31;
        tufts.push(px,py,0,roll()*Math.PI,width,1,green,green,green,height);
      }
      const patch=roll()>.48?3:4;
      for(let n=0;n<7;n++){
        const px=i+roll(),py=j+roll();
        for(let k=0;k<1+roll()*4;k++){
          low.push(px+roll()*.21-.1,py+roll()*.21-.1,0,roll()*Math.PI,.126+roll()*.12,patch,1,1,1,.09+roll()*.13);
        }
      }
    }
    if(isGarden){meadow.set(low);ivy.set(high);grass.set(tufts)}
    const sides=isGarden?12:36;
    const ring=Array.from({length:sides+1},(_,i)=>({x:Math.cos(i*2*Math.PI/sides),y:Math.sin(i*2*Math.PI/sides)}));
    for(const p of caps) for(let i=0;i<sides;i++) surface(p,p,ring[i],ring[i+1]);
    c.lineCap='round';
    for(let i=0;i<12;i++) {
      c.lineWidth=.12+i*.04;c.globalAlpha=.18-i*.013;c.stroke();
    }
    plan.upload();
    walls.set(data);
    const floor=(a,b)=>[x+a,y+b,0,0,0,0,0,-4];
    const sky=(a,b)=>[a,b,0,0,0,0,0,-5];
    const sheet=[];
    quad(sheet,floor(-10,-10),floor(10,-10),floor(10,10),floor(-10,10));
    sheet.push(...sky(-1,-1),...sky(3,-1),...sky(-1,3));
    ground.set(sheet);
    gl.uniform2f(origin,x,y);
    gl.uniform1i(baking,1);
    gl.activeTexture(gl.TEXTURE5);gl.bindTexture(gl.TEXTURE_2D,null);
    gl.bindFramebuffer(gl.FRAMEBUFFER,target);
    gl.viewport(0,0,2048,2048);gl.clear(gl.DEPTH_BUFFER_BIT);
    walls.draw();if(isGarden) ivy.draw();
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.bindTexture(gl.TEXTURE_2D,shadow);
    gl.uniform1i(baking,0);
  }
  function drawWear(state,walk){
    const c=trails.ctx,scale=1024/12;
    c.resetTransform();c.fillStyle='black';c.fillRect(0,0,1024,1024);
    c.setTransform(scale,0,0,scale,512-center.x*scale,512-center.y*scale);
    c.lineCap=c.lineJoin='round';
    c.globalCompositeOperation='lighten';
    function press(path,width,value,personal=false){
      for(let i=4;i>=0;i--){
        c.lineWidth=width*(1+i*.15);
        const v=Math.round(value*(1-i*.19));
        c.strokeStyle=personal?`rgb(0 ${v} 0)`:`rgb(${v} 0 0)`;
        c.stroke(path);
      }
    }
    // Only completed routes contribute to the shared wear mask.
    const privatePath=new Path2D();
    const walked=state.explored||new Set();
    if(!state.explored) for(let i=1;i<state.trail.length;i++){
      const p=state.field.cells[state.trail[i-1]],q=state.field.cells[state.trail[i]];
      walked.add(p.sides.find(e=>e.p===q||e.q===q).id);
    }
    const arms=new Map(),paths=[];
    for(const e of localEdges){
      if(!state.maze.open.has(e.id)) continue;
      const {p,q}=e;
      if(!walk.edges.has(e.id)&&walked.has(e.id)){
        privatePath.moveTo(p.x,p.y);privatePath.lineTo(q.x,q.y);
      }
      const count=state.traffic?.get(e.id);
      if(!count)continue;
      for(const point of [p,q]){
        if(!arms.has(point))arms.set(point,[]);
        arms.get(point).push(point===p?q:p);
      }
      paths.push({p,q,count});
    }
    for(const line of walk.lines){
      if(Maze.dist(line[0],center)>14)continue;
      privatePath.moveTo(line[0].x,line[0].y);
      for(const p of line) privatePath.lineTo(p.x,p.y);
    }
    if(isGarden) press(privatePath,.139,54);
    else press(privatePath,.079,230,true);
    function tangent(p,q){
      const others=arms.get(p);
      const prev=others.length===2?others.find(arm=>arm!==q):p;
      const d=.29*Maze.dist(p,q)/Maze.dist(prev,q);
      return {x:p.x+(q.x-prev.x)*d,y:p.y+(q.y-prev.y)*d};
    }
    sharedPaths.length=0;
    for(const {p,q,count} of paths){
      const {width,value}=pathWear(count);
      const m=tangent(p,q),n=tangent(q,p);
      const path=new Path2D();
      path.moveTo(p.x,p.y);path.bezierCurveTo(m.x,m.y,n.x,n.y,q.x,q.y);
      press(path,width,value);
      if(!isGarden) sharedPaths.push({path,width});
    }
    c.globalCompositeOperation='source-over';
    trails.upload();
  }
  function render(state,pos,yaw,pitch,height,revision,walk) {
    const {field,maze,goal,peers}=state;
    const rebuild=maze!==model || Maze.dist(pos,center)>1.6;
    if(rebuild) build(pos,field,maze);
    if(rebuild||revision!==worn){
      worn=revision;drawWear(state,walk);
    }
    const style=[state.layers?.length,state.openings?.length,state.style].join('/');
    if(rebuild||painted!==style) {
      painted=style;
      const c=marks.ctx;
      c.resetTransform();c.clearRect(0,0,1024,1024);
      const scale=1024/12;
      c.setTransform(scale,0,0,scale,512-center.x*scale,512-center.y*scale);
      c.lineCap='round';c.lineJoin='round';
      for(const layer of state.layers||[]) {
        c.strokeStyle=layer.color;c.globalAlpha=layer.opacity*.52;c.lineWidth=.055;c.stroke(layer.path);
      }
      c.globalAlpha=1;
      for(const edge of state.openings||[]) {
        if(!edge||!maze.open.has(edge.id)) continue;
        const p=Maze.mix(edge.p,edge.q);
        c.beginPath();c.arc(p.x,p.y,.18,0,Math.PI*2);
        c.strokeStyle='#008e78';c.lineWidth=.025;c.stroke();
      }
      marks.upload();
    }
    const dpr=Math.min(devicePixelRatio,1.6,1800/canvas.clientWidth);
    const w=Math.round(canvas.clientWidth*dpr),h=Math.round(canvas.clientHeight*dpr);
    if(w!==canvas.width||h!==canvas.height) {canvas.width=w;canvas.height=h}
    const fov=Math.max(.65,(state.vision ? .87 : .55)*h/w)+Math.max(0,-pitch-.7)*.34;
    if(state.vision) state.lens={x:fov*w/h,y:fov};
    if(!isGarden) scan(state.vision,field.cells);
    const dx=Math.cos(yaw),dy=Math.sin(yaw);
    gl.viewport(0,0,w,h);
    gl.uniform1f(time,reduced.matches?0:performance.now()/1000);
    if(!isGarden) gl.uniform3fv(player,rgb(state.color));
    gl.uniform3f(eye,pos.x,pos.y,height);
    gl.uniform4f(rotation,dx,dy,Math.cos(pitch),Math.sin(pitch));
    gl.uniform2f(lens,fov*w/h,fov);
    gl.depthFunc(gl.LEQUAL);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    walls.draw();ground.draw();
    if(isGarden){ivy.draw();meadow.draw();grass.draw()}
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    gl.blendFunc(gl.ONE,gl.ONE);
    if(isGarden) motes.draw();
    gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);

    const dots=[];
    function marker(p,r,tag,tint) {
      if(Maze.dist(p,pos)<.12) return;
      const up=isGarden?1:Math.cos(pitch),forward=isGarden?0:-Math.sin(pitch);
      const vertex=(u,v)=>[p.x+(forward*v*dx-dy*u)*r,p.y+(forward*v*dy+dx*u)*r,
        .37+up*v*r,0,0,u,v,tag,...tint,1];
      quad(dots,vertex(-1,-1),vertex(1,-1),vertex(1,1),vertex(-1,1));
    }
    marker(goal,isGarden?.365:.153,-3,[1,.36,.08]);
    for(const p of peers) marker(p,.085,-2,rgb(p.color));
    markers.set(dots);markers.draw();
    gl.depthMask(true);gl.disable(gl.BLEND);
    return sharedPaths;
  }
  return render;
}
