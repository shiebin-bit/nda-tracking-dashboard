import {useState} from 'react';
import {FilePlus2} from 'lucide-react';
import type {NdaRecord} from './core';
import type {Target} from './workspace-index';
import {contractRequest} from './contracts-api';

export function RenewalPanel({record,records,open,disabled}:{
  record:NdaRecord;records:NdaRecord[];open:(target:Target)=>void;disabled:boolean;
}){
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const previous=records.find(r=>r.id===record.renewedFromId);
  const next=records.find(r=>r.renewedFromId===record.id);
  const canStart=!next&&record.fields.Status==='Pending';
  if(!canStart&&!record.renewedFromId&&!next)return null;
  const start=async()=>{
    if(disabled||busy)return;
    setBusy(true);setError('');
    try{
      const {contract}=await contractRequest<{contract:{id:string}}>('/records/'+encodeURIComponent(record.id)+'/renewal-draft',
        {requestId:crypto.randomUUID(),expectedVersion:record.version});
      open({kind:'document',id:contract.id});
    }catch(e){setError(e instanceof Error?e.message:'The renewal could not be opened.');}
    finally{setBusy(false);}
  };
  return <section className="renewal-panel">
    <h3>Agreement renewal</h3>
    {previous?<button className="text-button" disabled={disabled} onClick={()=>open({kind:'agreement',id:previous.id})}>Previous · {previous.reference}</button>:
      record.renewedFromId?<p>Previous agreement unavailable.</p>:null}
    {next&&<button className="text-button" disabled={disabled} onClick={()=>open({kind:'agreement',id:next.id})}>Renewed by · {next.reference}</button>}
    {canStart&&<>
      <p>Prepare a new NDA using these details. Tracking switches only after you confirm the signed PDF.</p>
      <button className="button secondary" disabled={disabled||busy} onClick={()=>void start()}><FilePlus2 size={16}/>{busy?'Opening…':'Open renewal draft'}</button>
      <small>Creates a draft on first use. Use Renew manually only if you already have a signed renewal.</small>
    </>}
    {error&&<p className="error-text" role="alert">{error}</p>}
  </section>;
}
