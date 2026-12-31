import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {handler} from './play.mjs';

// Disposable database for local play and tests. Use exactly the same SQL
// statements and movement checks as the deployed function.
export async function local(origin) {
  const db=new PGlite();
  for(const file of ['play.sql','solutions.sql','motion.sql'])
    await db.exec(readFileSync(new URL(file,import.meta.url),'utf8'));
  function sql(parts,...values) {
    const query=parts.reduce((s,part,i)=>s+'$'+i+part);
    return db.query(query,values).then(r=>r.rows);
  }
  return {db,serve:handler(()=>sql,origin)};
}
