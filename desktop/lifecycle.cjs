'use strict';

const CLOSE_ACTIONS=new Set(['tray','quit']);

function normalizeCloseAction(value){return CLOSE_ACTIONS.has(value)?value:'tray';}

function loginItemSettings(execPath){return {path:execPath,args:['--background']};}

function closeDisposition({closeAction,trayAvailable,systemShutdown}){
  if(systemShutdown)return 'allow';
  return normalizeCloseAction(closeAction)==='tray'&&trayAvailable?'hide':'quit';
}

function hasUnsavedRendererState(workspaceDirty,desktopSettingsDirty){return workspaceDirty===true||desktopSettingsDirty===true;}

function createSerializedSettingsMutator(readCurrent,writeCurrent){
  let writes=Promise.resolve();
  const mutate=mutator=>{
    const mutation=writes.then(async()=>{const next=mutator({...readCurrent()});await writeCurrent(next);return next;});
    writes=mutation.catch(()=>{});
    return mutation;
  };
  mutate.flush=()=>writes;
  return mutate;
}

function createCompleteQuitController({
  isOperationRunning,
  isDirty,
  confirmDirtyQuit,
  showOperationBlocked,
  stopBackend,
  setQuitting,
  finishExit,
  showShutdownError,
}){
  let pending=null;

  async function run(){
    let quittingSet=false;
    try{
      if(isOperationRunning()){
        await showOperationBlocked();
        return false;
      }
      if(await isDirty()&&!await confirmDirtyQuit())return false;
      if(isOperationRunning()){
        await showOperationBlocked();
        return false;
      }
      setQuitting(true);quittingSet=true;
      await stopBackend();
      finishExit();
      return true;
    }catch(error){
      if(quittingSet)setQuitting(false);
      try{await showShutdownError(error);}catch{}
      return false;
    }
  }

  return {
    isPending:()=>pending!==null,
    request(){
      if(pending)return pending;
      pending=run();
      pending.finally(()=>{pending=null;}).catch(()=>{});
      return pending;
    },
  };
}

module.exports={normalizeCloseAction,loginItemSettings,closeDisposition,hasUnsavedRendererState,createSerializedSettingsMutator,createCompleteQuitController};
