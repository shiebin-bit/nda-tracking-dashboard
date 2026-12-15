const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('ndaDesktop',Object.freeze({
  setTaskAlerts:input=>ipcRenderer.invoke('desktop:task-alerts',input),
  testAlert:()=>ipcRenderer.invoke('desktop:test-alert'),
  onOpenActions:listener=>{
    const open=()=>listener();
    ipcRenderer.on('desktop:open-actions',open);
    return ()=>ipcRenderer.removeListener('desktop:open-actions',open);
  },
  reportPdf:()=>ipcRenderer.invoke('desktop:report-pdf'),
  status:()=>ipcRenderer.invoke('desktop:status'),
  saveMail:input=>ipcRenderer.invoke('desktop:mail',input),
  setOpenAtLogin:enabled=>ipcRenderer.invoke('desktop:startup',enabled),
  setCloseAction:action=>ipcRenderer.invoke('desktop:close-action',action),
  backup:()=>ipcRenderer.invoke('desktop:backup'),
  restore:()=>ipcRenderer.invoke('desktop:restore'),
  openDataFolder:()=>ipcRenderer.invoke('desktop:folder'),
  checkForUpdates:()=>ipcRenderer.invoke('desktop:update-check'),
  downloadUpdate:()=>ipcRenderer.invoke('desktop:update-download'),
  installUpdate:()=>ipcRenderer.invoke('desktop:update-install'),
  onUpdateState:listener=>{
    if(typeof listener!=='function')throw new TypeError('onUpdateState requires a callback.');
    const forward=(_event,state)=>listener(state);
    ipcRenderer.on('desktop:update-state',forward);
    return()=>ipcRenderer.removeListener('desktop:update-state',forward);
  },
}));
