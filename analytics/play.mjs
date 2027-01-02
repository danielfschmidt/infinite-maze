// Node 24 Neon Function. Only the shared engine decides which steps and
// rewinds are legal. The client never submits a level or a solution.
import {createHash} from 'node:crypto';
import {neon} from '@neondatabase/serverless';
import {saveReplay} from './replay.mjs';
import {victory} from './image.mjs';
import World from '../multiplayer/world.js';

const seed=451205, aspect=1.32;
const site='https://infinite-maze.danielfschmidt.com';
const motionWindow=2000;

// Keep only a few recent batches of accepted positions, independent of
// personal exploration marks. Negative steps are instantaneous rewinds.
function recent(motion,now) {
  return (motion??[]).filter(([time])=>now-time<motionWindow);
}

function limiter(capacity,period) {
  let credits=capacity,last=Date.now();
  return ()=>{
    const now=Date.now();
    credits=Math.min(capacity,credits+(now-last)/period);
    last=now;
    if(credits<1) return false;
    credits--;
    return true;
  };
}

export function handler(connect,origin=site) {
  const accept=limiter(300,10),join=limiter(30,1000);
  const reply=(body,status=200)=>Response.json(body,{status,headers:{
    'Access-Control-Allow-Origin':origin,'Cache-Control':'no-store','Vary':'Origin'
  }});
  const fail=(error,status=400)=>reply({error},status);
  // A warm instance only needs new discoveries. The event log, never this
  // cache, determines the order of competing solutions.
  let world,revision=0;
  async function sync(sql,input) {
    const {token,name,seq,batch,moves=[],since=0}=input;
    if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token)||
       !Number.isSafeInteger(since)||since<0||since>2147483647||
       !Array.isArray(moves)||moves.length>64||!moves.every(Number.isSafeInteger)||
       (moves.length && (typeof batch!=='string'||!/^[a-f0-9]{32}$/.test(batch)))||
       (name===undefined ? !Number.isSafeInteger(seq) : moves.length||since!==0))
      return fail('Invalid request');
    const hash=createHash('sha256').update(token).digest('hex');
    world??=new World(seed,aspect);
    if(name!==undefined) {
      if(typeof name!=='string'||name!==name.normalize('NFKC').trim().replace(/\s+/gu,' ')||
         !/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._’'-]{0,19}$/u.test(name))
        return fail('Use 1–20 characters and start with a letter or number.');
      if(!join()) return fail('Please wait a moment before joining again.',429);
      await sql`INSERT INTO public.maze_players(nickname,name_key,key_hash,trail)
        VALUES (${name},${name.toLowerCase()},${hash},${JSON.stringify([world.start])}::jsonb)
        ON CONFLICT DO NOTHING`;
    }

    // Return only the caller's private trail. Public dots expire when a
    // browser stops checking in. The ladder survives disconnections.
    const from=Math.min(since,revision);
    const [row]=await sql`SELECT p.id,p.seq,p.batch,p.solved,p.trail,p.explored,p.nickname,p.motion,p.steps,
      p.seen_at < now()-interval '8 seconds' AS heartbeat,
      (SELECT json_agg(json_build_object('id',id,'name',nickname,'solved',solved,
        'at',CASE WHEN seen_at > now()-interval '20 seconds' THEN trail->-1 END,
        'frame',seq,'motion',CASE WHEN seen_at > now()-interval '2 seconds' THEN motion END) ORDER BY id)
        FROM public.maze_players) AS roster,
      (SELECT coalesce(json_agg(json_build_object('revision',revision,'player',player,'route',route,'level',level,'efficiency',efficiency,'recorded',passages IS NOT NULL) ORDER BY revision),'[]') FROM public.maze_solutions s
        WHERE revision > ${from}) AS events
      FROM public.maze_players p WHERE p.key_hash=${hash}`;
    if(!row) return fail(name===undefined?'Reload to join the maze.':'That name is taken. Try another.',409);
    if(name!==undefined && row.nickname.toLowerCase()!==name.toLowerCase())
      return fail('This browser already has a player. Reload to resume.',409);

    // No await inside replay and validation. Other requests may have
    // advanced the cache during the database read.
    const end=from+row.events.length;
    if(end<revision || since>end) return null;
    for(const e of row.events) {
      if(e.revision<=revision) continue;
      if(e.level>world.first.length) world.expand(e.player,e.route);
      revision=e.revision;
    }
    const self=row.roster.find(p=>p.id===row.id);
    self.at=row.trail.at(-1);
    const now=Date.now();
    for(const peer of row.roster) {
      const samples=peer.motion;
      delete peer.motion;
      if(!input.frames || peer===self || peer.at==null) {
        delete peer.frame;
        continue;
      }
      // A new observer starts at the current dot. Only send intervening
      // positions when we have the entire gap since their previous poll.
      const last=input.frames[peer.id];
      if(name!==undefined || !Number.isInteger(last) || last>=peer.frame) continue;
      const gap=peer.frame-last;
      const available=recent(samples,now);
      if(gap<=available.length) peer.moves=available.slice(-gap).flatMap(([,steps])=>steps);
    }
    const result={id:row.id,seq:row.seq,players:row.roster,events:row.events.slice(since-from)};
    if(name!==undefined) Object.assign(result,{seed,aspect});
    const restore=()=>{result.steps=row.steps;result.state={trail:row.trail,explored:row.explored}};
    if(name!==undefined || seq!==row.seq) {
      restore();
      if(name===undefined && !(batch && batch===row.batch)) result.conflict=true;
    } else if(moves.length) {
      const p={steps:row.steps,completed:{length:row.solved},trail:[...row.trail],
        explored:new Set(row.explored),seen:new Set()};
      let solved=false;
      for(const to of moves) {
        const valid=!solved && (to<0 ? world.returnTo(p,-1-to) :
          to<world.size(p) && world.map.adj[p.trail.at(-1)].includes(to));
        if(!valid) {
          restore();
          result.conflict=true;
          return reply(result);
        }
        if(to>=0) solved=world.step(p,to);
      }
      const efficiency=solved?world.efficiency(p):null;
      const tip=p.trail.at(-1);
      const trail=JSON.stringify(solved?[tip]:p.trail);
      const explored=JSON.stringify(solved?[]:[...p.explored]);
      const motion=JSON.stringify([...recent(row.motion,now).slice(-7),[now,moves]]);
      // A successful walk and its level update commit together. Two
      // simultaneous finishes racing for revision N cannot both claim it.
      const written=solved ? await sql`WITH moved AS (
          UPDATE public.maze_players SET seq=seq+1,batch=${batch},solved=solved+1,
            trail=${trail}::jsonb,steps=0,explored='[]',motion=${motion}::jsonb,seen_at=now()
          WHERE id=${row.id} AND seq=${seq} RETURNING id,solved)
        INSERT INTO public.maze_solutions(revision,player,level,route,efficiency,passages)
          SELECT ${end+1},id,solved,${JSON.stringify(p.trail)}::jsonb,${efficiency},${JSON.stringify([...p.explored])}::jsonb FROM moved RETURNING player`
        : await sql`UPDATE public.maze_players SET seq=seq+1,batch=${batch},seen_at=now(),
            trail=${trail}::jsonb,steps=${p.steps},explored=${explored}::jsonb,motion=${motion}::jsonb
          WHERE id=${row.id} AND seq=${seq} RETURNING id`;
      if(!written.length) return null;
      result.seq++;
      self.at=tip;
      if(solved) {
        result.events.push({revision:end+1,player:row.id,level:++self.solved,route:p.trail,efficiency,recorded:true});
        result.state={trail:[tip],explored:[]};
      }
    }
    if(row.heartbeat && result.seq===row.seq)
      await sql`UPDATE public.maze_players SET seen_at=now(),motion=NULL
        WHERE id=${row.id} AND seq=${row.seq}`;
    return reply(result);
  }

  return async request=>{
    const url=new URL(request.url);
    const image=url.searchParams.get('image');
    if(request.method==='GET' && /^[a-f0-9]{20}\.svg$/.test(image)) {
      if(!accept()) return fail('Busy',429);
      const sql=connect();
      const [row]=await sql`SELECT svg FROM public.maze_images WHERE id=${image.slice(0,20)}`;
      return row?new Response(row.svg,{headers:{'Content-Type':'image/svg+xml',
        'Cache-Control':'public,max-age=31536000,immutable','Content-Security-Policy':"default-src 'none'"}}):fail('Image unavailable',404);
    }
    const replay=url.searchParams.has('replay');
    const sharing=url.searchParams.has('share');
    if(request.headers.get('origin')!==origin) return fail('Wrong origin',403);
    if(request.method!=='POST'||request.headers.get('content-type')?.split(';')[0]!=='text/plain')
      return fail('Expected a text POST',400);
    if(!accept()) return fail('Busy. Please retry.',429);
    let input;
    try {
      let size=0,body='';
      const decoder=new TextDecoder();
      for await(const chunk of request.body??[]) {
        if((size+=chunk.length)>(replay?4000000:sharing?1500000:2048)) return fail('Too large',413);
        body+=decoder.decode(chunk,{stream:true});
      }
      input=JSON.parse(body+decoder.decode());
      if(!input||typeof input!=='object') return fail('Invalid request');
    } catch {return fail('Invalid request')}
    try {
      const sql=connect();
      if(replay) return await saveReplay(sql,input,origin===site,reply,fail);
      if(input.journey) {
        if(typeof input.journey!=='string'||!/^[A-Za-z0-9_-]{16}$/.test(input.journey)) return fail('Invalid link');
        const [row]=await sql`SELECT r.snapshot,p.nickname FROM public.maze_replays r
          LEFT JOIN public.maze_solutions s ON s.revision=r.solution
          LEFT JOIN public.maze_players p ON p.id=s.player WHERE r.id=${input.journey}`;
        return row?reply({...row.snapshot,solver:row.nickname}):fail('Journey unavailable',404);
      }
      if(sharing) {
        const card=victory(input);
        if(!card) return fail('Invalid image');
        let revision=null;
        if(origin===site) {
          if(typeof input.token!=='string') return fail('Sign in first',403);
          const hash=createHash('sha256').update(input.token).digest('hex');
          const [solution]=await sql`SELECT efficiency,revision FROM public.maze_solutions s
            JOIN public.maze_players p ON p.id=s.player WHERE p.key_hash=${hash} AND s.level=${input.level}`;
          if(!solution || solution.efficiency!==input.score) return fail('Unknown result',403);
          revision=solution.revision;
        }
        await sql`INSERT INTO public.maze_images(id,svg,solution) VALUES (${card.id},${card.svg},${revision}) ON CONFLICT DO NOTHING`;
        if(revision!=null) {
          const [stored]=await sql`SELECT id FROM public.maze_images WHERE solution=${revision} OR id=${card.id} ORDER BY solution NULLS LAST LIMIT 1`;
          if(stored) return reply({image:stored.id+'.svg'});
        }
        return reply({image:card.id+'.svg'});
      }
      if(input.heat) {
        if(!Number.isSafeInteger(input.heat) || input.heat<1 || input.heat>2147483647) return fail('Invalid level');
        const rows=await sql`SELECT edge::integer AS edge,count(*)::integer AS n
          FROM public.maze_solutions, jsonb_array_elements_text(passages) AS edge
          WHERE level=${input.heat} GROUP BY edge`;
        return reply({heat:rows.map(r=>[r.edge,r.n])});
      }
      if(input.ping) {
        await sql`SELECT id FROM public.maze_players,public.maze_solutions WHERE false`;
        return reply({ok:true});
      }
      for(let i=0;i<4;i++) {
        try {
          const response=await sync(sql,input);
          if(response) return response;
        } catch(error) {
          if(error.code!=='23505') throw error;
        }
      }
    } catch(error) {console.error('Maze sync failed',error.code??error.name)}
    return fail('The maze is temporarily unavailable. Please try again.',503);
  };
}

export default {fetch:handler(()=>neon(process.env.DATABASE_URL))};
