import {createHash} from 'node:crypto';
const hash = key => createHash('sha256').update(key).digest('hex');
const key = /^[0-9a-f]{64}$/;
const eventKey = /^[0-9a-f]{32}$/;

export async function recordEngagement(request, sql) {
  if (request.headers.get('content-type')?.split(';')[0] !== 'text/plain') return 415;
  let body = '';
  for await (const chunk of request.body ?? []) {
    if (body.length + chunk.length > 512) return 413;
    body += new TextDecoder().decode(chunk);
  }
  let data;
  try { data = JSON.parse(body); } catch { return 400; }
  if (!data || typeof data !== 'object') return 400;
  const {stage,visitor,visit,kind,token,event} = data;
  if (['landing','maze','solo'].includes(stage) && typeof visitor === 'string' && key.test(visitor) && typeof visit === 'string' && key.test(visit)) {
    await sql`INSERT INTO public.maze_visits (visit_hash,visitor_hash,stage)
      VALUES (${hash(visit)},${hash(visitor)},${stage}) ON CONFLICT DO NOTHING`;
    return 204;
  }
  if (['enter','explore','manual','3d','map','copy_text'].includes(kind) && typeof token === 'string' && key.test(token) && typeof event === 'string' && eventKey.test(event)) {
    const level=kind==='copy_text'?data.level:null;
    if(kind==='copy_text' && (!Number.isSafeInteger(level)||level<1||level>2147483647)) return 400;
    const rows = await sql`INSERT INTO public.maze_activity (player,kind,event_key,level)
      SELECT id,${kind},${hash(token + event)},${level}::integer FROM public.maze_players
      WHERE key_hash=${hash(token)} AND solved>=${level??0}
      ON CONFLICT (event_key) DO NOTHING RETURNING id`;
    if (!rows.length) {
      const [player] = await sql`SELECT id FROM public.maze_players WHERE key_hash=${hash(token)} AND solved>=${level??0}`;
      if (!player) return 403;
    }
    return 204;
  }
  return 400;
}

export async function engagementDashboard(url, sql) {
  const before = url.searchParams.get('before');
  if (before !== null && !/^[1-9][0-9]{0,17}$/.test(before)) return null;
  const [start, rows, traffic, retention, audience] = await sql.transaction([
    sql`SELECT started_at FROM public.maze_engagement_start LIMIT 1`,
    sql`SELECT a.id,p.nickname AS name,a.kind,a.level,a.occurred_at AS time
      FROM public.maze_activity a JOIN public.maze_players p ON p.id=a.player
      WHERE a.id < coalesce(${before}::bigint,9223372036854775807)
      ORDER BY a.id DESC LIMIT 31`,
    sql`WITH dates AS (SELECT generate_series((now() AT TIME ZONE 'UTC')::date-29,
        (now() AT TIME ZONE 'UTC')::date,interval '1 day')::date AS day)
      SELECT dates.day::text,
        count(v.visit_hash) FILTER (WHERE stage='landing') AS landing,
        count(v.visit_hash) FILTER (WHERE stage='maze') AS maze,
        count(v.visit_hash) FILTER (WHERE stage='solo') AS solo,
        count(DISTINCT visitor_hash) FILTER (WHERE stage='landing') AS visitors,
        count(DISTINCT visitor_hash) FILTER (WHERE stage='maze') AS players,
        count(v.visit_hash) FILTER (WHERE stage='landing' AND EXISTS (
          SELECT 1 FROM public.maze_visits m WHERE m.visit_hash=v.visit_hash AND m.stage='maze')) AS converted
      FROM dates LEFT JOIN public.maze_visits v ON (v.occurred_at AT TIME ZONE 'UTC')::date=dates.day
      GROUP BY dates.day ORDER BY dates.day`,
    sql`WITH days AS (SELECT DISTINCT visitor_hash,(occurred_at AT TIME ZONE 'UTC')::date AS day
        FROM public.maze_visits WHERE stage='maze'),
      cohorts AS (SELECT visitor_hash,min(day) AS first_day FROM days GROUP BY visitor_hash),
      today AS (SELECT (now() AT TIME ZONE 'UTC')::date AS day)
      SELECT count(*) AS players,
        count(*) FILTER (WHERE EXISTS (SELECT 1 FROM days d WHERE d.visitor_hash=c.visitor_hash AND d.day>c.first_day)) AS returning,
        count(*) FILTER (WHERE first_day+1<today.day) AS d1_eligible,
        count(*) FILTER (WHERE first_day+1<today.day AND EXISTS (SELECT 1 FROM days d WHERE d.visitor_hash=c.visitor_hash AND d.day=c.first_day+1)) AS d1_returned,
        count(*) FILTER (WHERE first_day+7<today.day) AS d7_eligible,
        count(*) FILTER (WHERE first_day+7<today.day AND EXISTS (SELECT 1 FROM days d WHERE d.visitor_hash=c.visitor_hash AND d.day=c.first_day+7)) AS d7_returned
      FROM cohorts c CROSS JOIN today`,
    sql`SELECT count(DISTINCT visitor_hash) FILTER (WHERE stage='landing') AS landing,
      count(DISTINCT visitor_hash) FILTER (WHERE stage='maze') AS maze,
      count(DISTINCT visitor_hash) FILTER (WHERE stage='solo') AS solo
      FROM public.maze_visits WHERE occurred_at >= date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' - interval '29 days'`
  ], {isolationLevel:'RepeatableRead'});
  return {started:start[0]?.started_at,rows:rows.slice(0,30),more:rows.length>30,traffic,retention:retention[0],audience:audience[0]};
}
