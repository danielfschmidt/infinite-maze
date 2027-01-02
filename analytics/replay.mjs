import {createHash,randomBytes} from 'node:crypto';

// Whitelist the public drawing data. Never serialize the auth token or user input as markup.
export function snapshot({level,score,bounds,walls,points,lines,route,replay,shortest}) {
  const ints=(a,n=1)=>Array.isArray(a)&&a.length>0&&a.length%n===0&&
    a.every(x=>Number.isSafeInteger(x)&&Math.abs(x)<1e8);
  if(!Number.isInteger(level)||level<1||level>1e6||
     !(score===null||Number.isInteger(score)&&score>=0&&score<=100)||
     !ints(bounds)||bounds.length!==4||bounds[2]<=0||bounds[3]<=0||
     !ints(walls,6)||!ints(points,2)||!ints(lines,4)) return null;
  const valid=i=>i>=0&&i<points.length/2;
  if(!ints(route)||!ints(shortest)||!ints(replay)||!route.every(valid)||!shortest.every(valid)||
     !replay.every(i=>valid(i<0?-1-i:i))) return null;
  for(let i=0;i<lines.length;i+=4)
    if(!valid(lines[i])||!valid(lines[i+1])||lines[i+2]<0||![0,1].includes(lines[i+3])) return null;
  return {level,score,bounds,walls,points,lines,route,replay,shortest};
}

export async function saveReplay(sql,input,production,reply,fail) {
  const data=snapshot(input);
  if(!data) return fail('Invalid journey');
  let revision=null;
  if(production || input.token!==undefined) {
    if(typeof input.token!=='string') return fail('Sign in first',403);
    const hash=createHash('sha256').update(input.token).digest('hex');
    const [row]=await sql`SELECT revision,efficiency,route FROM public.maze_solutions s
      JOIN public.maze_players p ON p.id=s.player WHERE p.key_hash=${hash} AND s.level=${data.level}`;
    if(!row||row.efficiency!==data.score||JSON.stringify(row.route)!==JSON.stringify(data.route))
      return fail('Unknown result',403);
    revision=row.revision;
  }
  // The read-only preview can display a URL before the player opts to publish.
  const id=input.replayId??randomBytes(12).toString('base64url');
  if(typeof id!=='string'||!/^[A-Za-z0-9_-]{16}$/.test(id)) return fail('Invalid replay ID');
  const [saved]=await sql`INSERT INTO public.maze_replays(id,solution,snapshot)
    VALUES (${id},${revision},${JSON.stringify(data)}::jsonb)
    ON CONFLICT (solution) DO UPDATE SET solution=excluded.solution RETURNING id`;
  return reply({id:saved.id});
}
