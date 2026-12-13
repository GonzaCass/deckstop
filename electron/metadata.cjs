const fs=require('node:fs'),path=require('node:path');const S=require('./shared.cjs');
function decode(s){return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/&#x([a-f0-9]+);/gi,(_,h)=>String.fromCodePoint(parseInt(h,16))).replace(/&#([0-9]+);/g,(_,h)=>String.fromCodePoint(Number(h))).replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&').trim();}
function tag(s,t){const m=s.match(new RegExp('<'+t+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+t+'>','i'));return m?decode(m[1]):'';}
function importMetadata(db,root){
  let count=0;
  const roms=path.join(root,'roms');
  if(!fs.existsSync(roms))return 0;
  const xmlFiles=[];
  for(const p of fs.readdirSync(roms,{withFileTypes:true})){
    if(!p.isDirectory()||p.isSymbolicLink())continue;
    const xml=path.join(roms,p.name,'gamelist.xml');
    if(!fs.existsSync(xml))continue;
    try{
      const st=fs.statSync(xml);
      if(st.size>60*1024**2)continue;
      xmlFiles.push({platform:p.name,xml,sig:`${st.size}:${Math.trunc(st.mtimeMs)}`});
    }catch{}
  }
  if(!xmlFiles.length)return 0;
  const stamp=xmlFiles.map(x=>`${x.platform}=${x.sig}`).join('|');
  const fileCount=db.prepare("SELECT COUNT(*) n FROM files WHERE category='roms'").get()?.n||0;
  const fullStamp=`${fileCount}#${stamp}`;
  try{
    const prev=db.prepare("SELECT value FROM settings WHERE key='metadataStamp'").get();
    if(prev&&JSON.parse(prev.value)===fullStamp)return 0;
  }catch{}
  const listPlatform=db.prepare("SELECT id,path,name,title FROM files WHERE category='roms' AND platform=?");
  const update=db.prepare('UPDATE files SET title=? WHERE id=?');
  const art=db.prepare('INSERT OR REPLACE INTO artwork VALUES(?,?)');
  const dirCache=new Map();
  const fileExistsFast=(targetPath)=>{
    const dir=path.dirname(targetPath);
    let entries=dirCache.get(dir);
    if(entries===undefined){
      try{entries=new Set(fs.readdirSync(dir).map(n=>n.toLowerCase()));}
      catch{entries=null;}
      dirCache.set(dir,entries);
    }
    return entries?entries.has(path.basename(targetPath).toLowerCase()):false;
  };
  db.exec('BEGIN');
  try{
    for(const {platform,xml} of xmlFiles){
      const rows=listPlatform.all(platform);
      if(!rows.length)continue;
      const byPath=new Map(), byName=new Map();
      for(const r of rows){
        byPath.set(r.path,r);
        let list=byName.get(r.name);
        if(!list){list=[];byName.set(r.name,list);}
        list.push(r);
      }
      let text;
      try{text=fs.readFileSync(xml,'utf8');}catch{continue;}
      for(const m of text.matchAll(/<game(?:\s[^>]*)?>([\s\S]*?)<\/game>/gi)){
        try{
          const rel=tag(m[1],'path'),name=tag(m[1],'name').slice(0,300);
          if(!rel||!name)continue;
          const target=path.resolve(path.dirname(xml),rel);
          if(!S.inside(root,target))continue;
          const matched=new Set();
          const exact=byPath.get(target);
          if(exact)matched.add(exact);
          const sameName=byName.get(path.basename(target));
          if(sameName)for(const r of sameName)matched.add(r);
          if(!matched.size)continue;
          let image=tag(m[1],'image')||tag(m[1],'thumbnail');
          if(image){
            image=path.resolve(path.dirname(xml),image);
            if(!S.inside(root,image)||!['.jpg','.jpeg','.png','.webp'].includes(path.extname(image).toLowerCase())||!fileExistsFast(image))image='';
          }
          for(const f of matched){
            if(f.title!==name)update.run(name,f.id);
            if(image)art.run(f.id,image);
            count++;
          }
        }catch{}
      }
    }
    db.prepare("INSERT OR REPLACE INTO settings(key,value) VALUES('metadataStamp',?)").run(JSON.stringify(fullStamp));
    db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e;}
  return count;
}
module.exports={importMetadata};
