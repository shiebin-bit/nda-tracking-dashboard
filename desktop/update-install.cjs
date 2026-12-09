const path=require('node:path');
const {createHash,timingSafeEqual}=require('node:crypto');
const {createReadStream}=require('node:fs');
const fs=require('node:fs/promises');

async function prepareUpdateInstallLifecycle(options){
  const unsafe=await options.inspectRenderer();
  if(unsafe)return {ready:false,handled:true,message:unsafe};
  if(!await options.confirmInstall())return {ready:false,handled:true,message:'Update installation was cancelled.'};
  const rechecked=await options.inspectRenderer();
  if(rechecked)return {ready:false,handled:true,message:rechecked};

  options.beginTransition();
  options.setWindowEnabled(false);
  try{
    await options.flushSettings();
    const stopped=await options.stopBackend();
    if(!isGracefulBackendStop(stopped))throw new Error('The background service did not confirm a graceful shutdown.');
    const backupPath=await options.createFinalBackup();
    return {ready:true,handled:false,backupPath};
  }catch(error){
    const recovered=await options.recover(error);
    return {
      ready:false,
      handled:true,
      recovered:recovered!==false,
      message:recovered===false
        ? 'The update was stopped and the local workspace could not be restarted. Use the recovery details shown by NDA Tracker.'
        : 'The update was stopped safely. NDA Tracker restarted the local workspace; you can try again.',
    };
  }
}

async function recoverUpdateRuntime(options){
  try{
    if(options.shutdownUncertain&&!await options.cleanupBackend())throw new Error('The previous background service did not confirm that it exited.');
    if(!options.backendPresent())await options.startBackend();
    else if(!options.backendConnected())throw new Error('The background service state could not be confirmed.');
    await options.reloadWindow();
    return {recovered:true,safeToExit:false};
  }catch(error){
    let safeToExit=false,cleanupError;
    try{safeToExit=await options.cleanupBackend();}
    catch(failure){cleanupError=failure;}
    return {recovered:false,safeToExit,error,cleanupError};
  }
}

function stopBackendForUpdate(child,options={}){
  if(!child)return Promise.reject(updateStopError('The background service is unavailable and could not be stopped for the update.',{missing:true}));
  if(!child.connected)return Promise.reject(updateStopError('The background service cannot receive a graceful shutdown request.',{uncertain:true}));
  const timeoutMs=options.timeoutMs??35_000;
  const forcedExitTimeoutMs=options.forcedExitTimeoutMs??10_000;
  const schedule=options.setTimeout||setTimeout;
  const cancel=options.clearTimeout||clearTimeout;
  return new Promise((resolve,reject)=>{
    let settled=false,forced=false,shutdownTimer,forcedExitTimer;
    const cleanup=()=>{cancel(shutdownTimer);cancel(forcedExitTimer);child.removeListener('exit',onExit);child.removeListener('error',onError);};
    const fail=error=>{if(settled)return;settled=true;cleanup();reject(error);};
    const onError=error=>fail(updateStopError(`The background service shutdown failed: ${error.message}`,{cause:error,uncertain:true}));
    const onExit=(code,signal)=>{
      if(settled)return;
      if(forced)return fail(updateStopError('The background service had to be force-stopped; the update was cancelled.',{forced:true,exited:true}));
      if(code===0&&signal==null){settled=true;cleanup();resolve({code,signal,forced:false});return;}
      fail(updateStopError(`The background service exited without confirming a graceful stop (code ${String(code)}, signal ${String(signal)}).`,{exited:true}));
    };
    child.once('exit',onExit);child.once('error',onError);
    shutdownTimer=schedule(()=>{
      if(settled)return;
      forced=true;
      let requested=false;
      try{requested=child.kill();}catch(error){fail(updateStopError(`The background service could not be force-stopped: ${error.message}`,{cause:error,forced:true,uncertain:true}));return;}
      if(!requested){fail(updateStopError('The background service did not stop and its state is uncertain.',{forced:true,uncertain:true}));return;}
      if(!settled)forcedExitTimer=schedule(()=>fail(updateStopError('The background service did not exit after it was force-stopped.',{forced:true,uncertain:true})),forcedExitTimeoutMs);
    },timeoutMs);
    try{child.send({type:'shutdown'},error=>{if(error)onError(error);});}
    catch(error){onError(error);}
  });
}

function isGracefulBackendStop(result){
  return result?.code===0&&result.signal==null&&result.forced===false;
}

function freezeDownloadedInstaller(downloadedPaths,updateInfo){
  const executables=Array.isArray(downloadedPaths)?downloadedPaths.filter(value=>typeof value==='string'&&path.extname(value).toLowerCase()==='.exe'):[];
  if(executables.length!==1||!path.isAbsolute(executables[0]))throw new Error('The downloaded update did not contain exactly one Windows installer.');
  const installerPath=path.resolve(executables[0]);
  const installerName=path.basename(installerPath).toLowerCase();
  const matches=(Array.isArray(updateInfo?.files)?updateInfo.files:[]).filter(file=>{
    if(!file||typeof file.url!=='string'||path.extname(urlBasename(file.url)).toLowerCase()!=='.exe')return false;
    return urlBasename(file.url).toLowerCase()===installerName;
  });
  if(matches.length!==1)throw new Error('The downloaded installer could not be matched uniquely to release update metadata.');
  const metadata=matches[0];
  const expectedHash=decodeSha512(metadata.sha512);
  const size=metadata.size;
  if(size!==undefined&&(!Number.isSafeInteger(size)||size<=0))throw new Error('The update metadata contains an invalid installer size.');
  if(typeof updateInfo.version!=='string'||!updateInfo.version.trim())throw new Error('The update metadata does not contain a valid version.');
  return Object.freeze({version:updateInfo.version.trim(),path:installerPath,sha512:expectedHash.toString('base64'),...(size===undefined?{}:{size})});
}

async function verifyDownloadedInstaller(artifact,dependencies={}){
  const lstat=dependencies.lstat||fs.lstat;
  const openStream=dependencies.createReadStream||createReadStream;
  const before=await lstat(artifact.path);
  if(!before.isFile()||before.isSymbolicLink())throw new Error('The cached update installer is not a regular file.');
  if(artifact.size!==undefined&&before.size!==artifact.size)throw new Error('The cached update installer size no longer matches the release metadata.');
  const actualHash=await hashStream(openStream(artifact.path));
  const expectedHash=decodeSha512(artifact.sha512);
  if(actualHash.length!==expectedHash.length||!timingSafeEqual(actualHash,expectedHash))throw new Error('The cached update installer checksum no longer matches the release metadata.');
  const after=await lstat(artifact.path);
  if(!after.isFile()||after.isSymbolicLink()||after.size!==before.size||after.mtimeMs!==before.mtimeMs)throw new Error('The cached update installer changed while it was being verified.');
  return true;
}

async function launchVerifiedInstaller(artifact,options={}){
  try{await verifyDownloadedInstaller(artifact,options);}
  catch(cause){const error=new Error(`The cached update installer failed verification: ${cause.message}`,{cause});error.code='ERR_UPDATE_ARTIFACT_INVALID';throw error;}
  const installDirectory=path.resolve(options.installDirectory||path.dirname(process.execPath));
  const args=['--updated','/S','--force-run',`/D=${installDirectory}`];
  const spawn=options.spawn||require('node:child_process').spawn;
  const child=spawn(artifact.path,args,{detached:true,stdio:'ignore',windowsHide:true});
  await new Promise((resolve,reject)=>{
    child.once('error',reject);
    child.once('spawn',resolve);
  });
  child.unref();
  return {path:artifact.path,args};
}

function urlBasename(value){
  try{return path.posix.basename(decodeURIComponent(new URL(value,'https://updates.invalid/').pathname));}
  catch{return '';}
}

function decodeSha512(value){
  if(typeof value!=='string'||!value.trim())throw new Error('The update metadata does not contain a SHA-512 checksum.');
  const decoded=Buffer.from(value,'base64');
  if(decoded.length!==64||decoded.toString('base64')!==value.trim())throw new Error('The update metadata contains an invalid SHA-512 checksum.');
  return decoded;
}

function hashStream(stream){
  return new Promise((resolve,reject)=>{
    const hash=createHash('sha512');
    stream.on('error',reject);
    stream.on('data',chunk=>hash.update(chunk));
    stream.on('end',()=>resolve(hash.digest()));
  });
}

function updateStopError(message,properties={}){const error=new Error(message,properties.cause?{cause:properties.cause}:undefined);error.forced=properties.forced===true;error.backendExited=properties.exited===true;error.backendMissing=properties.missing===true;error.updateShutdownUncertain=properties.uncertain===true;return error;}

module.exports={freezeDownloadedInstaller,isGracefulBackendStop,launchVerifiedInstaller,prepareUpdateInstallLifecycle,recoverUpdateRuntime,stopBackendForUpdate,verifyDownloadedInstaller};
