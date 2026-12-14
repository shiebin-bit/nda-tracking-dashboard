import {useState} from 'react';
import {CheckCircle2,Clock3,Plus,Unlink} from 'lucide-react';
import {Modal} from './components';
import {completion,stageText,type ChecklistRow,type Target} from './workspace-index';
import type {DraftContext,IndexedDocument} from './supplier-types';

export type ChecklistActions={
  open:(target:Target)=>void;
  create:(context:DraftContext)=>void;
};
export function Progress({rows}:{rows:ChecklistRow[]}){
  const {done,total,percent}=completion(rows);
  if(percent===null)return <span className="project-empty">No suppliers yet</span>;
  return <span className="project-progress"><progress max={total} value={done} aria-label="Signed requirements"/><strong>{percent}%</strong><small>{done} of {total} signed</small></span>;
}

export function Checklist({rows,by,open,create,remove}:ChecklistActions & {
  rows:ChecklistRow[];by:'supplier'|'project';remove?:(row:ChecklistRow)=>void;
}){
  const [list,setList]=useState<IndexedDocument[]>([]);
  const label=by==='supplier'?'Supplier':'Project';
  function cell(row:ChecklistRow,type:'nda'|'eoi'){
    const docs=row[type],first=docs[0],name=type.toUpperCase();
    const archived=row.project.status==='archived';
    return <div className="requirement" key={type} data-label={name}>
      {!first?archived?<span className="project-empty">Missing</span>:
        <button className="requirement-add" onClick={()=>create({supplierId:row.supplier.id,projectId:row.project.id,documentType:type})}>
          <Plus size={14}/>Create {name}</button>:
        <><button className={'requirement-link '+first.stage} onClick={()=>open({kind:'document',id:first.id})}
          title={first.reference+' · '+first.recipient}>
          {first.stage==='signed'?<CheckCircle2 size={14}/>:<Clock3 size={14}/>}
          <span>{stageText[first.stage]}<small>{first.reference}</small></span>
        </button>
        {docs.length>1&&<button className="text-button" onClick={()=>setList(docs)}>View all {docs.length}</button>}</>}
    </div>;
  }
  return <div className="project-checklist">
    <div className="checklist-head"><span>{label}</span><span>NDA</span><span>EOI</span><span>Signed</span></div>
    {rows.map(row=>{
      const {supplier:s,project:p}=row;
      return <div key={p.id+'/'+s.id} className="checklist-row">
        <button className="checklist-name" onClick={()=>open({kind:by,id:by==='supplier'?s.id:p.id})}>
          <strong>{by==='supplier'?s.companyName:p.name}</strong>
          <small>{by==='supplier'?s.supplierCode:[p.projectCode,p.status==='archived'?'Archived':''].filter(Boolean).join(' · ')}</small>
        </button>
        {cell(row,'nda')}{cell(row,'eoi')}
        <div className="checklist-score"><strong>{row.completed*50}%</strong>
          {remove&&!row.nda.length&&!row.eoi.length&&p.status==='active'&&<button aria-label={'Unlink '+(by==='supplier'?s.companyName:p.name)} title="Unlink from project" className="icon-button" onClick={()=>remove(row)}><Unlink size={14}/></button>}
        </div>
      </div>;
    })}
    {list.length>0&&<Modal title={list[0].documentType.toUpperCase()+' documents'} onClose={()=>setList([])}>
      <div className="dialog-body">{list.map(doc=><button key={doc.id} className="project-doc"
        onClick={()=>{setList([]);open({kind:'document',id:doc.id});}}>
        <strong>{doc.reference} · {doc.recipient||'Unnamed draft'}</strong><span>{stageText[doc.stage]}</span></button>)}</div>
    </Modal>}
  </div>;
}
