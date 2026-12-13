const {contextBridge,ipcRenderer}=require('electron');
function listen(channel,callback){
 const handler=(_event,value)=>callback(value);
 ipcRenderer.on(channel,handler);
 return()=>ipcRenderer.removeListener(channel,handler);
}
contextBridge.exposeInMainWorld('todojuegos',{
 call:(method,data)=>ipcRenderer.invoke('todojuegos',method,data),
 onChange:callback=>listen('library-change',callback),
 onDeckProgress:callback=>listen('deck-progress',callback),
 onGameExit:callback=>listen('game-exit',callback),
 onAppUpdate:callback=>listen('app-update',callback)
});
