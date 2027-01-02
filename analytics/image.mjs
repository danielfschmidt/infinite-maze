import {createHash} from 'node:crypto';

// Only draw bounded, numeric segments. Never serve user-supplied markup.
export function victory({level,score,lines}) {
  if(!Number.isInteger(level)||level<1||level>1e6||
     !(score===null||Number.isInteger(score)&&score>=0&&score<=100)||
     !Array.isArray(lines)||lines.length!==2||!lines.every(row=>Array.isArray(row)&&
       row.length%4===0&&row.every(n=>Number.isInteger(n)&&n>=0&&n<=1200))||!lines[1].length) return null;
  const path=(row,color,width)=>{
    let d='';
    for(let i=0;i<row.length;i+=4) d+='M'+row[i]+' '+row[i+1]+'L'+row[i+2]+' '+row[i+3];
    return `<path d="${d}" stroke="${color}" stroke-width="${width}" stroke-linecap="round"/>`;
  };
  const route=lines[1];
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1200" viewBox="0 0 1200 1200">
  <rect width="1200" height="1200" fill="#faf9f5"/>
  <g font-family="Helvetica,Arial,sans-serif" text-anchor="middle" fill="#242521">
    <text x="600" y="76" font-size="26" letter-spacing="5">INFINITE MAZE · LEVEL ${level}</text>
    <text x="600" y="174" font-size="78" font-weight="bold">${score==null?'Level complete':score+'% efficient'}</text>
    ${path(lines[0],'#8cbcf9',5)}${path(route,'#285afa',7)}
    <circle cx="${route[0]}" cy="${route[1]}" r="12" fill="#285afa" stroke="white" stroke-width="4"/>
    <circle cx="${route.at(-2)}" cy="${route.at(-1)}" r="12" fill="#ff5b1a" stroke="white" stroke-width="4"/>
    <text x="600" y="1144" font-size="32" fill="#285afa">infinite-maze.danielfschmidt.com</text>
  </g></svg>`;
  return {svg,id:createHash('sha256').update(svg).digest('hex').slice(0,20)};
}
