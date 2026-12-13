const path = require('node:path');
const { execFile, spawn } = require('node:child_process');
const { promisify } = require('node:util');
const { getSetting, setSetting } = require('./db.cjs');

const exec = promisify(execFile);
const native = path.join(path.dirname(__dirname).replace(/app\.asar$/,'app.asar.unpacked'), 'focus-native');
const powershell = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const psArgs = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'RemoteSigned', '-File', path.join(native, 'Focus-Window.ps1')];
const columns = 'Name,Device Name,Type,Direction,Device State,Default,Default Multimedia,Item ID';

async function run(program, args) {
  const { stdout } = await exec(program, args, { windowsHide:true, timeout:18000, maxBuffer:2**20 });
  return stdout.replace(/^\uFEFF/, '').trim();
}

function sound(args) {
  return run(path.join(native,'audio','svcl.exe'), args);
}

async function audioDevices() {
  const rows = JSON.parse(await sound(['/sjson', '', '/Columns', columns]));
  return rows.filter(row => row.Type === 'Device' && row.Direction === 'Render' && row['Device State'] === 'Active')
    .map(row => ({id:row['Item ID'], name:[row.Name,row['Device Name']].filter(Boolean).join(' · '), roles:[row.Default,row['Default Multimedia']].map(value=>value==='Render')}));
}

async function devices(core) {
  if (process.platform !== 'win32') throw Error('Focus está disponible en Windows.');
  const [list,audio] = await Promise.all([run(powershell,[...psArgs,'-List']),audioDevices().catch(()=>null)]);
  return {monitors:JSON.parse(list),audio:audio||[],audioAvailable:audio!==null,preferences:getSetting(core.db,'focusPreferences',{}),status:status()};
}

let session = null;
let last = {active:false, message:''};
function status() { return session ? {active:true,message:session.message} : last; }

async function restore(current) {
  if (!current.audio || !current.previous.some(Boolean)) return;
  const rows = await audioDevices();
  for (const [role, id] of current.previous.entries()) {
    const chosen = rows.find(row=>row.roles[role]);
    if (id && chosen?.id===current.audio && id!==chosen.id && rows.some(row=>row.id===id)) {
      await sound(['/SetDefault',id,String(role)]);
    }
  }
}

function finish(current, message) {
  if (current.finishing) return current.finishing;
  current.finishing = (async()=>{
    try { await restore(current); }
    catch { message += ' Revisá la salida de audio en Windows.'; }
    if (session===current) session=null;
    last={active:false,message};
  })();
  return current.finishing;
}

async function stop() {
  const current=session;
  if (!current) return status();
  await current.started;
  current.watcher?.kill();
  await finish(current,'Focus finalizado.');
  return status();
}

async function start(core, request) {
  if (session) throw Error('Ya hay una sesión Focus activa.');
  const current={audio:'',previous:[],message:'Detectando pantalla y audio…'};
  session=current;
  const work=(async()=>{
    const { monitors,audio } = await devices(core);
    const selectedDisplay=monitors.find(display=>display.id===request.monitor);
    const selectedAudio=audio.find(device=>device.id===request.audio);
    if (request.monitor&&!selectedDisplay || request.audio&&!selectedAudio) throw Error('La pantalla o salida de audio ya no está disponible.');
    if (!selectedDisplay&&!selectedAudio) throw Error('Elegí una pantalla o una salida de audio.');
    current.audio=selectedAudio?.id||'';
    current.previous=[0,1].map(role=>audio.find(device=>device.roles[role])?.id);
    if (current.audio) {
      for (const [role,id] of current.previous.entries()) if (id!==current.audio) await sound(['/SetDefault',current.audio,String(role)]);
      const active=(await audioDevices()).find(row=>row.id===current.audio);
      if (!active?.roles.every(Boolean)) throw Error('Windows no confirmó el cambio de salida de audio.');
    }
    const launch={launcherId:request.launcherId,fileId:request.fileId,portId:request.portId};
    if (request.portId) launch.launcherId=core.port(request.portId).launcherId;
    const orbitals=launch.launcherId ? core.portFocusExecutable(launch.launcherId) : null;
    const result=await core.launch(launch,{returnProcess:true});
    if (!result.pid) { await finish(current,'Inicio de prueba.'); return; }
    const args=[...psArgs,'-RootPid',String(result.pid)];
    if (selectedDisplay) args.push('-Monitor',selectedDisplay.id);
    if (orbitals) args.push('-GameExe',orbitals);
    current.watcher=spawn(powershell,args,{windowsHide:true,stdio:['ignore','pipe','ignore']});
    current.message='Esperando la ventana del juego…';
    let output='';
    current.watcher.stdout.on('data',chunk=>{
      output=(output+chunk).slice(-300);
      if (output.includes('WINDOW ')) current.message='Focus activo. El audio vuelve al cerrar el juego.';
    });
    current.watcher.once('error',()=>void finish(current,'No se pudo iniciar el control de la ventana.'));
    current.watcher.once('exit',code=>void finish(current,code===0?'El juego se cerró. Focus finalizado.':'No se pudo ubicar o mover la ventana. Focus finalizado.'));
    setSetting(core.db,'focusPreferences',{monitor:selectedDisplay?.id||'',audio:current.audio});
  })();
  current.started=work.catch(()=>{});
  try { await work; }
  catch (error) { await finish(current,'Focus finalizado.'); throw error; }
  return status();
}

module.exports={devices,start,status,stop};
