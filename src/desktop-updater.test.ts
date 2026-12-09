import {EventEmitter} from 'node:events';
import {createRequire} from 'node:module';
import path from 'node:path';
import {describe,expect,it,vi} from 'vitest';

const require=createRequire(import.meta.url);
const {GITHUB_FEED,createUpdateController}=require('../desktop/updater.cjs') as {
  GITHUB_FEED:{provider:string;owner:string;repo:string};
  createUpdateController:(options:Record<string,unknown>)=>{check:()=>Promise<UpdateState>;download:()=>Promise<UpdateState>;install:()=>Promise<UpdateState>;getState:()=>UpdateState};
};
type UpdateState={status:string;version?:string;percent?:number;message?:string};

const sha512=Buffer.alloc(64,7).toString('base64');
const updateInfo={version:'0.2.0-beta.6',releaseNotes:'<b>Safer</b> updates',files:[{url:'NDA-Tracker-Setup-0.2.0-beta.6-x64.exe',sha512,size:123}]};

class FakeUpdater extends EventEmitter{
  autoDownload=true;autoInstallOnAppQuit=true;disableWebInstaller=false;allowPrerelease=false;allowDowngrade=true;channel='latest';feed:unknown;
  checkForUpdates=vi.fn(async()=>({isUpdateAvailable:true,updateInfo,cancellationToken:{}}));
  downloadUpdate=vi.fn(async()=>[path.resolve('NDA-Tracker-Setup-0.2.0-beta.6-x64.exe')]);
  setFeedURL(feed:unknown){this.feed=feed;}
}

function setup(overrides:Record<string,unknown>={}){
  const updater=new FakeUpdater();
  const states:UpdateState[]=[];
  const options={
    updater,enabled:true,currentVersion:'0.2.0-beta.6',now:()=> '2026-12-09T00:00:00.000Z',
    prepareInstall:vi.fn(async()=>({ready:true,backupPath:'C:\\backup.sqlite'})),
    beforeLaunch:vi.fn(),launchInstaller:vi.fn(),onLaunchSuccess:vi.fn(),onInstallError:vi.fn(async()=>true),
    onStateChanged:(state:UpdateState)=>states.push(state),logError:vi.fn(),...overrides,
  };
  return {controller:createUpdateController(options),options,states,updater};
}

describe('desktop updater controller',()=>{
  it('keeps stable installations on the stable channel without downgrades',()=>{
    const {updater}=setup({currentVersion:'1.0.0'});
    expect(updater).toMatchObject({allowPrerelease:false,allowDowngrade:false,channel:'latest'});
  });
  it('pins the public GitHub beta feed and disables implicit download and install',()=>{
    const {controller,updater}=setup();
    expect(controller.getState()).toEqual({status:'idle'});
    expect(updater.feed).toEqual(GITHUB_FEED);
    expect(GITHUB_FEED).toEqual({provider:'github',owner:'shiebin-bit',repo:'nda-tracking-dashboard'});
    expect(updater).toMatchObject({autoDownload:false,autoInstallOnAppQuit:false,disableWebInstaller:true,allowPrerelease:true,allowDowngrade:false,channel:'beta'});
  });

  it('deduplicates checks and reports sanitized public release information',async()=>{
    const {controller,updater}=setup();
    let release:((value:any)=>void)|undefined;
    updater.checkForUpdates=vi.fn(()=>new Promise(resolve=>{release=resolve;}));
    const first=controller.check();const second=controller.check();
    expect(updater.checkForUpdates).toHaveBeenCalledOnce();
    release?.({isUpdateAvailable:true,updateInfo,cancellationToken:{}});
    await expect(Promise.all([first,second])).resolves.toEqual([
      {status:'available',version:'0.2.0-beta.6',notes:'Safer  updates',checkedAt:'2026-12-09T00:00:00.000Z'},
      {status:'available',version:'0.2.0-beta.6',notes:'Safer  updates',checkedAt:'2026-12-09T00:00:00.000Z'},
    ]);
  });

  it('freezes the matched installer metadata and publishes bounded progress',async()=>{
    const launchInstaller=vi.fn();
    const {controller,updater}=setup({launchInstaller});
    await controller.check();
    updater.emit('download-progress',{percent:105,transferred:20,total:20});
    await expect(controller.download()).resolves.toMatchObject({status:'downloaded',version:'0.2.0-beta.6',percent:100});
    await controller.install();
    expect(launchInstaller).toHaveBeenCalledWith(expect.objectContaining({version:'0.2.0-beta.6',path:path.resolve('NDA-Tracker-Setup-0.2.0-beta.6-x64.exe'),sha512,size:123}));
  });

  it('keeps a downloaded update ready when installation is cancelled or blocked',async()=>{
    const {controller,options}=setup({prepareInstall:vi.fn(async()=>({ready:false,handled:true,message:'Save your work first.'}))});
    await controller.check();await controller.download();
    await expect(controller.install()).resolves.toMatchObject({status:'downloaded',message:'Save your work first.'});
    expect(options.launchInstaller).not.toHaveBeenCalled();
  });

  it('does not offer another install when local workspace recovery is unconfirmed',async()=>{
    const {controller}=setup({prepareInstall:vi.fn(async()=>({ready:false,handled:true,recovered:false,message:'Recovery is required.'}))});
    await controller.check();await controller.download();
    await expect(controller.install()).resolves.toEqual(expect.objectContaining({status:'error',message:'Recovery is required.'}));
  });

  it('deduplicates install requests and recovers to a retryable downloaded state after launch failure',async()=>{
    let release:()=>void=()=>{};const gate=new Promise<void>(resolve=>{release=resolve;});
    const launchInstaller=vi.fn(async()=>{await gate;throw new Error('spawn denied');});
    const onInstallError=vi.fn(async()=>true);
    const {controller}=setup({launchInstaller,onInstallError});
    await controller.check();await controller.download();
    const first=controller.install();const second=controller.install();release();
    const results=await Promise.all([first,second]);
    expect(launchInstaller).toHaveBeenCalledOnce();expect(onInstallError).toHaveBeenCalledOnce();
    expect(results[0]).toMatchObject({status:'downloaded'});expect(results[1]).toEqual(results[0]);
  });

  it('invalidates a missing or corrupted installer so the UI can check and redownload',async()=>{
    const invalid=Object.assign(new Error('checksum mismatch'),{code:'ERR_UPDATE_ARTIFACT_INVALID'});
    const {controller}=setup({launchInstaller:vi.fn(async()=>{throw invalid;})});
    await controller.check();await controller.download();
    await expect(controller.install()).resolves.toMatchObject({status:'error',message:expect.stringMatching(/download it again/)});
    await expect(controller.check()).resolves.toMatchObject({status:'available'});
  });

  it('reports download verification failure and permits a new check before retry',async()=>{
    const {controller,updater}=setup();
    await controller.check();updater.downloadUpdate.mockResolvedValueOnce([]);
    await expect(controller.download()).resolves.toMatchObject({status:'error'});
    await expect(controller.check()).resolves.toMatchObject({status:'available'});
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(2);
  });

  it('stays disabled outside packaged Windows builds without contacting the feed',async()=>{
    const updater=new FakeUpdater();const controller=createUpdateController({updater,enabled:false});
    await expect(controller.check()).resolves.toEqual({status:'disabled'});
    expect(updater.checkForUpdates).not.toHaveBeenCalled();
    expect(updater.feed).toBeUndefined();
  });
});
