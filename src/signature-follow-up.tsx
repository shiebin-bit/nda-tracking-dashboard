import {useRef,useState} from 'react';
import {CalendarClock} from 'lucide-react';
import {dateLabel,todayMY} from './core';
import {Modal} from './components';
import type {ContractDetails,Dispatch} from './contract-types';
import {contractRequest} from './contracts-api';
import {daysBetween,plusWeek} from './management';

export function DispatchLabel({item,today=todayMY()}:{item?:Dispatch;today?:string}){
  if(!item)return null;
  const days=daysBetween(item.sentOn,today);
  return <small className="dispatch-line">Sent v{item.ordinal} · waiting {days} {days===1?'day':'days'}
    {item.dueOn&&<span className={item.dueOn<=today?'due':''}>
      {item.dueOn===today?'Follow up today':(item.dueOn<today?'Overdue since ':'Follow up ')+dateLabel(item.dueOn)}
    </span>}
  </small>;
}

export function SignatureFollowUp({doc,disabled,onSaved,today,onEditing}:{
  doc:ContractDetails;disabled:boolean;onSaved:()=>Promise<void>;today:string;onEditing:(open:boolean)=>void;
}){
  const [show,setShow]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const command=useRef({id:'',body:''});
  const history=doc.activity.filter(a=>a.type==='signature-follow-up');
  const previous=history[0]?.details as unknown as Dispatch|undefined;
  const versions=doc.versions.filter(v=>v.complete);
  const active=doc.status==='draft'&&!doc.currentSignedFileId&&versions.length>0;
  if(!active&&!previous)return null;
  function toggle(value:boolean){setShow(value);onEditing(value);setError('');}
  return <section className="signature-bar">
    <CalendarClock size={19}/>
    <div><strong>{active?'Signature follow-up':'Signature follow-up closed'}</strong>
      {active&&previous?<DispatchLabel item={previous} today={today}/>:active?<small>Record when a generated file leaves your desk.</small>:null}
      {history.length>0&&<details><summary>Follow-up history ({history.length})</summary>
        {history.map(h=>{
          const entry=h.details as unknown as Dispatch;
          return <div className="signature-note" key={h.id}>
            <b>{dateLabel(todayMY(new Date(h.createdAt)))}</b> · Version {entry.ordinal} sent {dateLabel(entry.sentOn)} · {entry.dueOn?'Follow up '+dateLabel(entry.dueOn):'No reminder'}
            {entry.note&&<p>{entry.note}</p>}
          </div>;
        })}
      </details>}
    </div>
    {active&&<button className="button secondary" disabled={disabled} onClick={()=>toggle(true)}>{previous?'Update follow-up':'Mark as sent'}</button>}
    {show&&<Modal title={previous?'Update follow-up':'Mark as sent'} onClose={()=>{if(!busy)toggle(false);}}>
      <form onSubmit={async event=>{
        event.preventDefault();if(busy)return;
        const form=new FormData(event.currentTarget);
        const payload={expectedVersion:doc.version,versionId:form.get('versionId'),sentOn:form.get('sentOn'),dueOn:form.get('dueOn')||null,note:form.get('note')};
        const body=JSON.stringify(payload);
        if(command.current.body!==body)command.current={id:crypto.randomUUID(),body};
        setBusy(true);setError('');
        try{
          await contractRequest('/contracts/'+encodeURIComponent(doc.id)+'/signature-follow-ups',{...payload,requestId:command.current.id});
          await onSaved();toggle(false);
        }catch(e){setError(e instanceof Error?e.message:'Could not record follow-up.');}
        finally{setBusy(false);}
      }}>
        <div className="dialog-body">
          <p>{doc.reference} · {doc.values.recipient.name}</p>
          <p>This records an external handoff. No email is sent. The due date appears in Action Center until you receive a signed PDF.</p>
          <fieldset className="signature-form" disabled={busy}>
            <label className="field">Version sent<select name="versionId" defaultValue={previous?.versionId??versions[0]?.id}>{versions.map(v=><option key={v.id} value={v.id}>Version {v.ordinal} · {dateLabel(todayMY(new Date(v.createdAt)))}</option>)}</select></label>
            <label className="field">Sent date<input name="sentOn" type="date" required onChange={e=>{
              const due=e.currentTarget.form?.elements.namedItem('dueOn') as HTMLInputElement|null;
              if(!previous&&due&&!due.dataset.edited&&e.currentTarget.value&&e.currentTarget.validity.valid)due.value=plusWeek(e.currentTarget.value);
            }} max={today} defaultValue={previous?.sentOn??today}/></label>
            <label className="field">Next follow-up (optional)<input name="dueOn" type="date" onChange={e=>{e.currentTarget.dataset.edited='yes';}} defaultValue={previous?previous.dueOn??'':plusWeek(today)}/></label>
            <label className="field">New note<textarea name="note" maxLength={2000} rows={3} placeholder="Who received it? What was agreed?"/></label>
          </fieldset>
          {error&&<p className="notice error" role="alert">{error}</p>}
          <div className="contract-actions"><button className="button secondary" type="button" disabled={busy} onClick={()=>toggle(false)}>Cancel</button><button className="button primary" disabled={busy}>{busy?'Saving…':'Save follow-up'}</button></div>
        </div>
      </form>
    </Modal>}
  </section>;
}
