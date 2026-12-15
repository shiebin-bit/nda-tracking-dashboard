const {createTaskAlerts,preferences}=require('./task-alerts.cjs');
const {app,BrowserWindow,Menu,Tray,Notification,nativeImage,ipcMain,dialog,shell,safeStorage,session,powerMonitor}=require('electron');
const {autoUpdater}=require('electron-updater');
const {spawn}=require('node:child_process');
const {randomBytes,randomUUID}=require('node:crypto');
const fs=require('node:fs/promises');
const {existsSync,createWriteStream}=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {DatabaseSync,backup}=require('node:sqlite');
const {normalizeCloseAction,loginItemSettings,closeDisposition,hasUnsavedRendererState,createSerializedSettingsMutator,createCompleteQuitController}=require('./lifecycle.cjs');
const {createUpdateController}=require('./updater.cjs');
const {launchVerifiedInstaller,prepareUpdateInstallLifecycle,recoverUpdateRuntime,stopBackendForUpdate}=require('./update-install.cjs');

app.setName('NDA Tracker');
if(process.platform==='win32')app.setAppUserModelId('my.nda-tracker.desktop');
app.setPath('userData',process.env.NDA_DESKTOP_DATA_DIR?path.resolve(process.env.NDA_DESKTOP_DATA_DIR):path.join(process.env.LOCALAPPDATA||app.getPath('appData'),'NDA Tracker'));
const dataRoot=app.getPath('userData');
const appRoot=path.resolve(__dirname,'..');
const database=path.join(dataRoot,'nda-tracker.sqlite');
const settingsPath=path.join(dataRoot,'desktop-settings.json');
const backupDirectory=path.join(dataRoot,'backups');
const converter=app.isPackaged?path.join(process.resourcesPath,'libreoffice','program','soffice.com'):process.env.NDA_LIBREOFFICE_PATH||'C:\\Program Files\\LibreOffice\\program\\soffice.com';
let win,tray,backend,origin='',token='',quitting=false,restarting=false,settings={};
let log,updateController;let pending=new Map();let operationRunning=false,systemShutdown=false,exiting=false,exitingForUpdate=false,updateTransition=false,updateBackendShutdownUncertain=false,pendingShow=false,windowReady=false;

async function readSettings(){try{const value=JSON.parse(await fs.readFile(settingsPath,'utf8'));return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}catch(error){if(error.code==='ENOENT')return {};throw new Error('Desktop settings could not be read. Restore desktop-settings.json from a safe copy.');}}
async function writeSettings(value){const temp=`${settingsPath}.${randomUUID()}.tmp`;await fs.writeFile(temp,JSON.stringify(value),{flag:'wx',mode:0o600});await fs.rename(temp,settingsPath);settings=value;}
const mutateSettings=createSerializedSettingsMutator(()=>settings,writeSettings);
function apiKey(){if(!settings.encryptedApiKey)return '';if(!safeStorage.isEncryptionAvailable())throw new Error('Windows credential protection is unavailable. Email stays disabled.');return safeStorage.decryptString(Buffer.from(settings.encryptedApiKey,'base64'));}
function safeLog(value){log?.write(`${new Date().toISOString()} ${value}\n`);}
async function startBackend(){
  token=randomBytes(32).toString('hex');
  let key='';try{key=apiKey();}catch(error){safeLog('Saved email credential could not be decrypted; re-enter it in Settings.');}
  // Never inherit the developer's database, email key, or network binding into a user's workspace.
  const env={...process.env,ELECTRON_RUN_AS_NODE:'1',NDA_DESKTOP:'1',NDA_DESKTOP_TOKEN:token,NDA_SQLITE_PATH:database,PORT:'0',PUBLIC_DIR:path.join(appRoot,'dist','public'),NDA_CONVERTER_URL:'local',NDA_LIBREOFFICE_PATH:converter,NDA_DOCUMENT_FONT_PATH:path.join(process.env.WINDIR||'C:\\Windows','Fonts','times.ttf'),NDA_BACKUP_DIR:backupDirectory,NDA_TEMP_DIR:path.join(dataRoot,'temp'),BREVO_API_KEY:key,BREVO_SENDER_EMAIL:settings.senderEmail||''};
  delete env.DATABASE_URL;delete env.NDA_DB_PASSWORD;delete env.NDA_ALLOWED_HOSTS;
  const child=spawn(process.execPath,[path.join(appRoot,'dist','server','server','index.js')],{cwd:appRoot,env,windowsHide:true,stdio:['ignore','pipe','pipe','ipc']});backend=child;
  let ready=false;
  child.once('exit',()=>{
    if(backend===child)backend=null;
    for(const [id,entry] of pending){clearTimeout(entry.timer);entry.reject(new Error('The background service stopped.'));pending.delete(id);}
    if(ready&&!quitting&&!restarting){dialog.showErrorBox('NDA Tracker stopped','The background service stopped unexpectedly. Your saved data is kept. Restart NDA Tracker.');app.quit();}
  });
  child.stdout.on('data',bytes=>log?.write(bytes));child.stderr.on('data',bytes=>log?.write(bytes));
  child.on('message',message=>{
    if(message?.type==='result'){const entry=pending.get(message.id);if(entry){pending.delete(message.id);clearTimeout(entry.timer);message.error?entry.reject(new Error(message.error)):entry.resolve(message.result);}}
  });
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{child.once('exit',()=>reject(new Error('The local workspace did not start within 90 seconds.')));child.kill();},90_000);
    const fail=()=>{clearTimeout(timer);reject(new Error('The local workspace could not start. See the desktop log in your data folder.'));};
    child.once('error',fail);child.once('exit',fail);
    const onReady=message=>{if(message?.type!=='ready')return;clearTimeout(timer);child.removeListener('error',fail);child.removeListener('exit',fail);child.removeListener('message',onReady);origin=`http://127.0.0.1:${message.port}`;ready=true;resolve();};child.on('message',onReady);
  });
  await session.defaultSession.cookies.set({url:origin,name:'nda-desktop-session',value:token,httpOnly:true,sameSite:'strict',path:'/'});
}
function backendRequest(type,extra={}){if(!backend?.connected)return Promise.reject(new Error('The background service is unavailable.'));const id=randomUUID();return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{pending.delete(id);reject(new Error('The operation timed out. Check the data folder before retrying.'));},120_000);pending.set(id,{resolve,reject,timer});backend.send({id,type,...extra});});}
async function stopBackend(){
  const child=backend;if(!child)return;
  await new Promise((resolve,reject)=>{const timer=setTimeout(()=>child.kill(),27_000);const timeout=setTimeout(()=>reject(new Error('The background service is still closing. The active database has not been replaced.')),35_000);child.once('exit',()=>{clearTimeout(timer);clearTimeout(timeout);resolve();});if(child.connected)child.send({type:'shutdown'});else child.kill();});
}
async function stopBackendStrict(){
  try{const result=await stopBackendForUpdate(backend);updateBackendShutdownUncertain=false;return result;}
  catch(error){updateBackendShutdownUncertain=error.updateShutdownUncertain===true;throw error;}
}
function showWindow(){
  if(!windowReady){pendingShow=true;return;}
  pendingShow=false;
  if(win){if(win.isMinimized())win.restore();win.show();win.focus();return;}
  win=new BrowserWindow({title:'NDA Tracker',icon:path.join(__dirname,'nda-tracker.ico'),width:1440,height:960,minWidth:390,minHeight:620,show:false,backgroundColor:'#f6f7f3',webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,webSecurity:true}});
  win.setMenuBarVisibility(false);
  win.webContents.setWindowOpenHandler(({url})=>{
    try{const parsed=new URL(url);if(parsed.origin===origin)return {action:'allow',overrideBrowserWindowOptions:{webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true}}};if(parsed.protocol==='https:'&&['app.brevo.com','help.brevo.com'].includes(parsed.hostname))shell.openExternal(url);}catch{}
    return {action:'deny'};
  });
  win.webContents.on('will-navigate',(event,url)=>{if(new URL(url).origin!==origin)event.preventDefault();});
  // Do not prevent query-session-end: Windows must remain free to shut down or log out.
  win.on('query-session-end',()=>{});
  win.on('session-end',()=>{systemShutdown=true;quitting=true;});
  win.on('close',event=>{
    const disposition=closeDisposition({closeAction:settings.closeAction,trayAvailable:hasFunctionalTray(),systemShutdown});
    if(disposition==='allow'||exiting||exitingForUpdate)return;
    event.preventDefault();
    if(disposition==='hide')hideToTray(true);
    else void completeQuit.request();
  });
  win.on('closed',()=>{win=null;});win.once('ready-to-show',()=>win.show());void win.loadURL(origin);
}
function trusted(event){if(!win||event.sender!==win.webContents||event.senderFrame!==win.webContents.mainFrame||new URL(event.senderFrame.url).origin!==origin)throw new Error('Untrusted desktop request.');}
let activeAlert;
function openActions(){
  if(quitting||exiting||restarting)return;
  showWindow();
  if(!win||win.isDestroyed())return;
  const target=win.webContents;
  const open=()=>{if(!target.isDestroyed())target.send('desktop:open-actions');};
  if(target.isLoadingMainFrame())target.once('did-finish-load',open);else open();
}
function notifyTasks(title,body){
  const alert=new Notification({title,body,icon:path.join(__dirname,'nda-tracker.ico')});
  activeAlert=alert;
  alert.on('click',openActions);
  alert.on('failed',()=>safeLog('Windows could not show the task reminder.'));
  alert.on('close',()=>{if(activeAlert===alert)activeAlert=null;});
  alert.show();
}
const taskAlerts=createTaskAlerts({
  read:()=>settings,save:day=>mutateSettings(current=>({...current,lastTaskAlert:day})),
  load:()=>backendRequest('task-counts'),notify:notifyTasks,
  available:()=>windowReady&&!quitting&&!restarting&&!exiting&&!operationRunning&&backend?.connected&&Notification.isSupported(),
});
function checkTasks(force=false){void taskAlerts.tick(force).catch(()=>safeLog('Task reminder check failed.'));}
function desktopStatus(){return {alerts:{...preferences(settings),supported:Notification.isSupported()},version:app.getVersion(),dataDirectory:dataRoot,mailConfigured:!!settings.encryptedApiKey,senderEmail:settings.senderEmail||'',openAtLogin:app.getLoginItemSettings(loginItemSettings(process.execPath)).openAtLogin,closeAction:normalizeCloseAction(settings.closeAction),converterAvailable:existsSync(converter),backgroundRunning:!!backend,update:updateController?.getState()||{status:'disabled'}};}
async function requireSavedForms(){if(await win.webContents.executeJavaScript('document.documentElement.dataset.ndaDirty === "true"'))throw new Error('Save or discard your unsaved changes before changing the connection or restoring a backup.');}
function hasFunctionalTray(){return !!tray&&!tray.isDestroyed();}
function showMessageBox(options){
  if(win&&!win.isDestroyed()){
    if(win.isMinimized())win.restore();
    if(!win.isVisible())win.show();
    win.focus();
    if(win.isEnabled())return dialog.showMessageBox(win,options);
  }
  return dialog.showMessageBox(options);
}
function hideToTray(explain=false){
  if(quitting||completeQuit.isPending())return false;
  if(!hasFunctionalTray()){void completeQuit.request();return false;}
  if(win&&!win.isDestroyed())win.hide();
  if(explain&&!settings.explainedBackground){
    try{tray.displayBalloon({title:'NDA Tracker is still running',content:'Reminders continue in the system tray. Use Quit NDA Tracker to stop.'});}
    catch(error){safeLog(`The tray notification could not be displayed: ${error.message}`);return true;}
    void mutateSettings(current=>({...current,explainedBackground:true})).catch(error=>safeLog(`The tray preference could not be saved: ${error.message}`));
  }
  return true;
}
async function rendererIsDirty(){
  if(!win||win.isDestroyed()||win.webContents.isDestroyed())return false;
  try{const [workspaceDirty,desktopSettingsDirty]=await win.webContents.executeJavaScript('[document.documentElement.dataset.ndaDirty === "true", document.documentElement.dataset.ndaDesktopDirty === "true"]');return hasUnsavedRendererState(workspaceDirty,desktopSettingsDirty);}
  catch(error){safeLog(`Unsaved changes could not be checked: ${error.message}`);return true;}
}
async function inspectUpdateSafety(){
  if(!win||win.isDestroyed()||win.webContents.isDestroyed())return 'Open the NDA Tracker window before installing the update.';
  try{
    const [workspaceDirty,desktopSettingsDirty,busy]=await win.webContents.executeJavaScript('[document.documentElement.dataset.ndaDirty === "true", document.documentElement.dataset.ndaDesktopDirty === "true", document.documentElement.dataset.ndaBusy === "true"]');
    if(hasUnsavedRendererState(workspaceDirty,desktopSettingsDirty))return 'Save your unsaved workspace and desktop settings before installing the update.';
    if(busy)return 'Wait for the current workspace operation to finish before installing the update.';
    return '';
  }catch(error){safeLog(`Update safety state could not be checked: ${error.message}`);return 'NDA Tracker could not confirm that the workspace is ready to restart.';}
}
const completeQuit=createCompleteQuitController({
  isOperationRunning:()=>operationRunning,
  isDirty:rendererIsDirty,
  confirmDirtyQuit:async()=>{const answer=await showMessageBox({type:'warning',title:'Quit NDA Tracker?',message:'You have unsaved changes.',detail:'Quit only if you are willing to discard those changes. Saved agreements, documents and settings will be kept.',buttons:['Cancel','Quit without saving'],defaultId:0,cancelId:0,noLink:true});return answer.response===1;},
  showOperationBlocked:()=>showMessageBox({type:'info',title:'NDA Tracker is busy',message:'Wait for the current desktop operation to finish before quitting.',detail:'A backup, restore, or email connection change may still be in progress.',buttons:['OK'],defaultId:0,cancelId:0,noLink:true}),
  stopBackend:async()=>{await mutateSettings.flush();await stopBackend();},
  setQuitting:value=>{quitting=value;if(win&&!win.isDestroyed())win.setEnabled(!value);},
  finishExit:()=>{exiting=true;if(hasFunctionalTray())tray.destroy();log?.end();app.exit(0);},
  showShutdownError:error=>showMessageBox({type:'error',title:'NDA Tracker could not quit',message:'The background service is still closing.',detail:`NDA Tracker remains open to protect the active workspace. ${error.message}`,buttons:['OK'],defaultId:0,cancelId:0,noLink:true}),
});
function reloadSoon(){setTimeout(()=>{if(win&&!win.isDestroyed())void win.loadURL(origin);},150);}
function pauseReminders(file){const db=new DatabaseSync(file);try{db.exec('PRAGMA trusted_schema=OFF');db.prepare("UPDATE workspace SET settings=json_set(settings,'$.automaticRemindersEnabled',json('false')) WHERE id=1").run();}finally{db.close();}}
async function snapshot(source,destination){const db=new DatabaseSync(source,{readOnly:true});try{await backup(db,destination);}finally{db.close();}}
async function verifyBackup(file){const {verifySqliteBackup}=await import(pathToFileURL(path.join(appRoot,'dist','server','server','sqlite-backup.js')).href);await verifySqliteBackup(file);}
async function createFinalUpdateBackup(version){
  const directory=path.join(backupDirectory,'before-update');
  await fs.mkdir(directory,{recursive:true});
  const safeVersion=String(version).replace(/[^0-9A-Za-z.-]+/g,'-').slice(0,80)||'unknown';
  const fileName=`before-${app.getVersion()}-to-${safeVersion}-${Date.now()}-${randomUUID()}.sqlite`;
  const destination=path.join(directory,fileName);
  const partial=path.join(directory,`.${fileName}.${randomUUID()}.partial`);
  try{await snapshot(database,partial);await verifyBackup(partial);await fs.rename(partial,destination);return destination;}
  catch(error){await fs.rm(partial,{force:true}).catch(()=>{});throw error;}
}
function broadcastUpdateState(state){
  if(!win||win.isDestroyed()||win.webContents.isDestroyed())return;
  win.webContents.send('desktop:update-state',state);
}
function setUpdateProgress(progress){
  if(win&&!win.isDestroyed())win.setProgressBar(progress?progress.percent/100:-1);
  if(hasFunctionalTray())tray.setToolTip(progress?`NDA Tracker · Downloading update ${Math.round(progress.percent)}%`:'NDA Tracker · Background reminders');
}
function beginUpdateTransition(){
  updateTransition=true;restarting=true;quitting=true;
}
async function clearPendingUpdate(){
  await mutateSettings(current=>{if(!Object.hasOwn(current,'pendingUpdate'))return current;const next={...current};delete next.pendingUpdate;return next;});
}
async function cleanupBackendAfterFailedUpdate(){
  const child=backend;
  if(!child){updateBackendShutdownUncertain=false;return true;}
  try{await stopBackendForUpdate(child);updateBackendShutdownUncertain=false;return true;}
  catch(error){
    if(error.backendExited===true||backend!==child||!backend){updateBackendShutdownUncertain=false;return true;}
    updateBackendShutdownUncertain=true;safeLog(`Failed update cleanup could not confirm backend exit: ${error.message}`);return false;
  }
}
async function reloadWindowAfterUpdateRecovery(){
  if(!win||win.isDestroyed()||win.webContents.isDestroyed())throw new Error('The NDA Tracker window is unavailable.');
  await win.loadURL(origin);
}
function finishFatalUpdateExit(){
  exiting=true;if(hasFunctionalTray())tray.destroy();log?.end();app.quit();
}
async function recoverUpdateInstall(error,backupPath){
  let settingsError;
  const transitionStarted=updateTransition;
  try{await clearPendingUpdate();}catch(failure){settingsError=failure;safeLog(`Pending update marker could not be cleared: ${failure.message}`);}
  const recovery=transitionStarted?await recoverUpdateRuntime({
    shutdownUncertain:updateBackendShutdownUncertain,
    backendPresent:()=>!!backend,
    backendConnected:()=>!!backend?.connected,
    cleanupBackend:cleanupBackendAfterFailedUpdate,
    startBackend,
    reloadWindow:reloadWindowAfterUpdateRecovery,
  }):{recovered:true,safeToExit:false};
  if(recovery.recovered){
    updateBackendShutdownUncertain=false;updateTransition=false;restarting=false;quitting=false;
    if(win&&!win.isDestroyed()){win.setEnabled(true);if(win.isMinimized())win.restore();win.show();win.focus();}
    const detail=`The installer was not started. The local workspace is running again and the downloaded update can be retried.${backupPath?` A verified safety backup was saved to ${backupPath}.`:''} ${error.message}${settingsError?' The pending-update record could not be cleared and will be replaced on the next attempt.':''}`;
    await showMessageBox({type:'error',title:'Update installation stopped',message:'NDA Tracker recovered safely.',detail,buttons:['OK'],defaultId:0,cancelId:0,noLink:true});
    return true;
  }
  safeLog(`Update recovery failed: ${recovery.error?.message||'unknown error'}`);
  const backupDetail=backupPath?` A verified safety backup is available at ${backupPath}.`:'';
  const detail=recovery.safeToExit
    ?`The installer was not started. NDA Tracker could not restore the local workspace, but the background service is fully stopped.${backupDetail} NDA Tracker must close. Restart it and retry the update. ${recovery.error?.message||''}`
    :`The installer was not started, and NDA Tracker cannot confirm that its background service stopped.${backupDetail} The window will remain disabled to protect the workspace. Contact IT support before ending processes or restarting Windows. ${recovery.error?.message||''}`;
  await dialog.showMessageBox({type:'error',title:'NDA Tracker recovery required',message:recovery.safeToExit?'NDA Tracker must close safely.':'The local workspace is quarantined.',detail,buttons:[recovery.safeToExit?'Close NDA Tracker':'OK'],defaultId:0,cancelId:0,noLink:true});
  if(recovery.safeToExit)finishFatalUpdateExit();
  return false;
}
function initializeUpdater(){
  updateController=createUpdateController({
    updater:autoUpdater,
    enabled:app.isPackaged&&process.platform==='win32',
    currentVersion:app.getVersion(),
    logError:async(context,error)=>safeLog(`${context}: ${error instanceof Error?error.message:String(error)}`),
    onProgress:setUpdateProgress,
    onStateChanged:broadcastUpdateState,
    prepareInstall:version=>prepareUpdateInstallLifecycle({
      inspectRenderer:inspectUpdateSafety,
      confirmInstall:async()=>{const answer=await showMessageBox({type:'warning',title:'Install NDA Tracker update?',message:`Install version ${version} and restart NDA Tracker?`,detail:'Save all work first. NDA Tracker will stop its local background service, create and verify a complete safety backup, then start the downloaded installer. Automatic reminder preferences will not be changed.',buttons:['Cancel','Install and restart'],defaultId:0,cancelId:0,noLink:true});return answer.response===1;},
      beginTransition:beginUpdateTransition,
      setWindowEnabled:enabled=>{if(win&&!win.isDestroyed())win.setEnabled(enabled);},
      flushSettings:()=>mutateSettings.flush(),
      stopBackend:stopBackendStrict,
      createFinalBackup:()=>createFinalUpdateBackup(version),
      recover:error=>recoverUpdateInstall(error),
    }),
    beforeLaunch:async(artifact,prepared)=>{await mutateSettings(current=>({...current,pendingUpdate:{from:app.getVersion(),to:artifact.version,backupPath:prepared.backupPath,startedAt:new Date().toISOString()}}));},
    launchInstaller:artifact=>launchVerifiedInstaller(artifact,{spawn,installDirectory:path.dirname(process.execPath)}),
    onInstallError:(error,prepared)=>recoverUpdateInstall(error,prepared?.backupPath),
    onLaunchSuccess:async()=>{exitingForUpdate=true;exiting=true;if(hasFunctionalTray())tray.destroy();log?.end();app.quit();},
  });
}
async function reconcilePendingUpdate(){
  const marker=settings.pendingUpdate;
  if(!marker||typeof marker!=='object'||typeof marker.to!=='string')return null;
  if(app.getVersion()===marker.to){await clearPendingUpdate();return {type:'info',title:'NDA Tracker updated',message:`NDA Tracker was updated to version ${app.getVersion()}.`,detail:'Your workspace and reminder preferences were kept.',buttons:['OK'],noLink:true};}
  if(marker.reportedAt)return null;
  await mutateSettings(current=>({...current,pendingUpdate:{...marker,reportedAt:new Date().toISOString()}}));
  return {type:'warning',title:'Update may not have completed',message:`NDA Tracker is still running version ${app.getVersion()}.`,detail:`The attempted update to ${marker.to} did not complete. Check for updates and retry. Your workspace was not replaced.${marker.backupPath?` The pre-update backup is ${marker.backupPath}.`:''}`,buttons:['OK'],noLink:true};
}
async function manualBackup(){const chosen=await dialog.showSaveDialog(win,{title:'Save complete NDA Tracker backup',defaultPath:path.join(app.getPath('documents'),`NDA-Tracker-${new Date().toISOString().slice(0,10)}.sqlite`),filters:[{name:'NDA Tracker database',extensions:['sqlite']}]});if(chosen.canceled||!chosen.filePath)return {canceled:true};if(path.resolve(chosen.filePath)===database)throw new Error('Choose a backup location outside the active database file.');await backendRequest('backup',{path:chosen.filePath});return {canceled:false,fileName:path.basename(chosen.filePath)};}
async function restoreBackup(){
  await requireSavedForms();
  const chosen=await dialog.showOpenDialog(win,{title:'Restore complete NDA Tracker backup',properties:['openFile'],filters:[{name:'NDA Tracker database',extensions:['sqlite']}]});
  if(chosen.canceled||!chosen.filePaths[0])return {canceled:true};
  const source=path.resolve(chosen.filePaths[0]);if(source===database)throw new Error('Choose a saved backup, not the active database.');
  const {verifySqliteBackup}=await import(pathToFileURL(path.join(appRoot,'dist','server','server','sqlite-backup.js')).href);await verifySqliteBackup(source,{allowLegacyV1:true});
  const answer=await dialog.showMessageBox(win,{type:'warning',title:'Restore complete workspace?',message:'Replace this computer’s workspace with the selected backup?',detail:'Agreements, documents, files and history will be restored. A safety backup is saved first. Automatic reminders will be paused. Your email connection stays on this computer.',buttons:['Cancel','Restore workspace'],defaultId:0,cancelId:0,noLink:true});
  if(answer.response!==1)return {canceled:true};
  const staged=path.join(dataRoot,`restore-${randomUUID()}.sqlite`);
  try{
    await snapshot(source,staged);await verifySqliteBackup(staged,{allowLegacyV1:true});
    const {Pool}=await import(pathToFileURL(path.join(appRoot,'dist','server','server','db.js')).href);
    const stagedPool=new Pool(staged,{skipMigrationSafetyBackup:true});await stagedPool.end();
    await verifySqliteBackup(staged);pauseReminders(staged);
  }
  catch(error){for(const suffix of ['','-wal','-shm'])await fs.rm(`${staged}${suffix}`,{force:true}).catch(()=>{});throw error;}
  const safety=path.join(backupDirectory,`before-restore-${Date.now()}.sqlite`);
  restarting=true;win.setEnabled(false);let replaced=false;let stopped=false;
  try{
    await stopBackend();stopped=true;await snapshot(database,safety);await verifySqliteBackup(safety);
    await fs.rm(`${database}-wal`,{force:true});await fs.rm(`${database}-shm`,{force:true});await fs.rename(staged,database);
    replaced=true;await startBackend();reloadSoon();return {canceled:false,restored:true};
  }catch(error){
    if(stopped){
      if(backend)await stopBackend();
      if(replaced){await fs.rm(`${database}-wal`,{force:true});await fs.rm(`${database}-shm`,{force:true});await fs.copyFile(safety,database);pauseReminders(database);}
      await startBackend();reloadSoon();
    }
    throw new Error('Restore was not completed. The previous workspace was kept; automatic reminders may be paused.');
  }finally{restarting=false;win.setEnabled(true);await fs.rm(staged,{force:true}).catch(()=>{});}
}
function registerIpc(){
  const handlers={status:()=>desktopStatus(),folder:()=>shell.openPath(dataRoot),backup:manualBackup,restore:restoreBackup,
    'task-alerts':async input=>{
      if(typeof input?.enabled!=='boolean'||typeof input.time!=='string'||preferences({taskAlertTime:input.time}).time!==input.time)throw new Error('Choose a valid daily check time.');
      await mutateSettings(current=>({...current,taskAlerts:input.enabled,taskAlertTime:input.time}));
      checkTasks(true);
      return desktopStatus();
    },
    'test-alert':()=>{
      if(!Notification.isSupported())throw new Error('Windows notifications are unavailable.');
      notifyTasks('NDA Tracker · Test notification','Click to open Action Center. No email was sent.');
    },
    'report-pdf':async()=>{
      if(!await win.webContents.executeJavaScript("!!document.querySelector('#main[data-page=reports] .management-sheet')"))throw new Error('Open the management report before exporting.');
      return win.webContents.printToPDF({pageSize:'A4',landscape:true,printBackground:true,preferCSSPageSize:true});
    },
    'update-check':()=>updateController.check(),
    'update-download':()=>updateController.download(),
    'update-install':()=>updateController.install(),
    startup:async enabled=>{if(typeof enabled!=='boolean')throw new Error('Choose a valid startup preference.');app.setLoginItemSettings({openAtLogin:enabled,...loginItemSettings(process.execPath)});return desktopStatus();},
    'close-action':async action=>{if(action!=='tray'&&action!=='quit')throw new Error('Choose a valid close preference.');await mutateSettings(current=>({...current,closeAction:action}));return desktopStatus();},
    mail:async input=>{
      await requireSavedForms();
      if(!input||typeof input!=='object'||typeof input.senderEmail!=='string'||input.senderEmail.length>500)throw new Error('Enter a valid sender email.');
      const senderEmail=input.senderEmail.trim();if(senderEmail&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(senderEmail))throw new Error('Enter a valid sender email.');
      let encryptedApiKey;
      if(input.clearKey===true)encryptedApiKey=null;
      else if(typeof input.apiKey==='string'&&input.apiKey.trim()){
        if(input.apiKey.trim().length<20||input.apiKey.length>4096)throw new Error('Enter a valid Brevo API key.');
        if(!safeStorage.isEncryptionAvailable())throw new Error('Windows credential protection is unavailable; the key was not saved.');
        encryptedApiKey=safeStorage.encryptString(input.apiKey.trim()).toString('base64');
      }
      let previousMail;restarting=true;win.setEnabled(false);let stopped=false;
      try{
        await stopBackend();stopped=true;pauseReminders(database);
        await mutateSettings(current=>{
          previousMail={senderEmail:current.senderEmail,hasSenderEmail:Object.hasOwn(current,'senderEmail'),encryptedApiKey:current.encryptedApiKey,hasEncryptedApiKey:Object.hasOwn(current,'encryptedApiKey')};
          const next={...current,senderEmail};
          if(encryptedApiKey===null)delete next.encryptedApiKey;else if(encryptedApiKey!==undefined)next.encryptedApiKey=encryptedApiKey;
          return next;
        });
        await startBackend();reloadSoon();
      }
      catch(error){
        if(stopped){
          if(backend)await stopBackend();
          if(previousMail)await mutateSettings(current=>{const next={...current};if(previousMail.hasSenderEmail)next.senderEmail=previousMail.senderEmail;else delete next.senderEmail;if(previousMail.hasEncryptedApiKey)next.encryptedApiKey=previousMail.encryptedApiKey;else delete next.encryptedApiKey;return next;});
          await startBackend();reloadSoon();
        }
        throw new Error('The new connection could not be applied. The previous connection was kept; automatic reminders are paused.');
      }
      finally{restarting=false;win.setEnabled(true);}return desktopStatus();
    }};
  for(const [name,handler] of Object.entries(handlers))ipcMain.handle(`desktop:${name}`,async(event,input)=>{trusted(event);const exclusive=['mail','backup','restore','update-install'].includes(name);const mutating=['startup','close-action','task-alerts','mail','backup','restore','update-install'].includes(name);if((mutating||name.startsWith('update-'))&&(completeQuit.isPending()||quitting))throw new Error('NDA Tracker is quitting.');if((exclusive||mutating)&&operationRunning)throw new Error('Another desktop operation is still running.');if(exclusive)operationRunning=true;try{return await handler(input);}finally{if(exclusive)operationRunning=false;}});
}
if(!app.requestSingleInstanceLock())app.quit();
else{
  app.on('second-instance',()=>showWindow());app.on('window-all-closed',()=>{});app.on('activate',()=>showWindow());
  app.on('before-quit',event=>{if(systemShutdown||exiting||exitingForUpdate)return;event.preventDefault();void completeQuit.request();});
  app.whenReady().then(async()=>{
    await fs.mkdir(dataRoot,{recursive:true});await fs.mkdir(backupDirectory,{recursive:true});settings=await readSettings();
    const logPath=path.join(dataRoot,'desktop.log');const details=await fs.stat(logPath).catch(()=>null);if(details?.size>2*1024*1024)await fs.rename(logPath,`${logPath}.previous`).catch(()=>undefined);log=createWriteStream(logPath,{flags:'a'});
    tray=new Tray(nativeImage.createFromPath(path.join(appRoot,'public','ffm-logo.png')).resize({width:18,height:18}));tray.setToolTip('NDA Tracker · Background reminders');tray.on('double-click',()=>showWindow());
    tray.setContextMenu(Menu.buildFromTemplate([{label:'Open NDA Tracker',click:()=>showWindow()},{label:'Minimize to tray',click:()=>hideToTray()},{label:'Open data folder',click:()=>shell.openPath(dataRoot)},{type:'separator'},{label:'Quit NDA Tracker',click:()=>void completeQuit.request()}]));
    initializeUpdater();const pendingUpdateNotice=await reconcilePendingUpdate();registerIpc();await startBackend();windowReady=true;
    setInterval(()=>checkTasks(),60000).unref();checkTasks(true);
    powerMonitor.on('resume',()=>{backend?.send({type:'wake'});checkTasks(true);});powerMonitor.on('shutdown',()=>{systemShutdown=true;quitting=true;});
    if(pendingShow||!process.argv.includes('--background'))showWindow();
    if(pendingUpdateNotice)setTimeout(()=>{void showMessageBox(pendingUpdateNotice);},500);
    if(updateController.getState().status!=='disabled')setTimeout(()=>{void updateController.check();},1_500);
  }).catch(error=>{if(quitting||exiting||completeQuit.isPending())return;dialog.showErrorBox('NDA Tracker could not start',error.message);app.quit();});
}
