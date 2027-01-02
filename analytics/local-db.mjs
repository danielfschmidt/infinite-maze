import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {handler} from './play.mjs';
import {handler as statsHandler} from './index.mjs';

// Disposable database for local play and tests. Use exactly the same SQL
// statements and movement checks as the deployed function.
export async function local(origin) {
  const db=new PGlite();
  for(const file of ['play.sql','solutions.sql','motion.sql','journeys.sql','replays.sql','schema.sql','engagement.sql','copy-text.sql'])
    await db.exec(readFileSync(new URL(file,import.meta.url),'utf8'));
  function sql(parts,...values) {
    const query=parts.reduce((s,part,i)=>s+'$'+i+part);
    return db.query(query,values).then(r=>r.rows);
  }
  sql.transaction = queries => Promise.all(queries);
  return {db,serve:handler(()=>sql,origin),stats:statsHandler(()=>sql,origin)};
}
