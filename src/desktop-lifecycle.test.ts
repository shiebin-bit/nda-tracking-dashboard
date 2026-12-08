import {createRequire} from 'node:module';
import {describe,expect,it,vi} from 'vitest';

const require=createRequire(import.meta.url);
const {normalizeCloseAction,loginItemSettings,closeDisposition,hasUnsavedRendererState,createSerializedSettingsMutator,createCompleteQuitController}=require('../desktop/lifecycle.cjs') as {
  normalizeCloseAction:(value:unknown)=>'tray'|'quit';
  loginItemSettings:(execPath:string)=>{path:string;args:string[]};
  closeDisposition:(input:{closeAction:unknown;trayAvailable:boolean;systemShutdown:boolean})=>'allow'|'hide'|'quit';
  hasUnsavedRendererState:(workspaceDirty:boolean,desktopSettingsDirty:boolean)=>boolean;
  createSerializedSettingsMutator:<T extends object>(readCurrent:()=>T,writeCurrent:(next:T)=>void|Promise<void>)=>(((mutator:(current:T)=>T)=>Promise<T>)&{flush:()=>Promise<void>});
  createCompleteQuitController:(input:{
    isOperationRunning:()=>boolean;
    isDirty:()=>boolean|Promise<boolean>;
    confirmDirtyQuit:()=>boolean|Promise<boolean>;
    showOperationBlocked:()=>void|Promise<void>;
    stopBackend:()=>void|Promise<void>;
    setQuitting:(value:boolean)=>void;
    finishExit:()=>void;
    showShutdownError:(error:unknown)=>void|Promise<void>;
  })=>{isPending:()=>boolean;request:()=>Promise<boolean>};
};

describe('desktop lifecycle preferences',()=>{
  it('defaults invalid close preferences to the backwards-compatible tray behavior',()=>{
    expect(normalizeCloseAction(undefined)).toBe('tray');
    expect(normalizeCloseAction('unexpected')).toBe('tray');
    expect(normalizeCloseAction('quit')).toBe('quit');
  });

  it('only hides a close when a functional tray is available',()=>{
    expect(closeDisposition({closeAction:'tray',trayAvailable:true,systemShutdown:false})).toBe('hide');
    expect(closeDisposition({closeAction:'tray',trayAvailable:false,systemShutdown:false})).toBe('quit');
    expect(closeDisposition({closeAction:'quit',trayAvailable:true,systemShutdown:false})).toBe('quit');
    expect(closeDisposition({closeAction:'quit',trayAvailable:true,systemShutdown:true})).toBe('allow');
  });

  it('uses the exact Windows startup executable and background argument',()=>{
    expect(loginItemSettings('C:\\Program Files\\NDA Tracker\\NDA Tracker.exe')).toEqual({
      path:'C:\\Program Files\\NDA Tracker\\NDA Tracker.exe',
      args:['--background'],
    });
  });

  it('treats either workspace edits or unsaved desktop settings as dirty',()=>{
    expect(hasUnsavedRendererState(true,false)).toBe(true);
    expect(hasUnsavedRendererState(false,true)).toBe(true);
    expect(hasUnsavedRendererState(false,false)).toBe(false);
  });

  it('serializes settings mutations so a delayed tray write cannot erase credentials',async()=>{
    let current={encryptedApiKey:'protected-key',senderEmail:'sender@example.com'};
    let release:()=>void=()=>{};
    const gate=new Promise<void>(resolve=>{release=resolve;});
    let writes=0;
    const mutate=createSerializedSettingsMutator(()=>current,async next=>{writes++;if(writes===1)await gate;current=next;});

    const explanation=mutate(value=>({...value,explainedBackground:true}));
    const closeAction=mutate(value=>({...value,closeAction:'quit'}));
    release();
    await Promise.all([explanation,closeAction,mutate.flush()]);

    expect(current).toEqual({encryptedApiKey:'protected-key',senderEmail:'sender@example.com',explainedBackground:true,closeAction:'quit'});
  });
});

describe('complete quit coordination',()=>{
  function controller(overrides:Partial<Parameters<typeof createCompleteQuitController>[0]>={}){
    const calls:string[]=[];
    const dependencies={
      isOperationRunning:()=>false,
      isDirty:async()=>false,
      confirmDirtyQuit:async()=>{calls.push('confirm');return true;},
      showOperationBlocked:async()=>{calls.push('blocked');},
      stopBackend:async()=>{calls.push('stop');},
      setQuitting:(value:boolean)=>{calls.push(`quitting:${value}`);},
      finishExit:()=>{calls.push('exit');},
      showShutdownError:async()=>{calls.push('error');},
      ...overrides,
    };
    return {calls,quit:createCompleteQuitController(dependencies)};
  }

  it('cancels a dirty quit without stopping the backend or exiting',async()=>{
    const confirmDirtyQuit=vi.fn(async()=>false);
    const stopBackend=vi.fn();
    const finishExit=vi.fn();
    const {quit}=controller({isDirty:async()=>true,confirmDirtyQuit,stopBackend,finishExit});

    await expect(quit.request()).resolves.toBe(false);
    expect(confirmDirtyQuit).toHaveBeenCalledOnce();
    expect(stopBackend).not.toHaveBeenCalled();
    expect(finishExit).not.toHaveBeenCalled();
  });

  it('stops the backend before triggering the actual exit',async()=>{
    const {calls,quit}=controller({isDirty:async()=>true});

    await expect(quit.request()).resolves.toBe(true);
    expect(calls).toEqual(['confirm','quitting:true','stop','exit']);
  });

  it('blocks complete quit while an exclusive desktop operation is running',async()=>{
    const isDirty=vi.fn(async()=>false);
    const stopBackend=vi.fn();
    const {calls,quit}=controller({isOperationRunning:()=>true,isDirty,stopBackend});

    await expect(quit.request()).resolves.toBe(false);
    expect(calls).toEqual(['blocked']);
    expect(isDirty).not.toHaveBeenCalled();
    expect(stopBackend).not.toHaveBeenCalled();
  });

  it('rechecks operation state after the dirty confirmation',async()=>{
    let busy=false;
    const stopBackend=vi.fn();
    const {calls,quit}=controller({isOperationRunning:()=>busy,isDirty:async()=>true,confirmDirtyQuit:async()=>{calls.push('confirm');busy=true;return true;},stopBackend});

    await expect(quit.request()).resolves.toBe(false);
    expect(calls).toEqual(['confirm','blocked']);
    expect(stopBackend).not.toHaveBeenCalled();
  });

  it('deduplicates simultaneous quit requests and reports shutdown failure without exiting',async()=>{
    let release:()=>void=()=>{};
    const gate=new Promise<void>(resolve=>{release=resolve;});
    const stopBackend=vi.fn(async()=>{await gate;throw new Error('still running');});
    const finishExit=vi.fn();
    const {calls,quit}=controller({stopBackend,finishExit});

    const first=quit.request();
    const second=quit.request();
    expect(quit.isPending()).toBe(true);
    release();
    await expect(Promise.all([first,second])).resolves.toEqual([false,false]);
    expect(stopBackend).toHaveBeenCalledOnce();
    expect(finishExit).not.toHaveBeenCalled();
    expect(calls).toEqual(['quitting:true','quitting:false','error']);
  });
});
