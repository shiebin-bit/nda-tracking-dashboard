const {freezeDownloadedInstaller}=require('./update-install.cjs');

const GITHUB_FEED=Object.freeze({provider:'github',owner:'shiebin-bit',repo:'nda-tracking-dashboard'});

function createUpdateController(options){
  const updater=options.updater;
  const enabled=options.enabled===true;
  const now=options.now||(()=>new Date().toISOString());
  let state={status:enabled?'idle':'disabled'};
  let availableResult;
  let downloadedArtifact;
  let checkPromise;
  let downloadPromise;
  let installPromise;

  if(enabled){
    const policy=releaseUpdatePolicy(options.currentVersion);
    updater.autoDownload=false;
    updater.autoInstallOnAppQuit=false;
    updater.disableWebInstaller=true;
    updater.allowPrerelease=policy.allowPrerelease;
    updater.channel=policy.channel;
    updater.allowDowngrade=false;
    updater.setFeedURL(GITHUB_FEED);
    updater.on('error',error=>{void options.logError?.('Application updater error',error);});
    updater.on('download-progress',progress=>{
      const normalized=normalizeProgress(progress);
      options.onProgress?.(normalized);
      if(state.status==='downloading')setState({...state,percent:normalized.percent});
    });
  }

  function getState(){return {...state};}

  function check(){
    if(!enabled)return Promise.resolve(getState());
    if(checkPromise)return checkPromise;
    if(downloadPromise||installPromise||['downloading','downloaded','installing'].includes(state.status))return Promise.resolve(getState());
    checkPromise=checkOnce().finally(()=>{checkPromise=undefined;});
    return checkPromise;
  }

  async function checkOnce(){
    setState({status:'checking',...(state.checkedAt?{checkedAt:state.checkedAt}:{})});
    try{
      const result=await updater.checkForUpdates();
      downloadedArtifact=undefined;
      if(!result?.isUpdateAvailable){availableResult=undefined;return setState({status:'current',checkedAt:now()});}
      availableResult=result;
      return setState({status:'available',version:result.updateInfo.version,notes:formatReleaseNotes(result.updateInfo.releaseNotes),checkedAt:now()});
    }catch(error){
      await options.logError?.('Application update check failed',error);
      return setState({status:'error',checkedAt:now(),message:'Could not reach the public update feed. NDA Tracker can continue to be used offline.'});
    }
  }

  function download(){
    if(!enabled)return Promise.resolve(getState());
    if(downloadPromise)return downloadPromise;
    downloadPromise=downloadOnce().finally(()=>{downloadPromise=undefined;});
    return downloadPromise;
  }

  async function downloadOnce(){
    if(!availableResult||state.status!=='available')return setState({...state,message:'Check for an available update before downloading.'});
    const info=availableResult.updateInfo;
    const base={version:info.version,notes:formatReleaseNotes(info.releaseNotes),checkedAt:state.checkedAt};
    setState({status:'downloading',...base,percent:0});
    try{
      const paths=await updater.downloadUpdate(availableResult.cancellationToken);
      downloadedArtifact=freezeDownloadedInstaller(paths,info);
      options.onProgress?.(null);
      return setState({status:'downloaded',...base,percent:100});
    }catch(error){
      downloadedArtifact=undefined;
      options.onProgress?.(null);
      await options.logError?.('Application update download failed',error);
      return setState({status:'error',...base,message:'The update could not be downloaded or verified. Check for updates and try again.'});
    }
  }

  function install(){
    if(!enabled)return Promise.resolve(getState());
    if(installPromise)return installPromise;
    installPromise=installOnce().finally(()=>{installPromise=undefined;});
    return installPromise;
  }

  async function installOnce(){
    if(state.status!=='downloaded'||!downloadedArtifact)return setState({...state,message:'Download an update before installing it.'});
    const downloadedState=getState();
    setState({...downloadedState,status:'installing',message:undefined});
    let prepared;
    try{
      prepared=await options.prepareInstall(downloadedArtifact.version);
      if(prepared!==true&&prepared?.ready!==true){
        if(prepared?.recovered===false)return setState({status:'error',version:downloadedState.version,notes:downloadedState.notes,checkedAt:downloadedState.checkedAt,message:prepared.message||'The update was stopped and the local workspace needs recovery.'});
        return setState({...downloadedState,message:prepared?.message||'The update was not installed. Save your work and try again.'});
      }
      await options.beforeLaunch?.(downloadedArtifact,prepared);
      await options.launchInstaller(downloadedArtifact);
      await options.onLaunchSuccess?.(downloadedArtifact,prepared);
      return getState();
    }catch(error){
      await options.logError?.('Application update installation failed',error);
      let recovered=true;
      try{recovered=await options.onInstallError?.(error,prepared)!==false;}catch(recoveryError){recovered=false;await options.logError?.('Application update recovery failed',recoveryError);}
      if(error?.code==='ERR_UPDATE_ARTIFACT_INVALID'){
        downloadedArtifact=undefined;
        return setState({status:'error',version:downloadedState.version,notes:downloadedState.notes,checkedAt:downloadedState.checkedAt,message:recovered?'The downloaded installer is missing or no longer matches the release. Check for updates to download it again.':'The downloaded installer is invalid and the local workspace needs recovery. Follow the details shown by NDA Tracker.'});
      }
      return recovered
        ?setState({...downloadedState,message:'The update could not be started. NDA Tracker recovered the workspace; you can try installing again.'})
        :setState({status:'error',version:downloadedState.version,notes:downloadedState.notes,checkedAt:downloadedState.checkedAt,message:'The update could not be started and the local workspace needs recovery. Follow the details shown by NDA Tracker.'});
    }
  }

  function setState(next){
    state=Object.fromEntries(Object.entries(next).filter(([,value])=>value!==undefined));
    const snapshot=getState();
    options.onStateChanged?.(snapshot);
    return snapshot;
  }

  return {check,download,getState,install};
}

function releaseUpdatePolicy(currentVersion){
  const match=String(currentVersion||'').trim().match(/^\d+\.\d+\.\d+-([0-9A-Za-z-]+)(?:[.+]|$)/);
  const beta=match?.[1]?.toLowerCase()==='beta';
  return beta?{allowPrerelease:true,channel:'beta'}:{allowPrerelease:false,channel:'latest'};
}

function normalizeProgress(progress){
  const percent=Number(progress?.percent);
  return {percent:Number.isFinite(percent)?Math.max(0,Math.min(100,percent)):0,bytesPerSecond:Number(progress?.bytesPerSecond)||0,transferred:Number(progress?.transferred)||0,total:Number(progress?.total)||0};
}

function formatReleaseNotes(notes){
  let text;
  if(typeof notes==='string')text=notes;
  else if(Array.isArray(notes))text=notes.map(note=>typeof note==='string'?note:`${note?.version?`${note.version}: `:''}${note?.note||''}`).join('\n\n');
  else text='No release notes were provided.';
  const normalized=String(text).replace(/<[^>]+>/g,' ').replace(/\r/g,'').trim();
  return (normalized||'No release notes were provided.').slice(0,4_000);
}

module.exports={GITHUB_FEED,createUpdateController,formatReleaseNotes,normalizeProgress,releaseUpdatePolicy};
