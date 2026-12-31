const fs = require('node:fs');
const https = require('node:https');
const tls = require('node:tls');
const { isIPv4 } = require('node:net');
const { createHash } = require('node:crypto');
const { Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { bundle } = require('./deck-transfer.cjs');

function pairing(address, code) {
  if (typeof address !== 'string' || typeof code !== 'string') throw Error('Ingresá la dirección y el código de Deck Library.');
  const [host, port, extra] = address.trim().split(':');
  const [first, second] = host.split('.').map(Number);
  const local = first===10 || first===127 || first===192&&second===168 || first===172&&second>=16&&second<=31;
  const match = /^([a-f\d]{16})-([a-f\d]{12})$/.exec(code.trim().toLowerCase());
  if (!local || !isIPv4(host) || extra!==undefined || !/^\d{1,5}$/.test(port) || +port<1 || +port>65535 || !match) {
    throw Error('Copiá la dirección IPv4 y el código que muestra Deck Library.');
  }
  return {host,port:Number(port),pin:match[1],token:match[2]};
}

function session(target) {
  const agent=new https.Agent({keepAlive:false,maxSockets:1,maxCachedSessions:0});
  agent.createConnection=(_options,callback)=>{
    const socket=tls.connect({host:target.host,port:target.port,minVersion:'TLSv1.2',rejectUnauthorized:false});
    const fail=error=>callback(error);
    socket.once('error',fail);
    socket.setTimeout(8000,()=>socket.destroy(Error('No se encontró la Steam Deck. Revisá que esté en la misma red y esperando el envío.')));
    socket.once('secureConnect',()=>{
      socket.setTimeout(0);
      const raw=socket.getPeerCertificate()?.raw;
      if(!raw || createHash('sha256').update(raw).digest('hex').slice(0,16)!==target.pin){
        socket.destroy(Error('El código de vinculación no corresponde a esa Steam Deck.'));
        return;
      }
      socket.removeListener('error',fail);
      callback(null,socket);
    });
  };
  return agent;
}

async function request(target, agent, command, {signal, json, file, offset, size, onBytes, game, syncMeta}={}) {
  const payload=Buffer.from(JSON.stringify(json??{}));
  const headers={Authorization:'Bearer '+target.token,'Content-Type':file?'application/octet-stream':'application/json',
    'Content-Length':file?size-offset:payload.length};
  if(file)headers['X-Deck-Offset']=offset;
  if(game)headers['X-Deck-Game']=Buffer.from(JSON.stringify(game)).toString('base64url');
  if(syncMeta)headers['X-Deck-Sync']=Buffer.from(JSON.stringify(syncMeta)).toString('base64url');
  let sent;
  const response=new Promise((resolve,reject)=>{
    const req=https.request({hostname:target.host,port:target.port,agent,path:'/v1/'+command,
      method:file?'PUT':'POST',headers,signal,timeout:300000},async res=>{
      try{
        let text='';
        for await(const chunk of res){
          text+=chunk;
          if(text.length>(command==='state'||command==='game-files'?48:8)*1024**2)throw Error('Respuesta de Deck Library no válida.');
        }
        const result=JSON.parse(text);
        if(res.statusCode!==200)throw Error(result.error||'Deck Library rechazó el envío.');
        resolve(result);
      }catch(error){reject(error);}
    });
    req.once('error',reject);
    req.once('timeout',()=>req.destroy(Error('La Steam Deck dejó de responder. Volvé a intentar para continuar.')));
    if(file){
      let done=offset,last=0;
      const progress=new Transform({transform(chunk,_encoding,cb){
        done+=chunk.length;
        if(Date.now()-last>=250||done===size){last=Date.now();onBytes?.(done);}
        cb(null,chunk);
      }});
      sent=pipeline(fs.createReadStream(file,{start:offset,end:size-1}),progress,req,{signal});
      sent.catch(reject);
    }else req.end(payload);
  });
  const result=await response;
  await sent;
  return result;
}

async function send(root,port,address,code,report,signal) {
  return sendTo(root,port,pairing(address,code),report,signal);
}

async function exchange(target,command,json,signal) {
  const agent=session(target);
  try{return await request(target,agent,command,{json,signal});}
  finally{agent.destroy();}
}

async function pair(address,code) {
  const target=pairing(address,code);
  const result=await exchange(target,'pair',{});
  if(!/^[a-f0-9]{64}$/.test(result.token||''))throw Error('Deck Library devolvió un vínculo inválido.');
  return {...target,token:result.token};
}

async function sendTo(root,port,target,report,signal) {
  const agent=session(target);
  try {
    const hello=await request(target,agent,'hello',{signal});
    if(hello.schema!==1)throw Error('La versión de Deck Library no es compatible con esta transferencia.');
    const {manifest,source,total}=await bundle(root,port,report,signal);
    const {offsets}=await request(target,agent,'begin',{signal,json:manifest});
    let completed=0;
    for(const key of ['app','nup']){
      const size=manifest[key].bytes;
      const offset=offsets?.[key];
      if(!Number.isSafeInteger(offset)||offset<0||offset>size)throw Error('Deck Library respondió con un desplazamiento inválido.');
      if(offset<size)await request(target,agent,key,{signal,file:source[key],size,offset,
        onBytes:done=>report?.({phase:'copy',done:completed+done,total})});
      completed+=size;
    }
    report?.({phase:'commit',done:total,total});
    const result=await request(target,agent,'finish',{signal});
    if(result.imported!==true)throw Error('Deck Library no confirmó la importación.');
    return {version:manifest.version};
  }catch(error){
    signal?.throwIfAborted();
    throw error;
  }finally{agent.destroy();}
}

async function uploadFolder(target,label,file,size,signal){
  const agent=session(target);
  try{return await request(target,agent,'folder/'+encodeURIComponent(label),{file,offset:0,size,signal});}
  finally{agent.destroy();}
}
async function uploadGame(target,game,file,size,signal,onBytes){
  const agent=session(target);
  try{return await request(target,agent,'game',{file,offset:0,size,signal,game,onBytes});}
  finally{agent.destroy();}
}
async function uploadSyncBundle(target,syncMeta,file,size,signal,onBytes){
  const agent=session(target);
  try{return await request(target,agent,'sync-bundle',{file,offset:0,size,signal,syncMeta,onBytes});}
  finally{agent.destroy();}
}
/** Part of a game of the Deck, as a stream. */
async function gamePart(target,agent,{id,offset,length},signal){
  const payload=Buffer.from(JSON.stringify({id,offset,length}));
  const res=await new Promise((resolve,reject)=>{
    const req=https.request({hostname:target.host,port:target.port,agent,path:'/v1/game-file',method:'POST',signal,timeout:60000,
      headers:{Authorization:'Bearer '+target.token,'Content-Type':'application/json','Content-Length':payload.length}},resolve);
    req.once('error',reject);
    req.once('timeout',()=>req.destroy(Error('La Steam Deck dejó de responder.')));
    req.end(payload);
  });
  if(res.statusCode===200)return res;
  let text='';
  for await(const chunk of res){text+=chunk;if(text.length>65536)break;}
  let message='';try{message=JSON.parse(text).error;}catch{}
  throw Object.assign(Error(typeof message==='string'&&message||'Deck Library rechazó la lectura.'),{refused:res.statusCode!==409});
}
async function readGame(target,id,offset,length,signal){
  const agent=session(target);
  try{
    const chunks=[];let size=0;
    for await(const chunk of await gamePart(target,agent,{id,offset,length},signal)){chunks.push(chunk);size+=chunk.length;}
    if(size!==length)throw Error('La Steam Deck cortó la lectura.');
    return Buffer.concat(chunks);
  }finally{agent.destroy();}
}
/** A whole game, piece by piece. A cut continues from the last byte received. */
async function* streamGame(target,id,size,signal,piece=256*1024**2){
  let offset=0,failures=0;
  while(offset<size){
    const agent=session(target),start=offset;
    try{
      for await(const chunk of await gamePart(target,agent,{id,offset,length:Math.min(piece,size-offset)},signal)){offset+=chunk.length;yield chunk;}
    }catch(error){
      if(signal?.aborted||error.refused)throw error;
      if(offset===start&&++failures>4)throw Error('Se cortó la conexión con la Steam Deck.');
      await new Promise(resolve=>setTimeout(resolve,1000));
    }finally{agent.destroy();}
    if(offset>start)failures=0;
    else if(++failures>8)throw Error('Se cortó la conexión con la Steam Deck.');
  }
}
module.exports={readGame,streamGame,send,sendTo,exchange,pair,pairing,uploadFolder,uploadGame,uploadSyncBundle};
