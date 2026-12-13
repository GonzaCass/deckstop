const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {Core}=require('../electron/core.cjs');
const folders=require('../electron/sync-folders.cjs');
const workspace=require('../electron/deck-workspace.cjs');

test('el editor de dispositivos protege cambios externos y respalda el ajuste reemplazado',async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'deckstop-editor-'));
  const core=new Core(root,{test:true});
  try{
    const directory=path.join(root,'partidas','demo');
    fs.mkdirSync(directory,{recursive:true});
    const config=path.join(directory,'ajustes.json');
    fs.writeFileSync(config,'{"volume":35}');
    fs.writeFileSync(path.join(directory,'partida.sav'),'progreso');
    folders.register(core,'demo',directory);
    const input={side:'pc',folder:'demo',file:'ajustes.json'};
    const first=await workspace.config(core,null,input);
    const rows=await workspace.inspect(core,null,input);
    assert.deepEqual(rows.map(({kind})=>kind),['config','save']);
    await assert.rejects(workspace.config(core,null,{...input,etag:first.etag,text:'{'},true),/JSON/);
    fs.writeFileSync(config,'{"volume":40}');
    await assert.rejects(workspace.config(core,null,{...input,etag:first.etag,text:'{"volume":55}'},true),/cambió/);
    const current=await workspace.config(core,null,input);
    await workspace.config(core,null,{...input,etag:current.etag,text:'{"volume":55}'},true);
    assert.equal(fs.readFileSync(config,'utf8'),'{"volume":55}');
    const backup=path.join(core.stateDir,'sync-backups');
    const [entry]=fs.readdirSync(backup);
    assert.equal(fs.readFileSync(path.join(backup,entry,'ajustes.json'),'utf8'),'{"volume":40}');
    assert.equal((await workspace.fileCopy(core,null,{...input,file:'partida.sav'})).toString(),'progreso');
    await assert.rejects(workspace.fileCopy(core,null,{...input,file:'../partida.sav'}),/Elegí un archivo/);
  }finally{
    core.close();
    fs.rmSync(root,{force:true,recursive:true});
  }
});
