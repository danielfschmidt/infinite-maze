'use strict';
(async()=>{
  const title=document.querySelector('h1');
  const journey=new URLSearchParams(location.search).get('id');
  const endpoint=location.hostname==='infinite-maze.danielfschmidt.com'
    ?'https://br-blue-cell-boq9j1w0-mazeplay.compute.c-11.us-east-2.aws.neon.tech/':'/sync';
  try {
    if(!journey || !/^[A-Za-z0-9_-]{16}$/.test(journey)) throw Error();
    const response=await fetch(endpoint,{method:'POST',body:JSON.stringify({journey}),
      credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(18000)});
    if(!response.ok) throw Error();
    const j=Journey.restore(await response.json());
    title.textContent='Level '+j.level+' complete';
    document.title=title.textContent+(j.score==null?'':' · '+j.score+'% efficiency')+' · Infinite Maze';
    if(j.score!=null) {
      const score=document.createElement('span');
      score.textContent=j.score+'% efficiency';
      title.append(' ',score);
    }
    const section=document.querySelector('section');
    section.hidden=false;
    Journey.player(section,j,j.heat);
  } catch {
    title.textContent='This journey is unavailable.';
  }
})();
