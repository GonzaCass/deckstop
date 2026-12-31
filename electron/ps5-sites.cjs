// The web pages that payloads and homebrew apps serve from a PS5: which ones answer now, and how each one is called.
const net=require('node:net');
// These run or inspect whatever they receive, so nothing is ever sent to them.
const LOADERS=new Set([744,1337,2121,2323,3232,9020,9021,9022,9023,9025,9026,9027,9040,9090,9092,9998,12800,50000]);
const range=(from,to)=>Array.from({length:to-from},(_,index)=>from+index);
const USUAL=[80,1234,3000,3001,4000,5000,5001,6060,6969,7000,7070,7777,...range(8000,8101),8123,8181,8191,8222,8282,8383,8484,8585,8686,8787,8800,...range(8880,8891),8899,8989,8999,9000,9001,9080,9191,9999,10000,10101,12345].filter(port=>!LOADERS.has(port));
const EVERY=range(1024,20000).filter(port=>!LOADERS.has(port));
const MAX_SITES=30;

const ENTITIES={amp:'&',lt:'<',gt:'>',quot:'"','#39':"'",apos:"'",nbsp:' '};
/** The title of the page, without the version and build notes after it. */
function title(page,port){
 const text=(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(page)?.[1]||'').replace(/&(#?\w+);/g,(all,name)=>ENTITIES[name]??all).replace(/[\u0000-\u001f]/g,' ').replace(/\s+/g,' ').trim();
 return text.split(/\s+(?:v?\d+\.\d|\()/)[0].replace(/^[\s\-|·]+|[\s\-|·]+$/g,'').slice(0,60)||'Sitio '+port;
}
/** {port,name} when a page answers there, or null. */
function probe(host,port,wait=800){
 return new Promise(resolve=>{
  const socket=net.connect({host,port}),chunks=[];let size=0,ended=false;
  const timer=setTimeout(()=>finish(),wait);let limit;
  function finish(){
   if(ended)return;ended=true;clearTimeout(timer);clearTimeout(limit);socket.destroy();
   const data=Buffer.concat(chunks),cut=data.indexOf('\r\n\r\n');
   if(cut<0)return resolve(null);
   const head=data.toString('latin1',0,cut),page=data.toString('utf8',cut+4),status=/^HTTP\/1\.[01] (\d{3})/.exec(head)?.[1];
   if(!status||!(status==='401'||status==='403'||/^[23]/.test(status)))return resolve(null);
   if(status[0]!=='3'&&!/^content-type:.*html/im.test(head)&&!/<html/i.test(page.slice(0,2000)))return resolve(null); // a service for programs, not a page
   resolve({port,name:title(page,port)});
  }
  socket.on('error',finish);socket.on('end',finish);
  socket.on('connect',()=>{clearTimeout(timer);limit=setTimeout(finish,3000);socket.write('GET / HTTP/1.1\r\nHost: '+host+':'+port+'\r\nAccept: text/html\r\nConnection: close\r\n\r\n');});
  socket.on('data',chunk=>{chunks.push(chunk);size+=chunk.length;if(size>=65536||/<\/title>/i.test(chunk.toString('latin1')))finish();});
 });
}
/** The pages that answer now, in order of port. */
async function look(host,ports,progress=()=>{}){
 const list=[...new Set(ports)],found=[];let next=0,done=0;
 await Promise.all(Array.from({length:Math.min(200,list.length)},async()=>{
  while(next<list.length){
   const site=await probe(host,list[next++]);
   if(site)found.push(site);
   if(++done%200===0)progress(done,list.length);
  }
 }));
 return found.sort((a,b)=>a.port-b.port).slice(0,MAX_SITES);
}
/** The remembered pages, whatever was written there. New ones join them, and one that does not answer today is kept. */
function remember(known,found=[]){
 const sites=new Map();
 for(const site of [...Array.isArray(known)?known:[],...found])if(Number.isInteger(site?.port)&&site.port>0&&site.port<65536&&!LOADERS.has(site.port))sites.set(site.port,{port:site.port,name:String(site.name||'Sitio '+site.port).slice(0,60)});
 return [...sites.values()].sort((a,b)=>a.port-b.port).slice(0,MAX_SITES);
}
module.exports={LOADERS,USUAL,EVERY,look,remember};
