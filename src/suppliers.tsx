import {SupplierPackage} from './supplier-package';
import {SupplierAssignmentDialog} from './supplier-assignment';
import {useCallback,useEffect,useMemo,useState,type ReactNode} from 'react';
import {Building2,Check,FileText,FolderOpen,Plus,Save,Search,Link2} from 'lucide-react';
import {Empty,Modal} from './components';
import {suppliersApi,type Project,type Supplier,type SupplierDetails,type SupplierInput} from './suppliers-api';
import type {NdaRecord} from './core';
import './suppliers.css';
import {Checklist,type ChecklistActions} from './project-checklist';
import {checklist} from './workspace-index';
import type {WorkspaceIndex} from './supplier-types';
import {SearchableSelect} from './searchable-select';

const blank=():SupplierInput=>({supplierCode:'',companyName:'',registrationNumber:'',address:'',contact:{name:'',designation:'',address:'',email:''}});
const time=(value:string)=>new Intl.DateTimeFormat('en-MY',{dateStyle:'medium',timeZone:'Asia/Kuala_Lumpur'}).format(new Date(value));

export function SuppliersPage({initialId,open,create,onDirty,confirm,onLinked,onOpenAgreement,onOpenDocument}:ChecklistActions & {initialId?:string;records:NdaRecord[];onDirty:(dirty:boolean)=>void;confirm:(message:string)=>Promise<boolean>;onLinked:()=>void;onOpenAgreement:(id:string)=>void;onOpenDocument:(id:string)=>void}){
  const [suppliers,setSuppliers]=useState<Supplier[]>([]);const [projects,setProjects]=useState<Project[]>([]);const [detail,setDetail]=useState<SupplierDetails|null>(null);
  const [form,setForm]=useState<SupplierInput>(blank);const [baseline,setBaseline]=useState(()=>JSON.stringify(blank()));const [query,setQuery]=useState('');
  const [loading,setLoading]=useState(true);const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [notice,setNotice]=useState('');
  const [projectOpen,setProjectOpen]=useState(false);const [projectCode,setProjectCode]=useState('');const [projectName,setProjectName]=useState('');const [projectDescription,setProjectDescription]=useState('');
  const [index,setIndex]=useState<WorkspaceIndex>();
  const [linking,setLinking]=useState(false);
  const [projectId,setProjectId]=useState('');
  const [assignmentOpen,setAssignmentOpen]=useState(false);
  const dirty=JSON.stringify(form)!==baseline;
  useEffect(()=>{onDirty(dirty);return()=>onDirty(false);},[dirty,onDirty]);
  const load=useCallback(async()=>{setLoading(true);try{const [s,p]=await Promise.all([suppliersApi.list(),suppliersApi.workspace()]);setSuppliers(s.suppliers);setProjects(p.projects);setIndex(p);setError('');}catch(e){setError(e instanceof Error?e.message:'Supplier data could not be loaded.');}finally{setLoading(false);}},[]);
  useEffect(()=>{void load();},[load]);
  const openDocument=async(id:string)=>{
    if(dirty&&!await confirm('Discard unsaved supplier changes and open the document?'))return;
    onOpenDocument(id);
  };
  const show=async(s:Pick<Supplier,'id'>,checkDirty=true)=>{if(checkDirty&&dirty&&!await confirm('Discard unsaved supplier changes?'))return;setBusy(true);setError('');try{const {supplier}=await suppliersApi.detail(s.id);setDetail(supplier);const next={supplierCode:supplier.supplierCode,companyName:supplier.companyName,registrationNumber:supplier.registrationNumber,address:supplier.address,contact:{...supplier.contact}};setForm(next);setBaseline(JSON.stringify(next));setNotice('');}catch(e){setError(e instanceof Error?e.message:'Supplier could not be opened.');}finally{setBusy(false);}};
  useEffect(()=>{if(initialId)void show({id:initialId},false);},[initialId]);
  const rows=useMemo(()=>index&&detail?checklist(index).filter(row=>row.supplier.id===detail.id):[],[index,detail]);
  const choices=projects.filter(p=>p.status==='active'&&!rows.some(row=>row.project.id===p.id));
  const link=async(project:Project,linked:boolean)=>{
    if(!detail||busy)return;
    if(!linked&&!await confirm('Remove this supplier from '+project.name+'? Its profile stays in the directory.'))return;
    setBusy(true);setError('');
    try{
      await suppliersApi.membership(project,detail.id,linked);setLinking(false);setProjectId('');
      await load();
    }catch(e){await load();setError(e instanceof Error?e.message:'Project could not be updated.');}
    finally{setBusy(false);}
  };
  const add=async()=>{if(dirty&&!await confirm('Discard unsaved supplier changes?'))return;const next=blank();setDetail(null);setForm(next);setBaseline(JSON.stringify(next));setNotice('');setError('');};
  const update=(key:'supplierCode'|'companyName'|'registrationNumber'|'address',value:string)=>setForm(old=>({...old,[key]:value}));
  const updateContact=(key:keyof SupplierInput['contact'],value:string)=>setForm(old=>({...old,contact:{...old.contact,[key]:value}}));
  const save=async()=>{const supplierCode=form.supplierCode.trim();const companyName=form.companyName.trim();if(!supplierCode||!companyName){setError('Supplier ID and company name are required.');return;}if(form.contact.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.contact.email)){setError('Enter a valid contact email address.');return;}setBusy(true);setError('');try{const result=detail?await suppliersApi.update(detail.id,detail.version,{...form,supplierCode,companyName}):await suppliersApi.create({...form,supplierCode,companyName},crypto.randomUUID());await load();await show(result.supplier,false);setNotice(detail?'Supplier updated.':'Supplier created.');}catch(e){setError(e instanceof Error?e.message:'Supplier could not be saved.');}finally{setBusy(false);}};
  const createProject=async()=>{if(!projectName.trim())return;setBusy(true);setError('');try{const {project}=await suppliersApi.createProject({projectCode:projectCode.trim()||null,name:projectName.trim(),description:projectDescription.trim()},crypto.randomUUID());setProjectOpen(false);setProjectCode('');setProjectName('');setProjectDescription('');setNotice('Project created.');await load();if(detail){setProjectId(project.id);setLinking(true);}}catch(e){setError(e instanceof Error?e.message:'Project could not be saved.');}finally{setBusy(false);}};
  const filtered=useMemo(()=>{const q=query.trim().toLocaleLowerCase();return q?suppliers.filter(s=>[s.supplierCode,s.companyName,s.registrationNumber,s.contact.name,s.contact.email].some(v=>v?.toLocaleLowerCase().includes(q))):suppliers;},[query,suppliers]);
  const grouped=detail?projects.map(project=>({project,documents:detail.documents.filter(doc=>doc.projectId===project.id)})).filter(group=>group.documents.length):[];
  const loose=detail?.documents.filter(doc=>!doc.projectId)??[];
  return <div className="supplier-workspace">
    <aside className="panel supplier-directory"><div className="supplier-directory-head"><div><span className="eyebrow">MASTER DATA</span><h2>Suppliers</h2></div><button className="button primary" onClick={()=>void add()} disabled={busy}><Plus size={15}/>Add</button></div><div className="supplier-search"><Search size={16}/><input aria-label="Search suppliers" value={query} onChange={e=>setQuery(e.target.value)} placeholder="ID, company or contact…"/></div>
      {loading?<p className="supplier-loading">Loading suppliers…</p>:filtered.length?<ul className="supplier-list">{filtered.map(s=><li key={s.id}><button className={detail?.id===s.id?'selected':''} onClick={()=>void show(s)}><span className="supplier-monogram">{s.companyName.slice(0,2).toUpperCase()}</span><span><strong>{s.companyName}</strong><small>{s.supplierCode}</small></span></button></li>)}</ul>:<Empty title="No suppliers found">Add the first supplier or change the search.</Empty>}
    </aside>
    <div className="supplier-main">{error&&<div className="notice error" role="alert">{error}</div>}{notice&&<div className="notice" role="status"><Check size={17}/>{notice}</div>}
      {detail&&<section className="panel supplier-checklist">
        <div className="project-actions"><div><h2>Document checklist</h2>
          <p>{detail.supplierCode} · {detail.companyName}</p></div>
          <button className="button secondary" onClick={()=>{setProjectId('');setError('');setLinking(true);}} disabled={busy}><Link2 size={15}/>Link project</button></div>
        {rows.length?<Checklist rows={rows} by="project" open={open} create={create} remove={row=>void link(row.project,false)}/>:
          <p className="project-empty">Link a project to check which NDA and EOI documents are missing.</p>}
      </section>}
      <section className="panel supplier-profile"><div className="panel-heading"><div><span className="eyebrow">{detail?'SUPPLIER PROFILE':'NEW SUPPLIER'}</span><h2>{form.companyName||'Supplier details'}</h2><p>{detail?`Last updated ${time(detail.updatedAt)}`:'Use the existing supplier ID. It stays inside this dashboard.'}</p></div><div className="supplier-header-actions"><button className="button secondary" onClick={()=>setProjectOpen(true)} disabled={busy}><FolderOpen size={15}/>New project</button><button className="button primary" onClick={()=>void save()} disabled={busy||!dirty}><Save size={15}/>{busy?'Saving…':'Save supplier'}</button></div></div>
        <div className="supplier-form"><div className="field-grid"><label className="field">Supplier ID <span className="required">*</span><input value={form.supplierCode} disabled={busy||!!detail} onChange={e=>update('supplierCode',e.target.value)} autoComplete="off"/><small>Leading zeroes are preserved. IDs are unique regardless of letter case.</small></label><label className="field">Company name <span className="required">*</span><input value={form.companyName} onChange={e=>update('companyName',e.target.value)}/></label><label className="field">Registration number<input value={form.registrationNumber} onChange={e=>update('registrationNumber',e.target.value)}/></label><label className="field contract-wide">Company address<textarea rows={3} value={form.address} onChange={e=>update('address',e.target.value)}/></label></div><h3>Primary contact</h3><div className="field-grid"><label className="field">Name<input value={form.contact.name} onChange={e=>updateContact('name',e.target.value)}/></label><label className="field">Designation<input value={form.contact.designation} onChange={e=>updateContact('designation',e.target.value)}/></label><label className="field contract-wide">Contact address<textarea rows={2} value={form.contact.address} onChange={e=>updateContact('address',e.target.value)}/></label><label className="field">Email<input type="email" value={form.contact.email} onChange={e=>updateContact('email',e.target.value)}/></label></div></div>
      </section>
      {detail&&<section className="panel supplier-documents"><div className="panel-heading"><div><h2>Documents</h2><p>NDA and EOI files are grouped under their project.</p></div><div className="package-actions"><SupplierPackage supplier={detail} key={detail.id}/><button className="button secondary" disabled={busy} onClick={()=>setAssignmentOpen(true)}><Link2 size={15}/>Assign existing items</button></div></div><div className="supplier-document-body">
        {!detail.agreements.length&&!detail.documents.length?<Empty title="No linked documents">Assign existing agreements and documents or choose this supplier when creating an NDA or EOI.</Empty>:<>{detail.agreements.length>0&&<DocumentGroup title="Tracking register" count={detail.agreements.length}>{detail.agreements.map(row=><button className="supplier-document-row" key={row.id} onClick={()=>onOpenAgreement(row.id)}><Building2 size={16}/><span><strong>{row.reference} · {row.recipient}</strong><small>NDA tracking · {row.status}</small></span></button>)}</DocumentGroup>}{grouped.map(({project,documents})=><DocumentGroup key={project.id} title={project.name} count={documents.length}>{documents.map(doc=><DocumentRow key={doc.id} type={doc.documentType} status={doc.status} reference={doc.reference} name={doc.recipient} onOpen={()=>void openDocument(doc.id)}/>)}</DocumentGroup>)}{loose.length>0&&<DocumentGroup title="No project" count={loose.length}>{loose.map(doc=><DocumentRow key={doc.id} type={doc.documentType} status={doc.status} reference={doc.reference} name={doc.recipient} onOpen={()=>void openDocument(doc.id)}/>)}</DocumentGroup>}</>}
      </div></section>}
    </div>
    {linking&&detail&&<Modal title="Link project" onClose={()=>!busy&&setLinking(false)}>
      <div className="dialog-body project-form"><strong>{detail.companyName}</strong>
        {error&&<p role="alert" className="error-text">{error}</p>}
        {choices.length?<SearchableSelect label="Select project" disabled={busy} value={projectId} onChange={setProjectId}
          options={choices.map(p=>({value:p.id,label:[p.projectCode,p.name].filter(Boolean).join(' · '),search:[p.projectCode??'',p.name]}))}/>:
          <p>No other active projects. Create a project to add it here.</p>}
        <button className="text-button" disabled={busy} onClick={()=>{setLinking(false);setProjectOpen(true);}}>+ New project</button>
      </div>
      <div className="dialog-actions"><button className="button secondary" disabled={busy} onClick={()=>setLinking(false)}>Cancel</button>
        <button className="button primary" disabled={busy||!projectId} onClick={()=>{const p=choices.find(item=>item.id===projectId);if(p)void link(p,true);}}>Link project</button>
      </div></Modal>}
    {projectOpen&&<Modal title="New project"  onClose={()=>!busy&&setProjectOpen(false)}><div className="dialog-body"><label className="field">Project code <span className="optional">optional</span><input value={projectCode} onChange={e=>setProjectCode(e.target.value)}/></label><label className="field">Project name <span className="required">*</span><input autoFocus value={projectName} onChange={e=>setProjectName(e.target.value)}/></label><label className="field">Description<textarea rows={4} value={projectDescription} onChange={e=>setProjectDescription(e.target.value)}/></label></div><div className="dialog-actions"><button className="button secondary" disabled={busy} onClick={()=>setProjectOpen(false)}>Cancel</button><button className="button primary" disabled={busy||!projectName.trim()} onClick={()=>void createProject()}>Create project</button></div></Modal>}
    {assignmentOpen&&detail&&<SupplierAssignmentDialog supplier={detail} suppliers={suppliers} onClose={()=>setAssignmentOpen(false)} onAssigned={()=>{setAssignmentOpen(false);void load();setNotice('Items assigned to this supplier.');void suppliersApi.detail(detail.id).then(result=>setDetail(result.supplier)).catch(e=>setError(e.message));onLinked();}}/>}
  </div>;
}

function DocumentGroup({title,count,children}:{title:string;count:number;children:ReactNode}){return <div className="supplier-document-group"><div><strong>{title}</strong><span>{count}</span></div>{children}</div>}
function DocumentRow({type,status,reference,name,onOpen}:{type:'nda'|'eoi';status:'draft'|'signed';reference?:string;name?:string;onOpen:()=>void}){return <button className="supplier-document-row" onClick={onOpen}><FileText size={16}/><span><strong>{reference} · {name||type.toUpperCase()}</strong><small>{type.toUpperCase()} · {status==='signed'?'Signed':'Draft'}</small></span></button>}
