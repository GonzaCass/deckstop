const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const U=require('../electron/app-update.cjs');
const temp=t=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'deckstop update ñ '));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;};
const sha=text=>crypto.createHash('sha256').update(text).digest('hex');
const server=(body,sum=sha(body))=>{const asked=[];return Object.assign(async url=>{asked.push(url);
 if(url.endsWith('/latest'))return new Response(null,{status:302,headers:{location:'https://github.com/GonzaCass/deckstop/releases/tag/v2.1.0'}});
 if(url.endsWith('SHA256SUMS.txt'))return new Response(sum+'  Deckstop.exe\n');
 if(url.includes('github.com/GonzaCass'))return new Response(null,{status:302,headers:{location:'https://release-assets.githubusercontent.com/x'}});
 return new Response(body,{headers:{'content-length':String(body.length)}});},{asked});};
test('Only a higher version is an update',()=>{
 assert.equal(U.isNewer('2.1.0','2.0.0'),true);assert.equal(U.isNewer('2.0.10','2.0.9'),true);assert.equal(U.isNewer('2.0.0','2.0.0'),false);assert.equal(U.isNewer('1.20.0','2.0.0'),false);
});
test('The new version is downloaded, checked and not downloaded twice',async t=>{
 const dir=temp(t),fetcher=server('nueva'),seen=[];
 assert.equal(await U.latest(fetcher),'2.1.0');
 const{file}=await U.download('2.1.0',dir,{fetcher,progress:p=>seen.push(p)});assert.equal(fs.readFileSync(file,'utf8'),'nueva');assert.equal(seen.at(-1),100);
 const before=fetcher.asked.length;await U.download('2.1.0',dir,{fetcher});assert.equal(fetcher.asked.length,before+1);
});
test('A download that is not the published one is dropped',async t=>{
 const dir=temp(t);await assert.rejects(U.download('2.1.0',dir,{fetcher:server('otra',sha('nueva'))}),/no coincide/);assert.deepEqual(fs.readdirSync(dir),[]);
 await assert.rejects(U.download('2.1.0',dir,{fetcher:async()=>new Response(null,{status:302,headers:{location:'https://example.com/x'}})}),/no permitido/);
 await assert.rejects(U.latest(async()=>new Response('',{status:200})),/última versión/);
});
test('The new version takes the place of the old one',async t=>{
 const dir=temp(t),source=path.join(dir,'n.exe'),target=path.join(dir,'Mi Deckstop.exe');fs.writeFileSync(source,'nueva');fs.writeFileSync(target,'vieja');
 await U.replace(source,target);assert.equal(fs.readFileSync(target,'utf8'),'nueva');assert.deepEqual(fs.readdirSync(dir).sort(),['Mi Deckstop.exe','n.exe']);
 await assert.rejects(U.replace(source,path.join(dir,'datos.txt')));
});
test('What an update leaves behind is removed, and a pending download is kept',t=>{
 const dir=temp(t),target=path.join(dir,'Deckstop.exe');for(const name of['Deckstop-2.0.0.exe','Deckstop-2.2.0.exe','Deckstop-2.2.0.exe.part','otro.exe','Deckstop.exe','Deckstop.exe.anterior'])fs.writeFileSync(path.join(dir,name),'x');
 U.clean(dir,target,'2.1.0');assert.deepEqual(fs.readdirSync(dir).sort(),['Deckstop-2.2.0.exe','Deckstop.exe','otro.exe']);
 assert.deepEqual(U.decode(U.encode(['--root','C:\\Mis juegos ñ'])),['--root','C:\\Mis juegos ñ']);
});
