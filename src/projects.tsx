import {useEffect,useMemo,useState} from 'react';
import {Archive,ArchiveRestore,Pencil,Plus,UserPlus,Search} from 'lucide-react';
import {Empty,Modal} from './components';
import {SearchableSelect} from './searchable-select';
import {Checklist,Progress,type ChecklistActions} from './project-checklist';
import {checklist,completion} from './workspace-index';
import {suppliersApi,type Project,type ProjectInput} from './suppliers-api';
import type {WorkspaceIndex} from './supplier-types';

type Props=ChecklistActions & {initialId?:string;focusSupplierId?:string;confirm:(message:string)=>Promise<boolean>;onDirty:(dirty:boolean)=>void};
const blank:ProjectInput={projectCode:null,name:'',description:''};
export function ProjectsPage({initialId,focusSupplierId,open,create,confirm,onDirty}:Props){
  const [data,setData]=useState<WorkspaceIndex>();
  const [selected,setSelected]=useState(initialId??'');
  const [status,setStatus]=useState(initialId?'all':'active');
  const [query,setQuery]=useState('');
  const [form,setForm]=useState<ProjectInput>(blank);
  const [modal,setModal]=useState<'add'|'edit'|'link'|null>(null);
  const [supplier,setSupplier]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [incomplete,setIncomplete]=useState(false);
  const [loading,setLoading]=useState(true);
  const [refreshNeeded,setRefreshNeeded]=useState(false);
  const load=async()=>{
    try{const result=await suppliersApi.workspace();setData(result);setRefreshNeeded(false);setError('');return result;}
    catch(e){setError(e instanceof Error?e.message:'Could not load projects.');}
    finally{setLoading(false);}
  };
  useEffect(()=>{void load();},[]);
  const projects=data?.projects??[];
  const filtered=projects.filter(p=>(status==='all'||p.status===status)&&
    [p.name,p.projectCode,p.description].some(v=>v?.toLowerCase().includes(query.trim().toLowerCase())));
  const current=filtered.find(p=>p.id===selected)??filtered[0];
  const all=useMemo(()=>data?checklist(data):[],[data]);
  const grouped=useMemo(()=>{
    const byProject=new Map<string,typeof all>();
    for(const row of all){
      const id=row.project.id;
      if(!byProject.has(id))byProject.set(id,[]);
      byProject.get(id)!.push(row);
    }
    return byProject;
  },[all]);
  const rows=grouped.get(current?.id)??[];
  const loose=data?.documents.filter(d=>d.projectId===current?.id&&!d.supplierId)??[];
  const linked=new Set(rows.map(row=>row.supplier.id));
  const available=data?.suppliers.filter(s=>!linked.has(s.id))??[];
  const archived=current?.status==='archived';
  const dirty=modal==='add'?!!(form.name||form.description||form.projectCode):modal==='edit'&&!!current&&
    (form.name!==current.name||form.projectCode!==current.projectCode||form.description!==current.description);
  useEffect(()=>{onDirty(dirty);return()=>onDirty(false);},[dirty,onDirty]);
  const close=async()=>{
    if(busy||dirty&&!await confirm('Discard unsaved project changes?'))return;
    setModal(null);setError('');if(refreshNeeded)await load();
  };
  const mutate=async(action:()=>Promise<{project:Project}>)=>{
    if(busy)return;
    setBusy(true);setError('');
    try{
      const {project}=await action();
      setSelected(project.id);setModal(null);setQuery('');setStatus(project.status);setIncomplete(false);
      await load();
    }catch(e){setRefreshNeeded(true);setError(e instanceof Error?e.message:'Could not save project.');}
    finally{setBusy(false);}
  };
  const edit=(project?:Project)=>{
    setError('');setForm(project?{projectCode:project.projectCode,name:project.name,description:project.description}:blank);
    setModal(project?'edit':'add');
  };
  const submit=()=>{
    const input={projectCode:form.projectCode?.trim()||null,name:form.name.trim(),description:form.description.trim()};
    if(!input.name)return;
    void mutate(()=>modal==='add'?suppliersApi.createProject(input,crypto.randomUUID()):
      suppliersApi.updateProject(current.id,current.version,{...input,status:current.status}));
  };
  const toggleArchive=async()=>{
    if(!await confirm(archived?'Restore this project for new documents?':'Archive '+current.name+'? Existing documents, tracking and reminders stay unchanged. Restore it to add suppliers or documents.'))return;
    void mutate(()=>suppliersApi.updateProject(current.id,current.version,{name:current.name,description:current.description,projectCode:current.projectCode,status:archived?'active':'archived'}));
  };
  const visible=incomplete?rows.filter(row=>row.completed<2):rows;
  const focus=current?.id===initialId&&focusSupplierId?visible.find(r=>r.supplier.id===focusSupplierId):undefined;
  const ordered=focus?[focus,...visible.filter(r=>r!==focus)]:visible;
  const alert=error&&<p className="notice error" role="alert">{error}</p>;
  return <div className="projects-workspace">
    <aside className="panel project-directory">
      <div className="project-actions"><h2>Projects <small>{filtered.length}</small></h2>
        <button className="button primary" disabled={busy||!data} onClick={()=>edit()}><Plus size={16}/>New project</button>
      </div>
      <div className="supplier-search"><Search size={16}/><input aria-label="Search projects" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Project name or code…"/></div>
      <div className="project-tabs">{['active','archived','all'].map(s=><button key={s} aria-pressed={status===s}
        onClick={()=>{setStatus(s);setSelected('');setIncomplete(false);}}>{s}</button>)}</div>
      <div className="project-list">{filtered.map(p=>{
        const {percent}=completion(grouped.get(p.id)??[]);
        return <button key={p.id} aria-pressed={current?.id===p.id} disabled={busy} onClick={()=>{setSelected(p.id);setIncomplete(false);}}>
          <span><strong>{p.name}</strong><small>{[p.projectCode,p.status==='archived'?'Archived':null].filter(Boolean).join(' · ')||'No code'}</small></span>
          <span>{percent==null?'—':percent+'%'}</span>
        </button>;
      })}</div>
      {!loading&&!filtered.length&&<p className="project-empty">No projects in this view.</p>}
    </aside>
    <section className="panel project-overview">
      {!modal&&alert}
      {error&&!modal&&<button className="text-button" onClick={()=>void load()}>Refresh projects</button>}
      {loading?<p role="status">Loading projects…</p>:!current?<Empty title={projects.length?'No matching projects':'Create your first project'}>
        {projects.length?'Try another name or switch to All.':'Use New project, then add suppliers to track missing documents.'}</Empty>:<>
        <div className="project-actions">
          <div><span className="eyebrow">{[current.projectCode,archived?'ARCHIVED':'ACTIVE'].filter(Boolean).join(' · ')}</span><h2>{current.name}</h2></div>
          <div className="project-buttons">
            <button className="button secondary" disabled={busy} onClick={()=>edit(current)}><Pencil size={14}/>Edit</button>
            <button className="button secondary" disabled={busy} onClick={()=>void toggleArchive()}>{archived?<ArchiveRestore size={14}/>:<Archive size={14}/>}{archived?'Restore':'Archive'}</button>
          </div>
        </div>
        {current.description&&<p className="project-description">{current.description}</p>}
        <div className="project-heading">
          <div><h3>Supplier checklist · {rows.length}</h3><Progress rows={rows}/></div>
          {!archived&&<button className="button secondary" disabled={busy} onClick={()=>{setSupplier('');setError('');setModal('link');}}><UserPlus size={15}/>Add supplier</button>}
        </div>
        {archived&&<p className="project-empty">Restore this project to add suppliers or create documents.</p>}
        {rows.length>0&&<label className="project-filter"><input type="checkbox" checked={incomplete} onChange={e=>setIncomplete(e.target.checked)}/>Show incomplete suppliers only</label>}
        {visible.length?<Checklist rows={ordered} by="supplier" open={open} create={create}
          remove={async row=>{if(!busy&&await confirm('Remove '+row.supplier.companyName+' from this project? The supplier profile stays in the directory.'))void mutate(()=>suppliersApi.membership(current,row.supplier.id,false));}}/>:
          <Empty title={rows.length?'All requirements signed':'No linked suppliers'}>{rows.length?'Clear the filter to see all suppliers.':'Each supplier needs one signed NDA and one signed EOI.'}</Empty>}
        {rows.length>0&&<p className="project-footnote">Each supplier counts once per type. Signed documents count even if the signed PDF is missing.</p>}
        {loose.length>0&&<div className="project-unlinked"><h3>Documents without a supplier · {loose.length}</h3><p>Excluded from progress until linked.</p>{loose.map(d=><button key={d.id} className="project-doc" onClick={()=>open({kind:'document',id:d.id})}>{d.reference} · {d.recipient||'Unnamed draft'}</button>)}</div>}
      </>}
    </section>
    {modal&&<Modal title={modal==='link'?'Add supplier':modal==='edit'?'Edit project':'New project'} onClose={()=>void close()}>
      <form onSubmit={e=>{e.preventDefault();if(modal==='link'){if(supplier)void mutate(()=>suppliersApi.membership(current,supplier,true));}else submit();}}>
        <div className="dialog-body project-form">
          {alert}
          {modal==='link'?<>
            <p>{current.name}</p>
            {available.length?<SearchableSelect label="Select supplier" value={supplier} options={available.map(s=>({value:s.id,label:s.supplierCode+' · '+s.companyName,search:[s.supplierCode,s.companyName]}))}
              disabled={busy} onChange={setSupplier}/>:<p>{data?.suppliers.length?'All suppliers are already linked.':'Create a supplier in Suppliers first.'}</p>}
            <p className="project-footnote">This adds a checklist only. No documents or reminders will be created.</p>
          </>:<>
            <label className="field">Project code (optional)<input maxLength={100} disabled={busy} value={form.projectCode??''} onChange={e=>setForm({...form,projectCode:e.target.value||null})}/></label>
            <label className="field">Project name<input required autoFocus maxLength={500} disabled={busy} value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label>
            <label className="field">Description<textarea rows={4} maxLength={10000} disabled={busy} value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/></label>
            {modal==='edit'&&<p className="project-footnote">Saved files stay unchanged. Generate again to use new project details.</p>}
          </>}
        </div>
        <div className="dialog-actions"><button className="button secondary" type="button" disabled={busy} onClick={()=>void close()}>Cancel</button>
          <button className="button primary" type="submit" disabled={busy||(modal==='link'?!supplier:!form.name.trim()||!dirty)}>
          {modal==='link'?'Add to project':modal==='add'?'Create project':'Save changes'}</button></div>
      </form>
    </Modal>}
  </div>;
}
