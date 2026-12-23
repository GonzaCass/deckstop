// Looks for a Steam Deck with Deck Library waiting on the local network. Only runs when the person asks for it.
const os=require('node:os'),net=require('node:net');
const PORT=38241;
function probe(host,port,timeout){
 return new Promise(resolve=>{
  const socket=net.connect({host,port}),end=value=>{socket.destroy();resolve(value);};
  socket.setTimeout(timeout,()=>end(null));socket.once('connect',()=>end(host+':'+port));socket.once('error',()=>end(null));
 });
}
const local=ip=>/^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(ip);
async function find({interfaces=os.networkInterfaces(),port=PORT,timeout=700}={}){
 const mine=Object.values(interfaces).flat().filter(i=>i&&i.family==='IPv4'&&!i.internal&&local(i.address)).map(i=>i.address);
 const hosts=[...new Set(mine.map(ip=>ip.split('.').slice(0,3).join('.')))].slice(0,4)
  .flatMap(net24=>Array.from({length:254},(_,i)=>net24+'.'+(i+1))).filter(ip=>!mine.includes(ip));
 const found=[];
 await Promise.all(Array.from({length:128},async()=>{while(hosts.length){const hit=await probe(hosts.shift(),port,timeout);if(hit)found.push(hit);}}));
 return found.sort();
}
module.exports={find,probe};
