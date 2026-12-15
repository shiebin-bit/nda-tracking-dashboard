import {useEffect,useMemo,useRef,useState} from 'react';
import {Check,Copy,FileSearch,Files,Undo2,Redo2,Upload} from 'lucide-react';
import {Modal} from './components';
import {contractsApi,contractRequest,templatePreview} from './contracts-api';
import type {ContractTemplate,DocumentType,TemplateDraft,TemplateEditorSnapshot as Snapshot} from './contract-types';
import type {Project,Supplier} from './supplier-types';
import {createFfmContractDefaults} from './contract-core';
import {applyReview,detectFields,remainingValues,type Suggestion} from './template-detection';
import {parseIntelligence,sourceNames,type IntelligenceResponse} from './intelligence-settings';
import {SearchableSelect} from './searchable-select';
import {PdfPreview} from './pdf-preview';
import './intelligence.css';

type Mode='import'|'compare'|'copy'|'update';
type Inspection={snapshot:Snapshot;checksum:string};
type Analysis={input:Inspection;file:File;prior?:Snapshot;warnings:string[];missing:string[];initial:Suggestion[]};
type Props={drafts:TemplateDraft[];update:TemplateDraft|null;onClose:()=>void;onSaved:(draft:TemplateDraft,preview?:Blob,note?:string)=>Promise<void>};

async function analyze(file:File,type:DocumentType){
  if(file.size>20*1024*1024)throw new Error('Choose a file up to 20 MiB.');
  const form=new FormData();form.append('file',file);form.append('documentType',type);
  const response=await fetch('/api/contract-templates/analyze',{method:'POST',body:form});
  const result=await response.json();
  if(!response.ok)throw new Error(result?.error?.message||'The file could not be read.');
  return result as Inspection;
}
function FilePicker({file,onFile,caption,accept}:{file:File|null;onFile:(file:File)=>void;caption:string;accept:string}){
  return <label className="template-file-picker" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(e.dataTransfer.files[0])onFile(e.dataTransfer.files[0]);}}>
    <Upload size={19}/><span><strong>{file?.name||caption}</strong><small>Choose or drop {accept} · 20 MiB max</small></span>
    <input type="file" aria-label={caption} accept={accept} onChange={e=>{if(e.target.files?.[0])onFile(e.target.files[0]);}}/>
  </label>;
}
export function previewValues(doc:Snapshot,supplier?:Supplier,project?:Project){
  const values=createFfmContractDefaults();
  values.recipient={name:supplier?.companyName||'Sample Supplier Sdn. Bhd.',registrationNumber:supplier?.registrationNumber||'202601234567',address:supplier?.address||'Sample supplier address',
    contact:supplier?.contact??{name:'Sample Contact',designation:'Project Manager',address:'Sample contact address',email:'sample@example.com'},signatory:{name:'Sample Signatory',designation:'Director'},witness:{name:'Sample Witness',designation:'Manager'}};
  values.purpose=project?.description||'Evaluation of the sample project';values.agreementDate=new Date().toISOString().slice(0,10);values.pic='Sample PIC';
  const customValues:Record<string,string>=Object.fromEntries(doc.fields.map(f=>[f.source??f.key,f.type==='date'?values.agreementDate!:f.type==='number'?'123':'Sample '+f.label]));
  customValues.project_name=project?.name||'Example project';customValues.project_description=project?.description||'Project description';
  return {values,customValues};
}
export function TemplateImport({drafts,update,onSaved,onClose}:Props){
  const [auto,setAuto]=useState(true);
  const [mode,setMode]=useState<Mode>(update?'update':'import');
  const [file,setFile]=useState<File|null>(null),[other,setOther]=useState<File|null>(null);
  const [name,setName]=useState(update?.name??''),[type,setType]=useState<DocumentType>(update?.documentType??'nda');
  const [busy,setBusy]=useState(''),[error,setError]=useState(''),[analysis,setAnalysis]=useState<Analysis>();
  const [suppliers,setSuppliers]=useState<Supplier[]>([]),[projects,setProjects]=useState<Project[]>([]);
  const [supplier,setSupplier]=useState(''),[project,setProject]=useState(''),[settings,setSettings]=useState<IntelligenceResponse>();
  const [loadingVersions,setLoadingVersions]=useState(false);
  const [family,setFamily]=useState(update?.familyId??''),[versions,setVersions]=useState<ContractTemplate[]>([]),[version,setVersion]=useState('');
  const [items,setItems]=useState<Suggestion[]>([]),[undo,setUndo]=useState<Suggestion[][]>([]),[redo,setRedo]=useState<Suggestion[][]>([]);
  const [active,setActive]=useState(-1),[replace,setReplace]=useState(false),[ack,setAck]=useState(false);
  const [step,setStep]=useState<'upload'|'review'|'preview'>('upload');
  const [saved,setSaved]=useState<TemplateDraft>(),[pdf,setPdf]=useState<Blob>(),[note,setNote]=useState('');
  const [previewSupplier,setPreviewSupplier]=useState(''),[previewProject,setPreviewProject]=useState('');
  const [discard,setDiscard]=useState(false);
  const requestId=useRef(crypto.randomUUID());
  const selectedVersion=versions.find(v=>v.id===version&&v.familyId===family);
  const doc=analysis?.input.snapshot;
  const previewBlob=pdf??(analysis?.input.snapshot.format==='pdf'?analysis.file:null);
  const [url,setUrl]=useState('');
  useEffect(()=>{if(!previewBlob){setUrl('');return;}const u=URL.createObjectURL(previewBlob);setUrl(u);return()=>URL.revokeObjectURL(u);},[previewBlob]);
  useEffect(()=>{
    void Promise.all([contractRequest<IntelligenceResponse>('/template-intelligence'),contractRequest<{suppliers:Supplier[]}>('/suppliers'),contractRequest<{projects:Project[]}>('/projects')])
      .then(([s,v,p])=>{setSettings(s);setAuto(s.settings.detect);setSuppliers(v.suppliers);setProjects(p.projects);}).catch(e=>setError(e.message));
  },[]);
  useEffect(()=>{
    let canceled=false;setVersions([]);setVersion('');setLoadingVersions(!!family);
    if(family)void contractsApi.templateVersions(family).then(r=>{if(!canceled){setVersions(r.templates);setVersion(r.templates[0]?.id??'');}}).catch(e=>{if(!canceled)setError(e.message);}).finally(()=>{if(!canceled)setLoadingVersions(false);});
    return()=>{canceled=true;};
  },[family]);
  const change=(next:Suggestion[])=>{setUndo([...undo,items].slice(-30));setRedo([]);setItems(next);setError('');setAck(false);};
  const patch=(index:number,next:Partial<Suggestion>)=>change(items.map((item,i)=>index===i?{...item,...next}:item));
  const supplierOptions=suppliers.map(s=>({value:s.id,label:s.supplierCode+' · '+s.companyName,search:[s.companyName]}));
  const projectOptions=projects.map(p=>({value:p.id,label:[p.projectCode,p.name].filter(Boolean).join(' · '),search:[p.name]}));
  const inspect=async()=>{
    if(!settings||loadingVersions)return;
    setError('');setBusy('Detecting fields on this device…');
    try{
      let original=file,kind=type;
      if(mode==='copy'){
        if(!selectedVersion)throw new Error('Choose a published version to duplicate.');
        const response=await fetch(contractsApi.templateVersionSource(selectedVersion.id));
        if(!response.ok)throw new Error('Could not read this published file.');
        original=new File([await response.blob()],selectedVersion.fileName,{type:'application/octet-stream'});kind=selectedVersion.documentType;setType(kind);
      }
      if(!original)throw new Error('Choose a document.');
      if(mode==='compare'&&(!other||![original,other].every(f=>/\.docx$/i.test(f.name))))throw new Error('Choose two Word documents.');
      if(update&&!original.name.toLowerCase().endsWith('.'+update.format))throw new Error('Use the same file format as the original template.');
      const input=await analyze(original,kind);
      const baseline=selectedVersion?.editorSnapshot;
      const prior=baseline?{...baseline,fields:selectedVersion!.fieldSchema}:undefined;
      if(prior&&mode!=='copy'&&settings.settings.inherit&&auto&&input.snapshot.format==='pdf'&&!input.snapshot.formInputs?.length&&prior.placements?.length&&JSON.stringify(prior.pages)===JSON.stringify(input.snapshot.pages)){
        input.snapshot.formInputs=prior.placements;
        input.snapshot.warnings=['These suggested positions come from the previous PDF. Confirm each one against the new layout.'];
      }
      if(mode==='copy'&&selectedVersion){
        input.snapshot.fields=selectedVersion.fieldSchema;
        if(input.snapshot.format==='pdf')input.snapshot.placements=baseline?.placements??[];
      }
      const comparison=mode==='compare'&&other?await analyze(other,kind):undefined;
      const compare=comparison?.snapshot;
      const result=mode==='copy'?{items:[],warnings:['All existing field definitions are copied. The original version stays unchanged.'],missing:[]}:
        detectFields({doc:input.snapshot,settings:{...settings.settings,detect:auto},suppliers,projects,type:kind,selectedSupplier:supplier,selectedProject:project,compare,prior});
      if(comparison&&input.checksum===comparison.checksum)result.warnings.push('Both documents are identical. No changes were found.');
      setAnalysis({input,file:original,prior:(settings.settings.inherit&&auto)||mode==='copy'?prior:undefined,initial:result.items,warnings:result.warnings,missing:result.missing});
      setItems(result.items);setUndo([]);setRedo([]);setActive(-1);setStep('review');setAck(false);setReplace(false);requestId.current=crypto.randomUUID();
    }catch(e){setError((e as Error).message);}finally{setBusy('');}
  };
  const review=useMemo(()=>{
    if(!doc)return;
    try{
      const mapped=applyReview(doc,items,type,analysis?.prior);
      return {mapped,remaining:settings?.settings.residual?remainingValues(mapped,items):[]};
    }catch(e){return {error:(e as Error).message};}
  },[doc,items,type,settings,analysis]);
  const preview=async(draft:TemplateDraft)=>{
    setBusy('Preparing PDF preview…');setError('');setPdf(undefined);
    try{
      const result=await templatePreview(draft.id,{expectedVersion:draft.version,...previewValues(draft.editorSnapshot,suppliers.find(s=>s.id===previewSupplier),projects.find(p=>p.id===previewProject))});
      setPdf(result);
    }catch(e){setError('Draft saved. '+(e as Error).message+' You can adjust fields in the editor.');}finally{setBusy('');}
  };
  const save=async()=>{
    if(!analysis||!review?.mapped||!settings||!doc)return;
    setBusy('Saving draft…');setError('');
    try{
      const mapped=review.mapped;
      const edits=Object.fromEntries((mapped.regions??[]).filter((r,i)=>r.text!==doc.regions?.[i].text).map(r=>[r.id,r.text]));
      const rules=new Map(settings.settings.dictionary.map(r=>[r.label.toLowerCase(),r]));
      for(const item of items)if(item.remember&&item.label&&item.source&&item.spots.some(p=>p.enabled))rules.set(item.label.toLowerCase(),{label:item.label,source:item.source});
      const nextSettings=parseIntelligence({...settings.settings,dictionary:[...rules.values()]});
      const checks=items.filter(i=>i.source||i.custom||i.prior).map(i=>i.spots[0]).filter(Boolean).map(({id,start,end})=>({id,start,end}));
      const payload={checks,checksum:analysis.input.checksum,edits,fields:mapped.fields,placements:mapped.placements,confirmReplace:replace};
      const result=await contractsApi.importTemplate(analysis.file,{requestId:requestId.current,name:name.trim(),documentType:type,review:payload,familyId:update?.familyId,expectedVersion:update?.version});
      setSaved(result.draft);setStep('preview');
      if(JSON.stringify(nextSettings.dictionary)!==JSON.stringify(settings.settings.dictionary)){
        try{await contractRequest('/template-intelligence',{revision:settings.revision,settings:nextSettings},'PUT');}
        catch{setNote('Draft saved. Dictionary changes could not be saved. Check Settings.');}
      }
      await preview(result.draft);
    }catch(e){setError((e as Error).message);}finally{setBusy('');}
  };
  const choose=(i:number,where:'text'|'card',pos=0)=>{
    setActive(i);
    document.getElementById('intel-'+where+'-'+i+'-'+pos)?.scrollIntoView({block:'nearest',behavior:'smooth'});
  };
  const selectText=()=>{
    const selection=window.getSelection();if(!selection?.rangeCount||!doc){setError('Select some editable text first.');return;}
    const range=selection.getRangeAt(0);
    const anchor=range.startContainer instanceof Element?range.startContainer:range.startContainer.parentElement;
    const p=anchor?.closest<HTMLElement>('[data-region]');
    if(!p||!p.contains(range.endContainer)||!selection.toString().trim()){setError('Select text within one editable paragraph or table cell first.');return;}
    const prefix=range.cloneRange();prefix.selectNodeContents(p);prefix.setEnd(range.startContainer,range.startOffset);
    const raw=range.toString(),value=raw.trim(),start=prefix.toString().length+raw.length-raw.trimStart().length,end=start+value.length;
    const r=doc.regions?.find(x=>x.id===p.dataset.region);
    if(value.length>500){setError('Select up to 500 characters.');return;}
    if(!r||r.readOnly||r.text.slice(start,end)!==value||[...r.text.matchAll(/\{[a-z0-9_]+\}/gi)].some(m=>m.index!<end&&m.index!+m[0].length>start)){setError('Choose unprotected text outside existing placeholders.');return;}
    const fresh=items.map(item=>({...item,spots:item.spots.filter(s=>s.id!==r.id||s.start>=end||s.end<=start)})).filter(item=>item.spots.length);
    if(fresh.length>=500){setError('Use the draft editor to add more fields.');return;}
    change([...fresh,{value,source:'',reason:'Manual selection',spots:[{id:r.id,start,end,enabled:true}],high:false}]);
    selection.removeAllRanges();requestAnimationFrame(()=>choose(fresh.length,'card'));
  };
  const positions=useMemo(()=>{
    const map=new Map<string,{start:number;end:number;i:number;j:number}[]>();
    items.forEach((item,i)=>item.spots.forEach((s,j)=>{const list=map.get(s.id)??[];list.push({...s,i,j});map.set(s.id,list);}));
    return map;
  },[items]);
  const close=()=>{if(busy)return;if(saved)void onSaved(saved,pdf,note);else if(step==='review'&&!discard)setDiscard(true);else onClose();};
  const count=items.reduce((n,item)=>n+item.spots.filter(s=>s.enabled).length,0);
  return <Modal title={update?'Update from file':'New template'} wide onClose={close}>
    <div className="dialog-body intel-wizard">
      <div className="intel-steps">{['Upload','Detect','Review','Preview'].map((label,i)=><span key={label} aria-current={(step==='preview'?3:step==='review'?2:busy?1:0)===i?'step':undefined}>{i+1} · {label}</span>)}</div>
      {discard&&<div className="notice amber">Discard this review? <button className="text-button" onClick={onClose}>Discard</button> <button className="text-button" onClick={()=>setDiscard(false)}>Keep editing</button></div>}
      {error&&<p role="alert" className="notice error">{error}</p>}
      {busy&&<p role="status" className="notice">{busy}</p>}
      {step==='upload'&&<div inert={!!busy} className="intel-upload">
        {!update&&<div className="intel-modes">{([['import','Import document',FileSearch],['compare','Compare documents',Files],['copy','Duplicate template',Copy]] as const).map(([key,label,Icon])=>
          <button key={key} aria-pressed={mode===key} onClick={()=>{setMode(key);setFamily('');setName('');setFile(null);setOther(null);setError('');}}><Icon size={18}/>{label}</button>)}</div>}
        <p>{mode==='compare'?'Use two Word documents with the same layout. Only document A becomes the template. B is used for comparison and is never saved.':mode==='copy'?'Choose a published version. Changes will belong to a separate template.':update?'Choose a revised file. You will review the matches before replacing the working draft.':'Upload a completed Word agreement or a blank PDF. Analysis runs locally. The original file stays with the saved draft.'}</p>
        <div className="field-grid">
          {mode==='copy'&&<label className="field">Source template<select value={family} onChange={e=>{setFamily(e.target.value);const d=drafts.find(d=>d.familyId===e.target.value);if(d){setName(d.name+' copy');setType(d.documentType);}}}><option value="">Select template</option>{drafts.map(d=><option key={d.id} value={d.familyId}>{d.name}</option>)}</select></label>}
          {(update||mode==='copy')&&<label className="field">Published version<select disabled={!versions.length} value={version} onChange={e=>setVersion(e.target.value)}>{!versions.length&&<option value="">No published version</option>}{versions.map(v=><option key={v.id} value={v.id}>{v.version} · {v.name}</option>)}</select></label>}
          {mode!=='copy'&&<label className="field">Document type<select disabled={!!update} value={type} onChange={e=>{setType(e.target.value as DocumentType);setFamily('');}}><option value="nda">NDA</option><option value="eoi">Expression of Interest</option></select></label>}
          <label className="field">Template name<input value={name} maxLength={160} onChange={e=>setName(e.target.value)}/></label>
        </div>
        {mode!=='copy'&&<>
          <div className={mode==='compare'?'field-grid':''}>
            <FilePicker file={file} caption={mode==='compare'?'Document A · template':'Choose DOCX or PDF'} onFile={f=>{setFile(f);if(!update)setFamily('');if(!name)setName(f.name.replace(/\.(docx|pdf)$/i,''));}} accept={mode==='compare'?'.docx':update?'.'+update.format:'.docx,.pdf'}/>
            {mode==='compare'&&<FilePicker file={other} onFile={setOther} caption="Document B · comparison" accept=".docx"/>}
          </div>
          {!update&&file&&auto&&settings?.settings.inherit&&<div className="field-grid">
            <label className="field">Reference template (optional)<select value={family} onChange={e=>setFamily(e.target.value)}>
              <option value="">No previous template</option>
              {drafts.filter(d=>d.documentType===type&&file.name.toLowerCase().endsWith('.'+d.format)).map(d=><option key={d.id} value={d.familyId}>{d.name}</option>)}
            </select></label>
            {family&&<label className="field">Reference version<select disabled={!versions.length} value={version} onChange={e=>setVersion(e.target.value)}>{!versions.length&&<option value="">No published version</option>}{versions.map(v=><option key={v.id} value={v.id}>{v.version}</option>)}</select></label>}
          </div>}
          {settings&&<label className="template-check"><input type="checkbox" checked={auto} onChange={e=>setAuto(e.target.checked)}/>Automatically detect variable fields</label>}
          {auto&&settings?.settings.database&&<div className="field-grid">
            <div className="field">Reference supplier (optional)<SearchableSelect label="Reference supplier" options={supplierOptions} value={supplier} onChange={setSupplier} placeholder="Match all suppliers"/></div>
            <div className="field">Reference project (optional)<SearchableSelect label="Reference project" options={projectOptions} value={project} onChange={setProject} placeholder="Match all projects"/></div>
          </div>}
        </>}
      </div>}
      {step==='review'&&analysis&&doc&&<div inert={!!busy}>
        <div className="intel-toolbar">
          <strong>{items.length} suggestions · {count} selected positions</strong>
          <button className="text-button" onClick={()=>change(items.map(x=>({...x,spots:x.spots.map(s=>({...s,enabled:x.high}))})))}>Select high confidence</button>
          <button className="text-button" onClick={()=>change(items.map(x=>({...x,spots:x.spots.map(s=>({...s,enabled:false}))})))}>Clear all</button>
          <button className="icon-button" aria-label="Undo" disabled={!undo.length} onClick={()=>{setItems(undo.at(-1)!);setUndo(undo.slice(0,-1));setRedo([...redo,items]);setAck(false);}}><Undo2 size={16}/></button>
          <button className="icon-button" aria-label="Redo" disabled={!redo.length} onClick={()=>{setItems(redo.at(-1)!);setRedo(redo.slice(0,-1));setUndo([...undo,items]);setAck(false);}}><Redo2 size={16}/></button>
          {doc.format==='docx'&&<button className="button secondary" onMouseDown={e=>e.preventDefault()} onClick={selectText}>Set selection as field</button>}
        </div>
        {analysis.missing.length>0&&<div className="notice amber">Check unmatched fields from the published version · {analysis.missing.join(', ')}</div>}
        {[...analysis.warnings,...doc.warnings??[]].length>0&&<details className="intel-report" open={!!analysis.warnings.length||doc.format==='pdf'}><summary>Import report · {[...analysis.warnings,...doc.warnings??[]].length}</summary>
          {[...analysis.warnings,...doc.warnings??[]].map((w,i)=><p key={i}>{w}</p>)}</details>}
        <div className="intel-review">
          {doc.format==='pdf'?<PdfPreview src={url} title="Original form" className="intel-pdf"/>:<div className="intel-text">
            <small>DOCUMENT TEXT · SELECT ANY EDITABLE PHRASE</small>
            {doc.regions?.map(r=>{
              const marks=positions.get(r.id)?.sort((a,b)=>a.start-b.start)??[];
              return r.text?<p key={r.id} data-region={r.id} className={r.readOnly?'locked':r.kind==='table-cell'?'cell':''}>
                {marks.map((m,k)=><span key={m.start}>{r.text.slice(k?marks[k-1].end:0,m.start)}<mark role="button" tabIndex={0}
                  className={(active===m.i?'focused ':'')+(items[m.i].reason==='Manual selection'?'manual':items[m.i].spots[m.j].enabled?'yes':'check')}
                  id={'intel-text-'+m.i+'-'+m.j} onClick={()=>choose(m.i,'card')} onKeyDown={e=>{if(e.key==='Enter')choose(m.i,'card');}}>{r.text.slice(m.start,m.end)}</mark></span>)}
                {r.text.slice(marks.at(-1)?.end??0)}</p>:null;
            })}
          </div>}
          <div className="intel-cards">
            {doc.fields.length>0&&<details><summary>{doc.fields.length} existing fields retained</summary><p>{doc.fields.map(f=>f.label).join(', ')}</p></details>}
            {!items.length&&<p>{doc.format==='docx'?'No additional suggestions. Select a phrase in the document to map it or continue to the editor.':'Use the position editor after saving to add or adjust fields.'}</p>}
            {items.map((x,i)=>{
              const selected=x.spots.some(s=>s.enabled);
              const toggle=(enabled:boolean)=>x.spots.map(s=>({...s,enabled}));
              return <article key={i} className={active===i?'active':''} id={'intel-card-'+i+'-0'}>
                <div className="intel-value"><input type="checkbox" aria-label={'Replace '+x.value} checked={selected} ref={el=>{if(el)el.indeterminate=selected&&!x.spots.every(s=>s.enabled);}} onChange={e=>patch(i,{spots:toggle(e.target.checked)})}/>
                  <button onClick={()=>choose(i,'text')}>{x.value}</button></div>
                <small>{x.high?'High confidence':'Review'} · {x.reason}</small>
                <select aria-label={'Source for '+x.value} value={x.custom!==undefined?'custom':x.source|| (x.prior?'prior':'')} onChange={e=>{
                  const key=e.target.value;
                  patch(i,{source:key==='custom'||key==='prior'?'':key,custom:key==='custom'?'':undefined,spots:selected&&key?x.spots:toggle(!!key),remember:false});
                }}>
                  <option value="">Choose a field</option>
                  {x.prior&&!x.prior.source&&<option value="prior">{x.prior.label} (inherited)</option>}
                  {x.source&&!Object.hasOwn(sourceNames,x.source)&&<option value={x.source}>{x.prior?.label||x.source}</option>}
                  {Object.entries(sourceNames).map(([key,label])=><option key={key} value={key}>{label}</option>)}
                  <option value="custom">+ Custom field</option>
                </select>
                {x.custom!==undefined&&<input aria-label="Custom field name" placeholder="Custom field name" value={x.custom} onChange={e=>patch(i,{custom:e.target.value})}/>}
                {x.label&&/^[\p{L}][\p{L}\p{N} ._()&/'-]{0,79}$/u.test(x.label)&&selected&&Object.hasOwn(sourceNames,x.source)&&settings?.settings.memory&&<label className="template-check"><input type="checkbox" checked={!!x.remember} onChange={e=>patch(i,{remember:e.target.checked})}/>Remember “{x.label}”</label>}
                {x.spots.length>1&&<details><summary>{x.spots.filter(s=>s.enabled).length} of {x.spots.length} occurrences selected</summary>
                  {x.spots.map((s,j)=><div className="intel-value" key={j}><input type="checkbox" checked={s.enabled} aria-label={'Occurrence '+(j+1)} onChange={e=>patch(i,{spots:x.spots.map((p,k)=>j===k?{...p,enabled:e.target.checked}:p)})}/>
                    <button onClick={()=>choose(i,'text',j)}>{doc.format==='pdf'?'Page '+doc.formInputs?.[Number(s.id.slice(4))].page:'Paragraph '+((doc.regions?.findIndex(r=>r.id===s.id)??0)+1)}</button></div>)}
                </details>}
              </article>;
            })}
          </div>
        </div>
        {review?.error&&<p className="notice amber">{review.error}</p>}
        {!!review?.remaining?.length&&<label className="notice amber"><input type="checkbox" checked={ack} onChange={e=>setAck(e.target.checked)}/>Verify original text left in the draft · {review.remaining.slice(0,6).join(' · ')}{review.remaining.length>6?' and '+(review.remaining.length-6)+' more':''}</label>}
        {update&&<label className="template-check"><input type="checkbox" checked={replace} onChange={e=>setReplace(e.target.checked)}/>Replace working draft revision {update.version}, including unpublished changes. All published versions and generated files are kept.</label>}
      </div>}
      {step==='preview'&&saved&&<div className="intel-upload">
        <p><Check size={15}/> Draft saved · {saved.editorSnapshot.fields.length} fields. Verify all pages and check for leftover client details before publishing.</p>
        {note&&<p className="notice amber">{note}</p>}
        <div className="field-grid">
          <div className="field">Preview supplier<SearchableSelect disabled={!!busy} label="Preview supplier" options={supplierOptions} value={previewSupplier} onChange={id=>{setPreviewSupplier(id);setPdf(undefined);}} placeholder="Sample supplier"/></div>
          <div className="field">Preview project<SearchableSelect disabled={!!busy} label="Preview project" options={projectOptions} value={previewProject} onChange={id=>{setPreviewProject(id);setPdf(undefined);}} placeholder="Sample project"/></div>
        </div>
        <div className="template-actions"><button className="text-button" disabled={!!busy} onClick={()=>void preview(saved)}>Refresh preview</button>
          {pdf&&url&&<a className="text-button" href={url} download="template-preview.pdf">Download sample</a>}</div>
        {pdf&&url&&<PdfPreview src={url} title="Review template PDF" className="intel-pdf"/>}
      </div>}
    </div>
    <div className="dialog-actions">
      {step==='upload'?<><button className="button secondary" disabled={!!busy} onClick={close}>Cancel</button>
        <button className="button primary" disabled={!!busy||loadingVersions||!name.trim()||!settings||(mode==='copy'?!selectedVersion:!file)||(mode==='compare'&&!other)} onClick={()=>void inspect()}>Review fields →</button></>:
        step==='review'?<><button className="button secondary" disabled={!!busy} onClick={()=>{setStep('upload');setDiscard(false);setAnalysis(undefined);setError('');}}>Back to upload</button>
        <button className="button primary" disabled={!!busy||!review?.mapped||!!update&&!replace||!!review?.remaining?.length&&!ack} onClick={()=>void save()}>Save draft & preview</button></>:
        <button className="button primary" disabled={!!busy} onClick={close}>Continue to editor</button>}
    </div>
  </Modal>;
}
