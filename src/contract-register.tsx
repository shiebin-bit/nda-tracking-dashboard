import {DispatchLabel} from './signature-follow-up';
import {SearchableSelect} from './searchable-select';
import {useState} from 'react';
import {FileText, Upload,SlidersHorizontal} from 'lucide-react';
import {Badge, Empty, Modal, SearchBox} from './components';
import type {ContractListItem, ContractTemplate, DocumentJob} from './contract-types';
import type {Project,Supplier} from './supplier-types';
import {contractStages, getContractProgress, matchesContractFilters, runningContractJob, type ContractProgress} from './contract-workflow';

const time=(value:string)=>new Intl.DateTimeFormat('en-MY',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kuala_Lumpur'}).format(new Date(value));
interface BatchRow {
  contract:ContractListItem;
  template?:ContractTemplate;
  hidden:boolean;
}
interface Props {
  today:string;
  contracts:ContractListItem[]; jobs:DocumentJob[]; loading:boolean; busy:boolean;
  search:string; status:string; stage:string; pic:string; documentType:string; supplier:string; project:string; selected:string[]; suppliers:Supplier[]; projects:Project[];
  onSearch:(value:string)=>void; onStatus:(value:string)=>void; onStage:(value:string)=>void; onPic:(value:string)=>void; onDocumentType:(value:string)=>void; onSupplier:(value:string)=>void; onProject:(value:string)=>void;
  onSelected:(value:string[])=>void; onOpen:(contract:ContractListItem)=>void;
  onNext:(contract:ContractListItem,progress:ContractProgress)=>void; templates:ContractTemplate[]; onBatch:(items:{id:string;expectedVersion:number;templateId:string}[])=>void;
}

export function ContractRegister(props:Props) {
  const {contracts,jobs,busy,loading,search,status,stage,pic,documentType,supplier,project,selected,suppliers,projects,onSearch,onStatus,onStage,onPic,onDocumentType,onSupplier,onProject,onSelected,onOpen,onNext,templates,onBatch}=props;
  const [more,setMore]=useState(false);
  const [review,setReview]=useState<BatchRow[]|null>(null);
  const [includeHidden,setIncludeHidden]=useState(false);
  const rows=contracts.map(contract=>({contract,progress:getContractProgress(contract,contract.latestGeneration,!!runningContractJob(jobs,contract.id))}));
  const matching=rows.filter(({contract,progress})=>matchesContractFilters(contract,progress,{search,status,stage:'all',pic})&&(documentType==='all'||contract.documentType===documentType)&&(supplier==='all'||(supplier==='unlinked'?!contract.supplierId:contract.supplierId===supplier))&&(project==='all'||(project==='unlinked'?!contract.projectId:contract.projectId===project)));
  const filtered=matching.filter(row=>stage==='all'||row.progress.stage===stage);
  const shortlist=['all','draft','awaiting-copy','awaiting-confirmation','signed'];
  const extraCount=[status,pic,documentType,...(shortlist.includes(stage)?[]:[stage])].filter(v=>v!=='all').length;
  const hiddenCount=selected.filter(id=>!filtered.some(r=>r.contract.id===id)).length;
  const supplierMismatch=(c:ContractListItem)=>{
    const linked=suppliers.find(s=>s.id===c.supplierId);
    return linked&&linked.companyName.trim().toLowerCase()!==c.values.recipient.name.trim().toLowerCase()?linked.companyName:null;
  };
  const reviewBatch=()=>{
    setIncludeHidden(false);
    setReview(contracts.filter(c=>selected.includes(c.id)).map(contract=>({
      contract,hidden:!filtered.some(r=>r.contract.id===contract.id),
      template:templates.find(t=>contract.pinnedTemplateId?t.id===contract.pinnedTemplateId:
        t.active&&t.documentType===contract.documentType&&(!contract.templateFamilyId||t.familyId===contract.templateFamilyId)),
    })));
  };
  const included=review?.filter(row=>!row.hidden||includeHidden)??[];
  const hiddenInReview=review?.filter(row=>row.hidden).length??0;
  const selectable=filtered.filter(({contract})=>contract.status==='draft').map(({contract})=>contract.id);
  const pics=Array.from(new Set(contracts.map(c=>c.values.pic.trim()).filter(Boolean))).sort((a,b)=>a.localeCompare(b));
  // Keep a selected PIC available even if a refresh removes the last matching record.
  if(pic.startsWith('pic:')&&!pics.includes(pic.slice(4)))pics.push(pic.slice(4));
  const toggle=(id:string,checked:boolean)=>onSelected(checked?Array.from(new Set([...selected,id])):selected.filter(value=>value!==id));
  const clearFilters=()=>{onSearch('');onStatus('all');onStage('all');onPic('all');onDocumentType('all');onSupplier('all');onProject('all');};
  const next=({contract,progress}:{contract:ContractListItem;progress:ContractProgress})=><button className="button secondary contract-next-button" disabled={busy} onClick={()=>onNext(contract,progress)}>{progress.action==='upload'&&<Upload size={15}/>}<span>{progress.action==='generate'?'Review & generate':progress.actionLabel}</span></button>;
  const selectAll=<input type="checkbox" aria-label="Select all matching contracts" disabled={busy||!selectable.length} checked={!!selectable.length&&selectable.every(id=>selected.includes(id))} ref={el=>{if(el)el.indeterminate=selectable.some(id=>selected.includes(id))&&!selectable.every(id=>selected.includes(id));}} onChange={e=>onSelected(e.target.checked?Array.from(new Set([...selected,...selectable])):selected.filter(id=>!selectable.includes(id)))}/>;
  const hasFilters=!!search||[supplier,project,documentType,status,stage,pic].some(v=>v!=='all');
  return <>
    <div className="document-filters">
      <SearchBox value={search} onChange={onSearch} placeholder="ID, client or PIC…"/>
        <div className="field"><span>Supplier</span><SearchableSelect label="Filter supplier" value={supplier} clearValue="all" onChange={onSupplier} options={[{value:'all',label:'All suppliers'},{value:'unlinked',label:'Not linked'},...suppliers.map(item=>({value:item.id,label:`${item.supplierCode} · ${item.companyName}`,search:[item.supplierCode,item.companyName]}))]}/></div>
        <div className="field"><span>Project</span><SearchableSelect label="Filter project" value={project} clearValue="all" onChange={onProject} options={[{value:'all',label:'All projects'},{value:'unlinked',label:'No project'},...projects.map(item=>({value:item.id,label:`${item.projectCode?`${item.projectCode} · `:''}${item.name}`,search:[item.projectCode??'',item.name]}))]}/></div>
      <button type="button" className="button secondary" aria-expanded={more} aria-controls="document-more" onClick={()=>setMore(!more)}>
        <SlidersHorizontal size={15}/>More filters{extraCount>0?' ('+extraCount+')':''}
      </button>
    </div>
    <div className="document-more" id="document-more" hidden={!more}>
        <label>Status<select aria-label="Filter contract status" value={status} onChange={e=>onStatus(e.target.value)}><option value="all">All statuses</option><option value="draft">Drafts</option><option value="signed">Signed</option></select></label>
        <label>Stage<select aria-label="Filter contract stage" value={stage} onChange={e=>onStage(e.target.value)}><option value="all">All stages</option>{contractStages.map(s=><option key={s.value} value={s.value}>{s.label} ({matching.filter(r=>r.progress.stage===s.value).length})</option>)}</select></label>
        <label>PIC<select aria-label="Filter contract PIC" value={pic} onChange={e=>onPic(e.target.value)}><option value="all">All PICs</option><option value="unassigned">Unassigned</option>{pics.map(name=><option key={name} value={`pic:${name}`}>{name}</option>)}</select></label>
        <label>Type<select aria-label="Filter document type" value={documentType} onChange={e=>onDocumentType(e.target.value)}><option value="all">NDA & EOI</option><option value="nda">NDA</option><option value="eoi">EOI</option></select></label>
    </div>
    <div className="document-stages" aria-label="Document stages">
      {shortlist.map(value=><button key={value} aria-pressed={stage===value} onClick={()=>onStage(value)}>
        {contractStages.find(s=>s.value===value)?.label??'All'} <strong>{value==='all'?matching.length:matching.filter(r=>r.progress.stage===value).length}</strong>
      </button>)}
      {!shortlist.includes(stage)&&<button aria-pressed="true" onClick={()=>onStage('all')}>{contractStages.find(s=>s.value===stage)?.label} · {filtered.length} ×</button>}
      {hasFilters&&<button className="text-button" onClick={clearFilters}>Clear filters</button>}
    </div>
    <label className="document-select-mobile">{selectAll} Select matching drafts ({selectable.length})</label>
    {selected.length>0&&<div className="contract-selection-bar">
      <span>{selected.length} selected{hiddenCount>0?' · '+hiddenCount+' hidden by filters':''}</span>
      <div><button className="text-button" disabled={busy} onClick={()=>onSelected([])}>Clear selection</button>
      <button className="button secondary" disabled={busy} onClick={reviewBatch}><FileText size={15}/>Review batch</button></div>
    </div>}
    {review&&<Modal title="Review batch" onClose={()=>setReview(null)} wide>
      <div className="dialog-body batch-review">
        <p>{included.length} of {review.length} selected documents will be generated. Saved files stay unchanged.</p>
        {hiddenInReview>0&&<label className="batch-hidden"><input type="checkbox" checked={includeHidden} onChange={e=>setIncludeHidden(e.target.checked)}/>Include {hiddenInReview} hidden by current filters</label>}
        <ul>{review.map(({contract:c,template,hidden})=><li key={c.id}>
          <div><strong>{c.reference} · {c.values.recipient.name||'Unnamed draft'}</strong>
          <small>{suppliers.find(s=>s.id===c.supplierId)?.companyName??'Supplier not linked'} · {projects.find(p=>p.id===c.projectId)?.name??'No project'}</small>
          {supplierMismatch(c)&&<small className="mismatch-note">Check recipient · linked supplier name differs</small>}</div>
          <div>{template?template.name+' · v'+template.version:'Template unavailable'}<small>Draft revision {c.version}</small></div>
          <Badge tone={hidden?'amber':'teal'}>{hidden?includeHidden?'Hidden · included':'Hidden · excluded':'Included'}</Badge>
        </li>)}</ul>
        {included.length>100&&<p role="alert" className="error-text">Select up to 100 documents per batch.</p>}
        {included.some(row=>!row.template)&&<p role="alert" className="error-text">Choose a published template for each included draft.</p>}
      </div>
      <div className="dialog-actions"><button className="button secondary" onClick={()=>setReview(null)}>Cancel</button>
        <button className="button primary" disabled={busy||!included.length||included.length>100||included.some(row=>!row.template)} onClick={()=>{
          setReview(null);
          onBatch(included.map(({contract,template})=>({id:contract.id,expectedVersion:contract.version,templateId:template!.id})));
        }}>Generate selected ({included.length})</button>
      </div>
    </Modal>}
    {loading?<p className="contract-loading" role="status">Loading contracts…</p>:!filtered.length?<Empty title={contracts.length?'No matching documents':'Create your first document'}>{contracts.length?'Try another search or clear the filters above.':'Choose New document to prepare an NDA or EOI.'}</Empty>:<>
      <div className="table-scroll contract-desktop-register" tabIndex={0} role="region" aria-label="Contract list; scroll horizontally for more columns">
        <table className="record-table contract-table contract-list-table"><thead><tr><th scope="col">{selectAll}</th><th scope="col">Document / supplier</th><th scope="col">Stage</th><th scope="col">Purpose</th><th scope="col">Updated</th><th scope="col">Tracking</th><th scope="col">Next step</th></tr></thead><tbody>{filtered.map(row=>{const {contract:c,progress}=row;return <tr key={c.id}>
          <td><input type="checkbox" aria-label={`Select ${c.values.recipient.name||'unnamed draft'}`} disabled={busy||c.status==='signed'} checked={selected.includes(c.id)} onChange={e=>toggle(c.id,e.target.checked)}/></td>
          <td><button className="record-link" disabled={busy} onClick={()=>onOpen(c)}><span><strong>{c.documentType.toUpperCase()} · {c.values.recipient.name||'Unnamed draft'}</strong><small>{c.reference} · {suppliers.find(s=>s.id===c.supplierId)?.supplierCode||'Supplier not linked'}{c.projectId?` · ${projects.find(p=>p.id===c.projectId)?.name||'Project'}`:''}</small>{supplierMismatch(c)&&<small className="mismatch-note">Linked to {supplierMismatch(c)}</small>}</span></button></td>
          <td><Badge tone={progress.tone}>{progress.label}</Badge><DispatchLabel item={c.dispatch} today={props.today}/>{c.renewalReference&&<small className="dispatch-line">Renewal of {c.renewalReference}</small>}</td><td><span className="contract-purpose" title={c.values.purpose}>{c.values.purpose||'Not filled in'}</span></td><td>{time(c.updatedAt)}</td><td>{c.linkedNdaId?'Linked':c.linkedNdaHistoricalId?'Record unavailable':'Not tracking'}</td>
          <td>{next(row)}{c.currentSignedFileId&&progress.action!=='view'&&<button className="text-button contract-secondary-action" disabled={busy} onClick={()=>onOpen(c)}>View signed copy</button>}</td>
        </tr>;})}</tbody></table>
      </div>
      <ul className="contract-mobile-register" aria-label="Contracts">{filtered.map(row=>{const {contract:c,progress}=row;return <li key={c.id}>
        <div className="contract-mobile-title"><input type="checkbox" aria-label={`Select ${c.values.recipient.name||'unnamed draft'}`} disabled={busy||c.status==='signed'} checked={selected.includes(c.id)} onChange={e=>toggle(c.id,e.target.checked)}/><button className="record-link" disabled={busy} onClick={()=>onOpen(c)}><strong>{c.documentType.toUpperCase()} · {c.values.recipient.name||'Unnamed draft'}</strong></button></div>
        <small className="document-reference">{c.reference} · {suppliers.find(s=>s.id===c.supplierId)?.supplierCode||'Supplier not linked'}</small>{supplierMismatch(c)&&<small className="mismatch-note">Linked to {supplierMismatch(c)}</small>}<Badge tone={progress.tone}>{progress.label}</Badge><DispatchLabel item={c.dispatch} today={props.today}/>{c.renewalReference&&<small className="dispatch-line">Renewal of {c.renewalReference}</small>}<p className="contract-mobile-purpose">{c.values.purpose||'Purpose not filled in'}</p><dl><div><dt>PIC</dt><dd>{c.values.pic||'Not assigned'}</dd></div><div><dt>Tracking</dt><dd>{c.linkedNdaId?'Linked':c.linkedNdaHistoricalId?'Record unavailable':'Not tracking'}</dd></div><div className="contract-mobile-updated"><dt>Updated · Malaysia time</dt><dd>{time(c.updatedAt)}</dd></div></dl>
        <div className="contract-mobile-actions">{next(row)}<button className="text-button" disabled={busy} onClick={()=>onOpen(c)}>Open document</button></div>
      </li>;})}</ul>
    </>}
  </>;
}
