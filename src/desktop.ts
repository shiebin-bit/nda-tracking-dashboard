export type DesktopCloseAction='tray'|'quit';
export type DesktopUpdateStatus='disabled'|'idle'|'checking'|'current'|'available'|'downloading'|'downloaded'|'installing'|'error';
export interface DesktopUpdateState{status:DesktopUpdateStatus;version?:string;notes?:string;checkedAt?:string;percent?:number;message?:string}
export interface DesktopStatus{version:string;dataDirectory:string;mailConfigured:boolean;senderEmail:string;openAtLogin:boolean;closeAction:DesktopCloseAction;converterAvailable:boolean;backgroundRunning:boolean;update:DesktopUpdateState}
export interface DesktopBridge{
  reportPdf():Promise<Uint8Array>;
  status():Promise<DesktopStatus>;
  saveMail(input:{apiKey:string;senderEmail:string;clearKey:boolean}):Promise<DesktopStatus>;
  setOpenAtLogin(enabled:boolean):Promise<DesktopStatus>;
  setCloseAction(action:DesktopCloseAction):Promise<DesktopStatus>;
  backup():Promise<{canceled:boolean;fileName?:string}>;
  restore():Promise<{canceled:boolean;restored?:boolean}>;
  openDataFolder():Promise<unknown>;
  checkForUpdates():Promise<DesktopUpdateState>;
  downloadUpdate():Promise<DesktopUpdateState>;
  installUpdate():Promise<DesktopUpdateState>;
  onUpdateState(listener:(state:DesktopUpdateState)=>void):()=>void;
}
declare global{interface Window{ndaDesktop?:DesktopBridge}}
export const desktop=typeof window!=='undefined'?window.ndaDesktop:undefined;
