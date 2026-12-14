import {useEffect,useMemo,useRef,useState} from 'react';
import {Building2,Files,FolderOpen,FileCheck2,Search} from 'lucide-react';
import type {NdaRecord} from './core';
import {Modal} from './components';
import {suppliersApi} from './suppliers-api';
import type {WorkspaceIndex} from './supplier-types';
import {searchEntries,searchWorkspace,type EntityKind,type Target} from './workspace-index';

const icons={supplier:Building2,document:Files,project:FolderOpen,agreement:FileCheck2};
export function GlobalSearch({records,onOpen,onClose}:{records:NdaRecord[];onOpen:(target:Target)=>void;onClose:()=>void}){
  const [data,setData]=useState<WorkspaceIndex>();
  const [error,setError]=useState('');
  const [query,setQuery]=useState('');
  const [kind,setKind]=useState<EntityKind|'all'>('all');
  const [active,setActive]=useState(0);
  const [limit,setLimit]=useState(40);
  const field=useRef<HTMLInputElement>(null);
  useEffect(()=>{
    let live=true;
    const focus=requestAnimationFrame(()=>field.current?.focus());
    void suppliersApi.workspace().then(value=>{if(live)setData(value);}).catch(e=>{if(live)setError(e.message);});
    return()=>{live=false;cancelAnimationFrame(focus);};
  },[]);
  const entries=useMemo(()=>data?searchEntries(data,records):[],[data,records]);
  const results=useMemo(()=>searchWorkspace(entries,query).filter(r=>kind==='all'||r.kind===kind),[entries,query,kind]);
  const visible=results.slice(0,limit);
  useEffect(()=>{document.getElementById('lookup-'+active)?.scrollIntoView({block:'nearest'});},[active,limit]);
  return <Modal title="Search workspace" onClose={onClose}>
    <div className="lookup-body">
      <div className="lookup-input"><Search size={18}/><input ref={field} autoFocus type="search" value={query}
        role="combobox" aria-label="Search workspace" aria-autocomplete="list" aria-controls="lookup-results" aria-expanded="true"
        aria-activedescendant={visible[active]?'lookup-'+active:undefined} placeholder="Name, supplier ID, project code, DOC or AGR…"
        onChange={e=>{setQuery(e.target.value);setActive(0);setLimit(40);}}
        onKeyDown={e=>{
          if(e.nativeEvent.isComposing)return;
          if(e.key==='Escape'){e.preventDefault();onClose();return;}
          if(e.key==='Enter'&&visible[active]){e.preventDefault();onOpen(visible[active]);}
          if((e.key==='ArrowDown'||e.key==='ArrowUp')&&results.length){
            e.preventDefault();
            const next=Math.min(results.length-1,Math.max(0,active+(e.key==='ArrowDown'?1:-1)));
            if(next>=limit)setLimit(limit+40);
            setActive(next);
          }
        }}/></div>
      <div className="project-tabs">{(['all','supplier','project','document','agreement'] as const).map(k=>
        <button key={k} aria-pressed={kind===k} onClick={()=>{setKind(k);setActive(0);setLimit(40);field.current?.focus();}}>{k==='all'?'All':k+'s'}</button>)}</div>
      {error?<p role="alert" className="error-text">{error}</p>:<p role="status">{!data?'Searching…':results.length?results.length+' results':'No matches. Try a shorter name or ID.'}</p>}
      <div className="lookup-results" role="listbox" id="lookup-results" aria-label="Results">
        {visible.map((entry,i)=>{
          const Icon=icons[entry.kind];
          return <button key={entry.kind+entry.id} role="option" type="button" tabIndex={-1} id={'lookup-'+i} aria-selected={i===active}
            onClick={()=>onOpen(entry)}>
            <Icon size={17}/><span><strong>{entry.title}</strong><small>{entry.detail}</small></span>
            <span className="lookup-kind">{entry.kind}</span>
          </button>;
        })}
      </div>
      {results.length>limit&&<button className="text-button" onClick={()=>setLimit(limit+40)}>Show more results</button>}
      <p className="lookup-help">↑ ↓ Select &nbsp; · &nbsp; Enter Open &nbsp; · &nbsp; Esc Close</p>
    </div>
  </Modal>;
}
