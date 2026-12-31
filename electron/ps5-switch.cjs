// The person's own Switch keys and firmware, for the emulator on their PS5. They are only copied when the person asks,
// from this PC, their Steam Deck or the files they choose. Nothing here shows or records what a key file holds.
const fs=require('node:fs'),path=require('node:path');
const {openZip}=require('./ps5-install.cjs');
const KEYS=/^(?:prod|title)\.keys$/i,NCA=/^[0-9a-f]{32}(?:\.cnmt)?\.nca$/i;
const MAX_KEYS=1024**2,MAX_FIRMWARE=2*1024**3,MAX_FILES=2000;
const LABEL={switchkeys:'Tu archivo de claves',switchfw:'Tu firmware'};
const onDisk=(system,file,name)=>{
 const size=fs.statSync(file).size;
 return {source:'pc',id:file,system,folder:path.dirname(file),name,size,head:Buffer.alloc(0),stream:()=>fs.createReadStream(file,{highWaterMark:1024**2})};
};
/** prod.keys holds the console's keys and title.keys one per game. Null for any other file. */
function keyKind(text){
 if(!/^\s*\w+\s*=\s*[0-9a-f]{32,}\s*$/im.test(text))return null;
 return /^\s*(?:header_key|master_key_\w+)\s*=/im.test(text)?'prod.keys':/^\s*[0-9a-f]{32}\s*=/im.test(text)?'title.keys':null;
}
const generation=text=>Math.max(-1,...[...text.matchAll(/^\s*master_key_([0-9a-f]{2})\s*=/gim)].map(match=>parseInt(match[1],16)));
function keysIn(folder){
 const found={};
 for(const name of ['prod.keys','title.keys'])try{
  const file=path.join(folder,name);if(fs.statSync(file).size>MAX_KEYS)continue;
  const text=fs.readFileSync(file,'latin1');
  if(keyKind(text)===name)found[name]={file,generation:generation(text)};
 }catch{/* not there */}
 return found;
}
function firmwareIn(folder){
 let entries;try{entries=fs.readdirSync(folder,{withFileTypes:true});}catch{return [];}
 const files=entries.filter(entry=>NCA.test(entry.name)).flatMap(entry=>{
  // Some emulators keep each one in a folder, as a file called 00.
  try{return [onDisk('switchfw',path.join(folder,entry.name,entry.isDirectory()?'00':''),entry.name)];}catch{return [];}
 });
 return files.some(file=>/\.cnmt\.nca$/i.test(file.name))||files.length>=100?files.slice(0,MAX_FILES):[];
}
/** What the Switch emulators of this PC already use. folders: more places to look, such as the ones of the library. */
function localSwitch(folders=[],data=process.env.APPDATA||''){
 const yuzu=data?['eden','citron','sudachi','suyu','yuzu'].map(name=>path.join(data,name)):[],ryujinx=data?path.join(data,'Ryujinx'):'';
 const keys=[...yuzu.map(base=>path.join(base,'keys')),...(ryujinx?[path.join(ryujinx,'system')]:[]),...folders].map(keysIn);
 // Newer keys also open what the older ones do.
 const prod=keys.map(item=>item['prod.keys']).filter(Boolean).sort((a,b)=>b.generation-a.generation)[0],title=keys.map(item=>item['title.keys']).find(Boolean),result=[];
 if(prod){result.push(onDisk('switchkeys',prod.file,'prod.keys'));if(title)result.push(onDisk('switchkeys',title.file,'title.keys'));}
 for(const folder of [...yuzu.map(base=>path.join(base,'nand/system/Contents/registered')),...(ryujinx?[path.join(ryujinx,'bis/system/Contents/registered')]:[]),...folders]){
  const files=firmwareIn(folder);if(files.length){result.push(...files);break;}
 }
 return result;
}
/** Files of one kind, from a single device. */
function choose(system,files){
 const own=files.filter(file=>file.system===system),source=own.some(file=>file.source==='pc')?'pc':'deck',list=own.filter(file=>file.source===source);
 if(system==='switchkeys'&&!list.some(file=>file.name.toLowerCase()==='prod.keys'))return [];
 return list.filter((file,index)=>list.findIndex(other=>other.name.toLowerCase()===file.name.toLowerCase())===index);
}
/** Files the person picked: key files, .nca files, or a .zip with the firmware. */
async function picked(system,paths){
 const files=[];
 if(system==='switchkeys'){
  for(const file of paths){
   const kind=fs.statSync(file).size<=MAX_KEYS?keyKind(fs.readFileSync(file,'latin1')):null;
   if(!kind)throw Error(path.basename(file)+' no es un archivo de claves de Switch.');
   if(files.some(other=>other.name===kind))throw Error('Elegiste dos archivos del mismo tipo de claves.');
   files.push(onDisk(system,file,kind));
  }
  if(!files.some(file=>file.name==='prod.keys'))throw Error('Falta prod.keys. Elegilo junto con title.keys.');
 }else for(const file of paths){
  if(!/\.zip$/i.test(file)){
   if(!NCA.test(path.basename(file)))throw Error(path.basename(file)+' no es un archivo de firmware de Switch.');
   files.push(onDisk(system,file,path.basename(file)));continue;
  }
  const zip=await openZip(file);
  for(const entry of zip.entries){
   const parts=entry.fileName.split('/'),last=parts.pop(),name=last==='00'?parts.pop()||'':last;
   if(!NCA.test(name)||!entry.uncompressedSize)continue;
   // The .zip is opened again when it is sent, which may be much later.
   files.push({source:'pc',id:file,system,folder:'',name,size:entry.uncompressedSize,head:Buffer.alloc(0),stream:async function*(){
    const again=await openZip(file);
    try{const found=again.entries.find(other=>other.fileName===entry.fileName);if(!found)throw Error('El .zip cambió. Elegilo otra vez.');yield* await again.stream(found);}finally{again.close();}
   }});
  }
  zip.close();
 }
 if(system==='switchfw'){
  if(!files.some(file=>/\.cnmt\.nca$/i.test(file.name))&&files.length<100)throw Error('No encontramos un firmware completo de Switch. Elegí el .zip o todos sus archivos .nca.');
  if(files.length>MAX_FILES||files.reduce((sum,file)=>sum+file.size,0)>MAX_FIRMWARE)throw Error('El firmware es más grande de lo esperado.');
 }
 return choose(system,files);
}
/** Whether a row sent by the Deck is one of these files. */
const accepts=(system,name,size)=>system==='switchkeys'?KEYS.test(name)&&size>0&&size<=MAX_KEYS:system==='switchfw'&&NCA.test(name)&&size>0&&size<=MAX_FIRMWARE;
module.exports={localSwitch,choose,picked,accepts,keyKind,LABEL};
