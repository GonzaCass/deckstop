const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const Needs=require('../electron/port-needs.cjs');

test('un port dice qué archivo le falta y se coloca sin tocar el original',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'deckstop-needs-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const port=path.join(root,'port');fs.mkdirSync(path.join(port,'original_isos'),{recursive:true});
 fs.writeFileSync(path.join(port,'README.md'),'# Setup\n\nPut your ISO in `original_isos/` and start the game.\n');
 const {hint}=Needs.detect(port);
 assert.equal(hint.folder,'original_isos');assert.deepEqual(hint.extensions,['iso']);
 assert.deepEqual(Needs.present(port,hint),[]);
 const source=path.join(root,'Guitar Hero II.iso');fs.writeFileSync(source,'disco');
 const [placed]=await Needs.place(port,hint,source);
 assert.equal(fs.readFileSync(placed,'utf8'),'disco');assert.ok(fs.existsSync(source));
 assert.deepEqual(Needs.present(port,hint),['Guitar Hero II.iso']);
 await Needs.place(port,hint,source);
 fs.mkdirSync(path.join(root,'otro'));const other=path.join(root,'otro','Guitar Hero II.iso');fs.writeFileSync(other,'otro contenido');
 await assert.rejects(Needs.place(port,hint,other),/No se reemplazó/);
 assert.equal(fs.readFileSync(placed,'utf8'),'disco');
 await assert.rejects(Needs.place(port,{...hint,folder:'../afuera'},source),/fuera del port/);
 fs.writeFileSync(path.join(root,'juego.txt'),'x');await assert.rejects(Needs.place(port,hint,path.join(root,'juego.txt')),/pide un archivo/);
});
test('las instrucciones de compilación y las rutas externas no se confunden con la carpeta del juego',()=>{
 for(const text of ['Copy your `baserom.z64` to the root of the repository and run cmake.','Put your ISO in `../../secret/`.','Do not upload or share your ISO in the `roms/` folder.'])assert.equal(Needs.readDocument(text),null,text);
 assert.equal(Needs.readDocument('Copiá tu ROM en la carpeta `roms/`.').folder,'roms');
 assert.equal(Needs.readDocument('Copy the ROM here.','roms').folder,'roms');
 assert.equal(Needs.readDocument('Place your own `.bin` or `.iso` in a `discimage` folder beside the executable.').folder,'discimage');
 assert.equal(Needs.readDocument('Copy your ROM: it is in the `my-config` folder.'),null);
});
