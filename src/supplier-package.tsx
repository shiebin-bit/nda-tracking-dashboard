import {useEffect,useState} from 'react';
import {Archive,Download} from 'lucide-react';
import {Modal} from './components';
import type {SupplierDetails} from './supplier-types';
import {contractRequest} from './contracts-api';

type Summary={files:number;documents:number;signedCopies:number;totalBytes:number;emptyDocuments:number};
export function SupplierPackage({supplier}:{supplier:SupplierDetails}){
  const [open,setOpen]=useState(false);
  const [history,include]=useState(false);
  const [summary,show]=useState<Summary>();
  const [error,setError]=useState('');
  const path='/suppliers/'+encodeURIComponent(supplier.id)+'/package?history='+(history?'1':'0');
  useEffect(()=>{
    if(!open)return;
    let active=true;
    setError('');show(undefined);
    contractRequest<Summary>(path).then(s=>{if(active)show(s);}).catch(e=>{if(active)setError(e.message);});
    return()=>{active=false;};
  },[open,path]);
  return <>
    <button className="button secondary" onClick={()=>{include(false);show(undefined);setOpen(true);}}><Archive size={16}/>Document package</button>
    {open&&<Modal title="Document package" onClose={()=>setOpen(false)}>
      <div className="dialog-body package-body">
        <h3>{supplier.supplierCode} · {supplier.companyName}</h3>
        <p>All saved Word and PDF versions, grouped by project and document type. Current signed PDFs are included. Unconfirmed uploads are filed separately.</p>
        <label className="automatic-reminders-toggle"><input type="checkbox" checked={history} onChange={e=>{show(undefined);include(e.target.checked);}}/>
          <span><strong>Include replaced signed copies</strong><small>Older uploads may contain incorrect files. Keep the ZIP for internal use.</small></span></label>
        {error?<p role="alert" className="error-text">{error}</p>:!summary?<p>Checking files…</p>:<>
          <strong>{summary.files} files · {summary.signedCopies} uploaded PDFs · {(summary.totalBytes/1048576).toFixed(2)} MiB before compression</strong>
          <p>{summary.documents} documents in the manifest. {summary.emptyDocuments} without saved files. Recycled documents and follow-up notes are excluded.</p>
          {summary.files>0?<a className="button primary" download href={'/api'+path+'&download=1'}><Download size={16}/>Download ZIP</a>:<p>Generate or upload a document first.</p>}
        </>}
      </div>
    </Modal>}
  </>;
}
