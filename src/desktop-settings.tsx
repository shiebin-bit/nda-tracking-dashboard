import {useEffect,useState} from 'react';
import {Monitor,FolderOpen,Download,Upload,KeyRound,RefreshCw} from 'lucide-react';
import {Badge} from './components';
import {desktop,type DesktopStatus,type DesktopCloseAction,type DesktopUpdateState,type DesktopUpdateStatus} from './desktop';

const updateLabels:Record<DesktopUpdateStatus,string>={disabled:'Updates unavailable in this development copy',idle:'Ready to check',checking:'Checking for updates…',current:'You’re up to date',available:'Update available',downloading:'Downloading update…',downloaded:'Ready to install',installing:'Preparing to restart…',error:'Update needs attention'};

export function DesktopSettings({section,onDirty,blockRestore}:{section:string;onDirty:(dirty:boolean)=>void;blockRestore:boolean}){
  const [status,setStatus]=useState<DesktopStatus|null>(null);const [key,setKey]=useState('');const [sender,setSender]=useState('');const [clear,setClear]=useState(false);const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');const [error,setError]=useState('');
  const [alertTime,setAlertTime]=useState('');
  const [update,setUpdate]=useState<DesktopUpdateState|null>(null);
  useEffect(()=>{if(!desktop)return;let active=true;const unsubscribe=desktop.onUpdateState(s=>{if(active)setUpdate(s);});void desktop.status().then(s=>{if(active){setStatus(s);setSender(s.senderEmail);setUpdate(s.update);}}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;unsubscribe();};},[]);
  const connectionDirty=!!status&&(!!key||clear||sender!==status.senderEmail);
  useEffect(()=>{document.documentElement.dataset.ndaDesktopDirty=String(connectionDirty);return()=>{delete document.documentElement.dataset.ndaDesktopDirty;};},[connectionDirty]);
  useEffect(()=>onDirty(connectionDirty),[connectionDirty,onDirty]);
  useEffect(()=>{setMessage('');setError('');},[section]);
  const bridge=desktop;if(!bridge)return null;
  const run=async(action:()=>Promise<void>)=>{if(busy)return;setBusy(true);setError('');setMessage('');try{await action();}catch(e){setError(e instanceof Error?e.message:'The operation could not be completed.');}finally{setBusy(false);}};
  const application=section==='application',email=section==='email',backups=section==='backups';
  return <section hidden={!application&&!email&&!backups} id="desktop-workspace"  className="panel settings-panel"><div className="panel-heading"><div><h2>{application?'Application':email?'Brevo credentials':'Complete workspace backup'}</h2></div><Monitor size={21}/></div><div className="settings-body">
    {error&&<p role="alert" className="error-text">{error}</p>}{message&&<p role="status">{message}</p>}
    {!status?<p>Loading desktop preferences…</p>:<>
      {application&&<><div className="email-connection-status"><Badge tone={status.backgroundRunning?'teal':'amber'}>{status.backgroundRunning?'Background service running':'Background service stopped'}</Badge><small>Version {status.version}</small></div>
      <section className="desktop-updates" aria-labelledby="desktop-updates-title">
        <h3 id="desktop-updates-title">Application updates</h3>
        <div role="status" aria-live="polite" aria-atomic="true"><strong>{update?updateLabels[update.status]:'Loading update status…'}</strong>{update?.version&&<p>Version {update.version}</p>}{update?.message&&<p>{update.message}</p>}</div>
        {update?.status==='downloading'&&<div className="desktop-download-progress"><progress aria-label="Update download progress" max={100} value={Math.max(0,Math.min(100,update.percent??0))}/><span>{Math.round(update.percent??0)}%</span></div>}
        {update?.notes&&<details className="desktop-release-notes"><summary>What’s new</summary><pre>{update.notes}</pre></details>}
        <p className="caption">Last checked: {update?.checkedAt?new Date(update.checkedAt).toLocaleString('en-MY',{timeZone:'Asia/Kuala_Lumpur'}):'Not checked in this session'}</p>
        <div className="backup-actions"><button type="button" className="button secondary" disabled={busy||!update||['disabled','checking','downloading','downloaded','installing'].includes(update.status)} onClick={()=>void run(async()=>{setUpdate(await bridge.checkForUpdates());})}><RefreshCw size={16}/>Check for updates</button>
          {update?.status==='available'&&<button type="button" className="button primary" disabled={busy} onClick={()=>void run(async()=>{setUpdate(await bridge.downloadUpdate());})}><Download size={16}/>Download update</button>}
          {update?.status==='downloaded'&&<button type="button" className="button primary" disabled={busy} onClick={()=>void run(async()=>{setUpdate(await bridge.installUpdate());})}><RefreshCw size={16}/>Install and restart</button>}
        </div>
        <p className="caption">Checks run when the app starts. Download and installation start only when you choose. Save your work first; installation creates a complete safety backup and restarts the app. Your saved workspace, email connection and reminder preferences stay on this computer.</p>
        <p className="caption">{status.version.includes('-')?'This preview receives beta and stable releases':'This installation receives stable releases'} from the project’s public GitHub repository.</p>
      </section>
      <div className="task-alert-settings">
        <h3>Windows notifications</h3>
        <p className="caption">One daily summary of Action Center tasks, including overdue agreements and signature follow-ups. Only counts are shown. Click the notification to review tasks.</p>
        <label className="field">Daily check time · Malaysia
          <input type="time" disabled={busy||!status.alerts.supported} value={alertTime||status.alerts.time}
            onChange={e=>setAlertTime(e.target.value)}/>
        </label>
        {alertTime&&alertTime!==status.alerts.time&&<button type="button" className="button secondary" disabled={busy} onClick={()=>void run(async()=>{
          setStatus(await bridge.setTaskAlerts({enabled:status.alerts.enabled,time:alertTime}));setAlertTime('');setMessage('Notification time saved.');
        })}>Save check time</button>}
        <label className="automatic-reminders-toggle"><input type="checkbox" disabled={busy||!status.alerts.supported} checked={status.alerts.enabled}
          onChange={e=>{const enabled=e.target.checked;void run(async()=>{setStatus(await bridge.setTaskAlerts({enabled,time:alertTime||status.alerts.time}));setAlertTime('');setMessage(enabled?'Windows notifications enabled.':'Windows notifications paused.');});}}/>
          <span><strong>Daily Windows notification</strong><small>Requires NDA Tracker to be open or in the tray. No email is sent. Windows notification settings and Do not disturb may affect display.</small></span>
        </label>
        {status.alerts.supported?<button className="button secondary" disabled={busy} onClick={()=>void run(async()=>{await bridge.testAlert();setMessage('Test requested. Check Windows Notification Center.');})}>Test notification</button>:<p>Notifications are unavailable on this computer.</p>}
      </div>
      <h3>Startup &amp; system tray</h3>
      <label className="automatic-reminders-toggle"><input type="checkbox" disabled={busy} checked={status.openAtLogin} onChange={e=>{const enabled=e.target.checked;void run(async()=>{setStatus(await bridge.setOpenAtLogin(enabled));setMessage(enabled?'NDA Tracker will start in the tray when you sign in to Windows.':'Windows startup is disabled. Open NDA Tracker to run reminders.');});}}/><span><strong>Start with Windows</strong><small>Start quietly in the system tray after you sign in to Windows.</small></span></label>
      <label className="field">When I close the window<select disabled={busy} value={status.closeAction??'tray'} onChange={e=>{const action=e.target.value as DesktopCloseAction;void run(async()=>{setStatus(await bridge.setCloseAction(action));setMessage(action==='tray'?'Closing the window will hide NDA Tracker in the tray.':'Closing the window will quit NDA Tracker and stop reminders.');});}}><option value="tray">Hide to system tray</option><option value="quit">Quit completely</option></select></label>
      <p className="caption">These preferences save immediately. Double-click the tray icon to reopen the window, or right-click it for Open and Quit. Quit NDA Tracker always stops the application. Unsaved changes require confirmation before quitting.</p>
      <p className="caption">Reminder checks continue while hidden. This computer must be awake; sending email also requires an internet connection.</p>
      <p className="caption">PDF conversion: {status.converterAvailable?'Included and available':'Converter missing — reinstall the complete package'}.</p>
      </>}
      {email&&<><h3><KeyRound size={16}/> Verified sender</h3><p className="caption">{status.mailConfigured?'A protected API key is saved. Leave the key blank to keep it.':'Add your own Brevo API key and a verified sender. Saving this connection pauses automatic reminders. Review reminder preferences and enable them again when ready.'} The key is protected by your Windows account and is excluded from database backups.</p>
      <form onSubmit={e=>{e.preventDefault();void run(async()=>{await bridge.saveMail({apiKey:key,senderEmail:sender,clearKey:clear});setKey('');setClear(false);});}}>
        <div className="field-grid"><label className="field">Brevo API key<input type="password" autoComplete="new-password" value={key} disabled={busy||clear} onChange={e=>setKey(e.target.value)} placeholder={status.mailConfigured?'Leave blank to keep the saved key':'Paste your API key'}/></label><label className="field">Default verified sender email<input type="email" autoComplete="email" value={sender} disabled={busy} onChange={e=>setSender(e.target.value)} placeholder="sender@company.com"/></label></div>
        {status.mailConfigured&&<label className="automatic-reminders-toggle"><input type="checkbox" checked={clear} disabled={busy} onChange={e=>setClear(e.target.checked)}/><span>Remove the saved API key</span></label>}
        <p className="caption">Save any unsaved form changes first. Saving this connection restarts the local workspace and pauses automatic reminders. The sender in Reminder preferences takes priority over this default.</p><button className="button secondary" disabled={busy} type="submit">{busy?'Working…':'Save email connection'}</button>
      </form>
      </>}
      {backups&&<><p className="caption">Includes suppliers, templates, agreements, contracts, signed files, History and email records. Restoring pauses automatic reminders. Your Windows-protected email key stays on this computer.</p>
      <div className="backup-actions"><button className="button secondary" disabled={busy} onClick={()=>void run(async()=>{const result=await bridge.backup();if(!result.canceled)setMessage(`Complete backup saved: ${result.fileName}`);})}><Download size={16}/>Save complete backup</button><button className="button secondary" disabled={busy||blockRestore} onClick={()=>void run(async()=>{await bridge.restore();})}><Upload size={16}/>Restore complete backup</button><button className="button secondary" disabled={busy} onClick={()=>void run(async()=>{await bridge.openDataFolder();})}><FolderOpen size={16}/>Open data folder</button></div>
      <p className="caption desktop-data-path">{status.dataDirectory}</p><p className="caption">Application updates keep this folder. Keep a backup on another drive for protection against computer failure.</p>
      </>}
    </>}
  </div></section>;
}
