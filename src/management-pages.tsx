import {useEffect,useMemo,useState} from 'react';
import {ArrowUpRight,CalendarCheck2,FileDown,FileSpreadsheet,RefreshCw} from 'lucide-react';
import {dateLabel,type NdaRecord} from './core';
import {Empty,SearchBox} from './components';
import {suppliersApi} from './suppliers-api';
import type {WorkspaceIndex} from './supplier-types';
import {type Target} from './workspace-index';
import {actionItems,allFilters,categories,managementReport,type Category,type Task} from './management';
import {SearchableSelect} from './searchable-select';
import {desktop} from './desktop';
import {downloadReport,reportWorkbook} from './report-export';

export function useManagement(page:string,today:string,records:NdaRecord[]){
  const [index,setIndex]=useState<WorkspaceIndex>();
  const [error,setError]=useState('');
  const [revision,setRevision]=useState(0);
  const refresh=()=>setRevision(n=>n+1);
  useEffect(()=>{
    if(!['overview','actions','reports'].includes(page)){setIndex(undefined);return;}
    let live=true;
    suppliersApi.workspace().then(value=>{if(live){setIndex(value);setError('');}})
      .catch(e=>{if(live){setIndex(undefined);setError(e.message||'Workspace unavailable');}});
    const timer=setInterval(()=>{if(!document.hidden)refresh();},60000);
    return()=>{live=false;clearInterval(timer);};
  },[revision,page,today,records]);
  const tasks=useMemo(()=>index?actionItems(index,records,today):[],[index,records,today]);
  return {index,error,refresh,tasks};
}

const keys=Object.keys(categories) as Category[];
export function ActionCenter({tasks,open,today}:{tasks:Task[];open:(t:Target)=>void;today:string}){
  const [group,choose]=useState<Category|'all'>('all');
  const [query,search]=useState('');
  const shown=tasks.filter(t=>(group==='all'?t.category!=='planned':group===t.category)&&
    [t.context,t.title,t.detail,categories[t.category]].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="action-center">
    <nav aria-label="Action categories">
      {(['all',...keys] as const).map(key=><button key={key} aria-pressed={group===key} onClick={()=>{choose(key);search('');}}>
        <span>{key==='all'?'Needs attention':categories[key]}</span>
        <b>{tasks.filter(t=>key==='all'?t.category!=='planned':t.category===key).length}</b>
      </button>)}
    </nav>
    <section className="panel task-list">
      <header><h2>{group==='all'?'Needs attention':categories[group]} · {shown.length}</h2>
        <SearchBox value={query} onChange={search} placeholder="Find a name or reference…"/></header>
      {!shown.length?<Empty title={query?'No matches':'Nothing pending here'}>{query?'Try another name or reference.':'Select a different category to review other work.'}</Empty>:
      shown.map(t=><button className="task-row" key={[t.category,t.target.id,t.context].join('/')} onClick={()=>open(t.target)}>
        <span><small>{t.context}</small><strong>{t.title}</strong></span>
        <span><small>{categories[t.category]}</small><span className={t.when&&t.when<=today?'due':''}>
          {t.when?(t.when===today?'Today':dateLabel(t.when))+' · ':''}{t.detail}</span></span>
        <span>{t.action} <ArrowUpRight size={15}/></span>
      </button>)}
      <footer><CalendarCheck2 size={16}/> A document can also appear in an incomplete project checklist. Upcoming follow-ups are shown separately.</footer>
    </section>
  </div>;
}

const unique=(values:unknown[])=>Array.from(new Set(values.filter((v):v is string=>typeof v==='string'&&!!v))).sort((a,b)=>a.localeCompare(b));
export function Reports({index,records,today,disabled}:{index:WorkspaceIndex;records:NdaRecord[];today:string;disabled:boolean}){
  const [filter,set]=useState(allFilters);
  const [working,setWorking]=useState(false);
  const [error,setError]=useState('');
  const {project,supplier}=filter;
  if((project&&!index.projects.some(p=>p.id===project))||(supplier&&!index.suppliers.some(s=>s.id===supplier))){
    return <div className="notice error">A selected project or supplier is unavailable. <button className="text-button" onClick={()=>set(allFilters)}>Reset filters</button></div>;
  }
  const report=managementReport(index,records,today,filter);
  const exportFile=async(type:'xlsx'|'pdf')=>{
    if(working||disabled)return;
    setWorking(true);setError('');
    try{
      if(type==='xlsx')downloadReport(await reportWorkbook(report),today,type);
      else {
        await document.fonts.ready;
        await document.querySelector<HTMLImageElement>('.management-sheet img')?.decode();
        if(desktop?.reportPdf)downloadReport(await desktop.reportPdf(),today,type);
        else window.print();
      }
    }catch(e){setError(e instanceof Error?e.message:'Could not export report.');}
    finally{setWorking(false);}
  };
  return <>
    <div className="report-tools">
      <div className="report-filters">
        <div>Project<SearchableSelect disabled={working} label="Project" placeholder="All projects" value={project}
          options={index.projects.map(p=>({value:p.id,label:[p.projectCode,p.name].filter(Boolean).join(' · '),search:[p.name]}))}
          onChange={project=>set({...filter,project})}/></div>
        <div>Supplier<SearchableSelect disabled={working} label="Supplier" placeholder="All suppliers" value={supplier}
          options={index.suppliers.map(s=>({value:s.id,label:s.supplierCode+' · '+s.companyName,search:[s.companyName]}))}
          onChange={supplier=>set({...filter,supplier})}/></div>
        {(['department','pic'] as const).map(key=>{
          const label=key==='department'?'Department':'PIC';
          const values=unique([...index.documents.map(d=>d[key]),...records.map(r=>r.fields[label])]);
          return <label key={key}>{label}<select disabled={working} value={filter[key]} onChange={e=>set({...filter,[key]:e.target.value})}>
            <option value="">All {label==='PIC'?'PICs':'departments'}</option>
            {values.map(v=><option key={v}>{v}</option>)}
          </select></label>;
        })}
      </div>
      <div className="report-buttons">
        <button className="text-button" disabled={working} onClick={()=>set(allFilters)}><RefreshCw size={14}/>Reset filters</button>
        <button className="button secondary" disabled={working||disabled} onClick={()=>void exportFile('xlsx')}><FileSpreadsheet size={16}/>Export Excel</button>
        <button className="button primary" disabled={working||disabled} onClick={()=>void exportFile('pdf')}><FileDown size={16}/>{desktop?.reportPdf?'Export PDF':'Print / Save PDF'}</button>
      </div>
      {error&&<p className="notice error" role="alert">{error}</p>}
    </div>
    <article className="management-sheet">
      <header><img src="/ffm-logo.png" alt="FFM"/><div><h2>Management report</h2><p>As of {dateLabel(today)} · Malaysia</p></div></header>
      <p>{report.scope}</p>
      <div className="report-metrics">{report.metrics.map(m=><div key={m.label}>{m.label}<strong>{m.value}</strong><small>{m.detail}</small></div>)}</div>
      {report.sections.map(s=><section key={s.title}>
        <h3>{s.title} <small>({s.rows.length})</small></h3>
        {!s.rows.length?<p>No matching records.</p>:<div className="report-scroll"><table>
          <thead><tr>{s.columns.map(c=><th key={c}>{c}</th>)}</tr></thead>
          <tbody>{s.rows.map((row,i)=><tr key={i}>{row.map((v,j)=><td key={j} data-label={s.columns[j]}>{v}</td>)}</tr>)}</tbody>
        </table></div>}
      </section>)}
      <footer>{report.footnote}</footer>
    </article>
  </>;
}
