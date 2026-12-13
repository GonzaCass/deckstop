
const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {createHash}=require('node:crypto');
const yauzl=require('yauzl');
const Bios=require('../electron/bios-export.cjs');

function readZip(file) {
  return new Promise((resolve,reject)=>{
    yauzl.open(file,{lazyEntries:true},(error,zip)=>{
      if(error){reject(error);return;}
      const output={};
      zip.on('error',reject).on('end',()=>resolve(output)).on('entry',entry=>{
        zip.openReadStream(entry,(err,stream)=>{
          if(err){reject(err);return;}
          const chunks=[];
          stream.on('data',chunk=>chunks.push(chunk));
          stream.on('error',reject).on('end',()=>{
            output[entry.fileName]=Buffer.concat(chunks);
            zip.readEntry();
          });
        });
      });
      zip.readEntry();
    });
  });
}

test('BIOS export matches by checksum, chooses a known alternative, and restores each target path',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'deckstop-bios-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const pool=path.join(root,'bios','coleccion');
  await fs.mkdir(pool,{recursive:true});
  const bytes=Buffer.from('firmware fixture');
  const checksum=createHash('sha256').update(bytes).digest('hex');
  const local=path.join(pool,'otro-nombre.bin');
  await fs.writeFile(local,bytes);
  await fs.writeFile(path.join(pool,'nombre-original.bin'),Buffer.from('wrong file data'));
  const choice=[checksum,bytes.length];
  const absent=['a'.repeat(64),bytes.length];
  const profile={label:'Prueba',version:'1',extractTo:'la raíz elegida',directory:'bios/',files:[
    ['bios/nombre-original.bin',[absent,choice]],
    ['bios/ps2/otra-ruta.bin',[choice]],
    ['bios/ausente.bin',[absent]]
  ]};
  const catalog={test:profile};
  await assert.rejects(Bios.plan(root,'__proto__',catalog),/destino/);
  const selection=await Bios.plan(root,'test',catalog);
  assert.deepEqual(Bios.summary(selection),{files:2,missing:1,bytes:bytes.length*2});
  assert.equal(selection.entries.every(entry=>entry.source===local),true);
  const target=path.join(root,'export.zip');
  await Bios.write(root,target,selection);
  const zip=await readZip(target);
  assert.deepEqual(zip['bios/nombre-original.bin'],bytes);
  assert.deepEqual(zip['bios/ps2/otra-ruta.bin'],bytes);
  assert.match(zip['LEEME-DECKSTOP.txt'].toString(),/bios\/ausente\.bin/);
  await assert.rejects(Bios.write(root,target,selection),/EEXIST/);
  const invalid=path.join(root,'fallo.zip');
  await fs.writeFile(local,Buffer.from('invalid firmware'));
  await assert.rejects(Bios.write(root,invalid,selection),/cambió|size mismatch/);
  await assert.rejects(fs.stat(invalid),{code:'ENOENT'});
});
