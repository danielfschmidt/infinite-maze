import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {local} from './local-db.mjs';

const port=Number(process.env.PORT||4180);
const origin='http://127.0.0.1:'+port;
const {serve,stats}=await local(origin);
const mime={html:'text/html',css:'text/css',js:'text/javascript',svg:'image/svg+xml',png:'image/png'};
createServer(async(req,res)=>{
  const url=new URL(req.url,origin);
  try {
    if(url.pathname==='/sync') {
      const response=await serve(new Request(url,{method:req.method,headers:req.headers,body:req.method==='POST'?req:undefined,duplex:'half'}));
      res.writeHead(response.status,Object.fromEntries(response.headers));
      res.end(await response.text());
      return;
    }
    if(url.pathname==='/engagement') {
      const init={method:req.method,headers:req.headers};
      if(req.method==='POST') Object.assign(init,{body:req,duplex:'half'});
      const response=await stats(new Request(url,init));
      res.writeHead(response.status,Object.fromEntries(response.headers));
      res.end(await response.text());
      return;
    }
    const path=url.pathname.replace(/\/$/,'/index.html');
    if(!/^\/(?:multiplayer\/|test\/|dashboard\/|journey\/)?[\w-]+\.(?:html|css|js|svg|png)$/.test(path)) throw Error();
    const contents=await readFile(new URL('..'+path,import.meta.url));
    res.writeHead(200,{'Content-Type':mime[path.split('.').at(-1)]+'; charset=utf-8'});
    res.end(contents);
  } catch {res.writeHead(404);res.end()}
}).listen(port,'127.0.0.1',()=>console.log('Temporary shared game at '+origin));
