// Small FTP client for the server a PS5 runs. Only ps5-install.cjs uses the functions that change the console.
const net=require('node:net');
const MONTH=/^[A-Z][a-z]{2}$/;

/** One line of LIST: "drwxrwxrwx 2 1 0 65536 Dec 29 03:33 name". The server does not support MLSD. */
function parseLine(line){
 const match=/^([a-z-])\S*\s+\d+\s+\S+\s+\S+\s+(\d+)\s+(\S+)\s+(\d+)\s+(\S+) (.+)$/i.exec(line);
 if(!match||!MONTH.test(match[3]))return null;
 const name=match[1]==='l'?match[6].split(' -> ')[0]:match[6];
 if(name==='.'||name==='..'||/[/\\\0]/.test(name))return null;
 return {name,type:match[1]==='d'?'dir':match[1]==='-'?'file':'other',size:Number(match[2]),modified:[match[3],match[4],match[5]].join(' ')};
}
function checkPath(value){
 if(typeof value!=='string'||!value.startsWith('/')||/[\r\n\0]/.test(value)||value.split('/').includes('..'))throw Error('La ruta de la PS5 no es válida.');
 return value;
}

class Ftp{
 constructor({host,port=2121,timeout=10000}){Object.assign(this,{host,port,timeout,buffer:'',waiting:[],replies:[],failure:null});}
 async connect(){
  this.socket=net.connect({host:this.host,port:this.port});
  this.socket.setEncoding('utf8');
  this.socket.setTimeout(this.timeout,()=>this.fail(Error('La PS5 dejó de responder.')));
  this.socket.on('error',()=>this.fail(Error('No se pudo conectar con la PS5. Revisá que esté prendida y con el FTP activo.')));
  this.socket.on('close',()=>this.fail(Error('La PS5 cerró la conexión.')));
  this.socket.on('data',text=>this.receive(text));
  await this.expect(220);
  const user=await this.send('USER anonymous');
  if(user.code===331)await this.command('PASS deckstop',230);
  else if(user.code!==230)throw Error('La PS5 no aceptó la conexión.');
  await this.command('TYPE I',200);
  // Some servers decrypt executables while reading them, so what comes back is not what was sent. SELF switches that on and off.
  if(/\benabled\b/i.test((await this.send('SELF')).text))await this.send('SELF');
  return this;
 }
 fail(error){
  if(this.failure)return;
  this.failure=error;this.data?.destroy(error);this.socket.destroy();
  for(const {reject} of this.waiting.splice(0))reject(error);
 }
 receive(text){
  this.buffer+=text;
  if(this.buffer.length>65536)return this.fail(Error('La PS5 envió una respuesta inválida.'));
  let end;
  while((end=this.buffer.indexOf('\n'))>=0){
   const line=this.buffer.slice(0,end).replace(/\r$/,'');this.buffer=this.buffer.slice(end+1);
   const match=/^(\d{3}) (.*)$/.exec(line);
   if(!match)continue; // lines in the middle of a longer reply
   const reply={code:Number(match[1]),text:match[2]},next=this.waiting.shift();
   if(next)next.resolve(reply);else this.replies.push(reply);
  }
 }
 reply(){
  if(this.replies.length)return Promise.resolve(this.replies.shift());
  if(this.failure)return Promise.reject(this.failure);
  return new Promise((resolve,reject)=>this.waiting.push({resolve,reject}));
 }
 async expect(...codes){
  const reply=await this.reply();
  if(!codes.includes(reply.code)){const error=Error('La PS5 respondió: '+reply.code+' '+reply.text.slice(0,120));error.code=reply.code;throw error;}
  return reply;
 }
 send(line){
  if(this.failure)return Promise.reject(this.failure);
  const reply=this.reply();this.socket.write(line+'\r\n');return reply;
 }
 async command(line,...codes){
  const reply=await this.send(line);
  if(!codes.includes(reply.code)){const error=Error('La PS5 respondió: '+reply.code+' '+reply.text.slice(0,120));error.code=reply.code;throw error;}
  return reply;
 }
 /** Open a data connection. Always to the same console: the address in the reply is ignored. */
 async channel(){
  const reply=await this.command('PASV',227);
  const numbers=/(\d+),(\d+),(\d+),(\d+),(\d+),(\d+)/.exec(reply.text);
  if(!numbers)throw Error('La PS5 envió una respuesta inválida.');
  this.socket.setTimeout(0); // a large file keeps this connection silent; the data one has its own limit
  const socket=this.data=net.connect({host:this.host,port:Number(numbers[5])*256+Number(numbers[6])});
  socket.setTimeout(this.timeout,()=>socket.destroy(Error('La PS5 dejó de responder.')));
  return socket;
 }
 async download(line,max,each=null){
  const socket=await this.channel();
  const received=new Promise((resolve,reject)=>{
   const chunks=[];let size=0;
   socket.on('data',chunk=>{size+=chunk.length;if(each)each(chunk);else if(size>max)socket.destroy(Error('El archivo supera el límite admitido.'));else chunks.push(chunk);});
   socket.on('error',reject);
   socket.on('close',()=>resolve(Buffer.concat(chunks)));
  });
  received.catch(()=>{});
  try{
   await this.command(line,125,150);
   const data=await received;
   this.socket.setTimeout(this.timeout);
   await this.expect(226,250);
   return data;
  }finally{socket.destroy();this.data=null;this.socket.setTimeout(this.timeout);}
 }
 async list(folder){
  const text=(await this.download('LIST '+checkPath(folder),8*1024**2)).toString('utf8');
  return text.split(/\r?\n/).map(parseLine).filter(Boolean);
 }
 read(file,max=64*1024**2){return this.download('RETR '+checkPath(file),max);}
 /** Read a file of any size piece by piece. */
 each(file,receive){return this.download('RETR '+checkPath(file),0,receive);}
 async write(file,send){
  checkPath(file);
  const socket=await this.channel(),problem=new Promise((_resolve,reject)=>socket.on('error',reject));
  problem.catch(()=>{});let sending=null;
  try{
   await this.command('STOR '+file,125,150);
   sending=send(socket);
   await Promise.race([sending,problem]);
   this.socket.setTimeout(this.timeout);
   await this.expect(226,250);
  }finally{
   socket.destroy();this.data=null;this.socket.setTimeout(this.timeout);
   await sending?.catch(()=>{}); // whoever was sending may still be reading its file
  }
 }
 async makeFolder(folder){
  try{await this.command('MKD '+checkPath(folder),226,250,257);}
  catch(error){if(error.code!==550)throw error;await this.list(folder);} // it was already there
 }
 async rename(from,to){checkPath(from);checkPath(to);await this.command('RNFR '+from,350);await this.command('RNTO '+to,226,250);}
 async remove(file){await this.command('DELE '+checkPath(file),226,250);}
 async removeFolder(folder){await this.command('RMD '+checkPath(folder),226,250);}
 close(){if(!this.failure){this.failure=Error('Conexión cerrada.');this.socket?.destroy();}}
}
async function withFtp(target,work){
 const client=new Ftp(target);
 try{await client.connect();return await work(client);}finally{client.close();}
}
/** The same connection and a few more beside it. All are open before the first file moves: some servers share the SELF switch. */
async function withCrew(target,ftp,count,work){
 const crew=[ftp];
 try{
  while(crew.length<count){
   const client=new Ftp(target);
   try{await client.connect();crew.push(client);}catch{client.close();break;} // the console takes no more: go on with these
  }
  return await work(crew);
 }finally{for(const client of crew.slice(1))client.close();}
}
/** Hand out `items` among the connections. The first failure stops them all. */
async function share(crew,items,work){
 const queue=[...items].values();let problem=null;
 await Promise.all(crew.map(async client=>{
  for(const item of queue){
   if(problem)return;
   try{await work(client,item);}
   catch(error){if(!problem){problem=error;for(const other of crew)if(other!==client)other.fail(error);}return;}
  }
 }));
 if(problem)throw problem;
}
module.exports={Ftp,withFtp,withCrew,share,parseLine};
