import {createHash} from 'node:crypto';
import {EventEmitter} from 'node:events';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {afterEach,describe,expect,it,vi} from 'vitest';

const require=createRequire(import.meta.url);
const {freezeDownloadedInstaller,isGracefulBackendStop,launchVerifiedInstaller,prepareUpdateInstallLifecycle,recoverUpdateRuntime,stopBackendForUpdate,verifyDownloadedInstaller}=require('../desktop/update-install.cjs') as {
  freezeDownloadedInstaller:(paths:string[],info:unknown)=>{version:string;path:string;sha512:string;size?:number};
  isGracefulBackendStop:(result:unknown)=>boolean;
  launchVerifiedInstaller:(artifact:unknown,options:Record<string,unknown>)=>Promise<{args:string[]}>;
  prepareUpdateInstallLifecycle:(options:Record<string,unknown>)=>Promise<{ready:boolean;message?:string;backupPath?:string}>;
  stopBackendForUpdate:(child:unknown,options?:Record<string,unknown>)=>Promise<{code:number;signal:null;forced:false}>;
  verifyDownloadedInstaller:(artifact:unknown)=>Promise<boolean>;
  recoverUpdateRuntime:(options:Record<string,unknown>)=>Promise<{recovered:boolean;safeToExit:boolean}>;
};

const temporary:string[]=[];
afterEach(async()=>{await Promise.all(temporary.splice(0).map(directory=>rm(directory,{recursive:true,force:true})));});
async function installer(){
  const directory=await mkdtemp(path.join(tmpdir(),'nda-updater-'));temporary.push(directory);
  const file=path.join(directory,'NDA-Tracker-Setup.exe');const contents=Buffer.from('verified installer bytes');await writeFile(file,contents);
  return {file,contents,artifact:{version:'0.2.0-beta.6',path:file,sha512:createHash('sha512').update(contents).digest('base64'),size:contents.length}};
}

describe('downloaded installer validation and launch',()=>{
  it('fails closed unless one downloaded executable uniquely matches release metadata',()=>{
    const file=path.resolve('NDA-Tracker-Setup.exe');const hash=Buffer.alloc(64).toString('base64');
    expect(freezeDownloadedInstaller([file],{version:'0.2.0-beta.6',files:[{url:'NDA-Tracker-Setup.exe',sha512:hash,size:10}]})).toEqual({version:'0.2.0-beta.6',path:file,sha512:hash,size:10});
    expect(()=>freezeDownloadedInstaller([file],{version:'0.2.0-beta.6',files:[{url:'NDA-Tracker-Setup.exe',sha512:hash},{url:'folder/NDA-Tracker-Setup.exe',sha512:hash}]})).toThrow(/uniquely/);
    expect(()=>freezeDownloadedInstaller([file,path.resolve('other.exe')],{version:'0.2.0-beta.6',files:[]})).toThrow(/exactly one/);
  });

  it('rejects a cached installer whose bytes or size changed',async()=>{
    const {file,artifact}=await installer();
    await expect(verifyDownloadedInstaller(artifact)).resolves.toBe(true);
    await writeFile(file,'tampered');
    await expect(verifyDownloadedInstaller(artifact)).rejects.toThrow(/size|checksum/);
  });

  it('reverifies immediately before a detached same-directory NSIS launch',async()=>{
    const {artifact}=await installer();const child=new EventEmitter() as EventEmitter&{unref:ReturnType<typeof vi.fn>};child.unref=vi.fn();
    const spawn=vi.fn(()=>{queueMicrotask(()=>child.emit('spawn'));return child;});
    const installDirectory=path.resolve(tmpdir(),'Program Files','NDA Tracker');
    const result=await launchVerifiedInstaller(artifact,{spawn,installDirectory});
    expect(spawn).toHaveBeenCalledWith(artifact.path,['--updated','/S','--force-run',`/D=${installDirectory}`],{detached:true,stdio:'ignore',windowsHide:true});
    expect(result.args.at(-1)).toBe(`/D=${installDirectory}`);expect(child.unref).toHaveBeenCalledOnce();
  });

  it('rejects when Windows reports installer process creation failure',async()=>{
    const {artifact}=await installer();const child=new EventEmitter() as EventEmitter&{unref:ReturnType<typeof vi.fn>};child.unref=vi.fn();
    const spawn=vi.fn(()=>{queueMicrotask(()=>child.emit('error',new Error('denied')));return child;});
    await expect(launchVerifiedInstaller(artifact,{spawn,installDirectory:'C:\\NDA Tracker'})).rejects.toThrow('denied');
    expect(child.unref).not.toHaveBeenCalled();
  });
});

describe('strict update backend stop',()=>{
  it('rejects an absent backend before backup or installer handoff',async()=>{
    await expect(stopBackendForUpdate(null)).rejects.toMatchObject({backendMissing:true});
  });
  function child(exit:{code:number|null;signal:string|null}|null,killResult=true){
    const process=new EventEmitter() as EventEmitter&{connected:boolean;send:ReturnType<typeof vi.fn>;kill:ReturnType<typeof vi.fn>};
    process.connected=true;
    process.send=vi.fn(()=>{if(exit)queueMicrotask(()=>process.emit('exit',exit.code,exit.signal));});
    process.kill=vi.fn(()=>{if(killResult)queueMicrotask(()=>process.emit('exit',null,'SIGTERM'));return killResult;});
    return process;
  }

  it('accepts only a confirmed zero-code, unsignalled exit',async()=>{
    const backend=child({code:0,signal:null});
    await expect(stopBackendForUpdate(backend)).resolves.toEqual({code:0,signal:null,forced:false});
    expect(backend.send).toHaveBeenCalledWith({type:'shutdown'},expect.any(Function));
  });

  it('rejects a nonzero graceful-shutdown exit',async()=>{
    await expect(stopBackendForUpdate(child({code:1,signal:null}))).rejects.toThrow(/without confirming/);
  });

  it('force-stops a timed-out backend but always cancels installation',async()=>{
    const backend=child(null);
    await expect(stopBackendForUpdate(backend,{timeoutMs:1,forcedExitTimeoutMs:50})).rejects.toThrow(/force-stopped/);
    expect(backend.kill).toHaveBeenCalledOnce();
  });

  it('marks recovery unsafe if a timed-out backend cannot be stopped',async()=>{
    const backend=child(null,false);
    await expect(stopBackendForUpdate(backend,{timeoutMs:1,forcedExitTimeoutMs:1})).rejects.toMatchObject({updateShutdownUncertain:true});
  });
});

describe('update recovery quarantine',()=>{
  function setup(overrides:Record<string,unknown>={}){
    return {shutdownUncertain:false,backendPresent:()=>false,backendConnected:()=>true,cleanupBackend:vi.fn(async()=>true),startBackend:vi.fn(async()=>{}),reloadWindow:vi.fn(async()=>{}),...overrides};
  }
  it('waits for backend and renderer reload before releasing the workspace',async()=>{
    let release!:()=>void;
    const options=setup({reloadWindow:vi.fn(()=>new Promise<void>(resolve=>{release=resolve;}))});
    let done=false;const task=recoverUpdateRuntime(options).then(result=>{done=true;return result;});
    await vi.waitFor(()=>expect(options.reloadWindow).toHaveBeenCalledOnce());
    expect(done).toBe(false);release();
    await expect(task).resolves.toEqual({recovered:true,safeToExit:false});
  });
  it('never starts another backend when the old child cannot be confirmed stopped',async()=>{
    const options=setup({shutdownUncertain:true,cleanupBackend:vi.fn(async()=>false)});
    await expect(recoverUpdateRuntime(options)).resolves.toMatchObject({recovered:false,safeToExit:false});
    expect(options.startBackend).not.toHaveBeenCalled();expect(options.reloadWindow).not.toHaveBeenCalled();
  });
  it('permits fatal exit only after confirming cleanup after restart failure',async()=>{
    const options=setup({startBackend:vi.fn(async()=>{throw new Error('restart failed');})});
    await expect(recoverUpdateRuntime(options)).resolves.toMatchObject({recovered:false,safeToExit:true});
    expect(options.cleanupBackend).toHaveBeenCalledOnce();expect(options.reloadWindow).not.toHaveBeenCalled();
  });
  it('quarantines a renderer reload failure and an uncertain cleanup',async()=>{
    const options=setup({backendPresent:()=>true,reloadWindow:vi.fn(async()=>{throw new Error('reload failed');}),cleanupBackend:vi.fn(async()=>false)});
    await expect(recoverUpdateRuntime(options)).resolves.toMatchObject({recovered:false,safeToExit:false});
  });
});

describe('update install lifecycle',()=>{
  function setup(overrides:Record<string,unknown>={}){
    const calls:string[]=[];
    const options={
      inspectRenderer:vi.fn(async()=>''),confirmInstall:vi.fn(async()=>true),
      beginTransition:()=>calls.push('begin'),setWindowEnabled:(enabled:boolean)=>calls.push(`enabled:${enabled}`),
      flushSettings:async()=>{calls.push('flush');},stopBackend:async()=>{calls.push('stop');return {code:0,signal:null,forced:false};},
      createFinalBackup:async()=>{calls.push('backup');return 'C:\\backup.sqlite';},recover:async()=>{calls.push('recover');return true;},...overrides,
    };
    return {calls,options};
  }

  it('flushes preferences, confirms a graceful stop, then creates the final backup',async()=>{
    const {calls,options}=setup();
    await expect(prepareUpdateInstallLifecycle(options)).resolves.toEqual({ready:true,handled:false,backupPath:'C:\\backup.sqlite'});
    expect(calls).toEqual(['begin','enabled:false','flush','stop','backup']);
  });

  it('blocks dirty or busy work without confirmation or transition',async()=>{
    const {calls,options}=setup({inspectRenderer:vi.fn(async()=>'Save your work first.')});
    await expect(prepareUpdateInstallLifecycle(options)).resolves.toMatchObject({ready:false,message:'Save your work first.'});
    expect(options.confirmInstall).not.toHaveBeenCalled();expect(calls).toEqual([]);
  });

  it('rechecks renderer safety after confirmation',async()=>{
    const inspectRenderer=vi.fn().mockResolvedValueOnce('').mockResolvedValueOnce('Workspace became busy.');
    const {calls,options}=setup({inspectRenderer});
    await expect(prepareUpdateInstallLifecycle(options)).resolves.toMatchObject({ready:false,message:'Workspace became busy.'});
    expect(calls).toEqual([]);
  });

  it('recovers instead of backing up after a non-graceful backend exit',async()=>{
    const {calls,options}=setup({stopBackend:async()=>{calls.push('stop');return {code:1,signal:null,forced:false};}});
    await expect(prepareUpdateInstallLifecycle(options)).resolves.toMatchObject({ready:false,recovered:true});
    expect(calls).toEqual(['begin','enabled:false','flush','stop','recover']);
    expect(isGracefulBackendStop({code:0,signal:null,forced:false})).toBe(true);
    expect(isGracefulBackendStop({code:0,signal:'SIGTERM',forced:false})).toBe(false);
  });

  it('recovers when the stopped-database backup cannot be completed',async()=>{
    const {calls,options}=setup({createFinalBackup:async()=>{calls.push('backup');throw new Error('disk full');}});
    await expect(prepareUpdateInstallLifecycle(options)).resolves.toMatchObject({ready:false,recovered:true});
    expect(calls).toEqual(['begin','enabled:false','flush','stop','backup','recover']);
  });
});
