import {useEffect,useState} from 'react';
import {contractRequest} from './contracts-api';
import {switches,parseIntelligence,sourceNames,type IntelligenceResponse,type IntelligenceSettings} from './intelligence-settings';
import {fixedValues} from './template-detection';
import './intelligence.css';

export function IntelligenceSettingsPanel({onDirty}:{onDirty:(dirty:boolean)=>void}){
  const [saved,setSaved]=useState<IntelligenceResponse>();
  const [form,setForm]=useState<IntelligenceSettings>();
  const [status,setStatus]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const dirty=!!form&&JSON.stringify(saved?.settings)!==JSON.stringify(form);
  useEffect(()=>{onDirty(dirty);return()=>onDirty(false);},[dirty,onDirty]);
  const load=async(save=false)=>{
    setBusy(true);setError('');setStatus('');
    try{
      const r=await contractRequest<IntelligenceResponse>('/template-intelligence',save?{revision:saved?.revision,settings:parseIntelligence(form&&{...form,protected:form.protected.filter(s=>s.trim())})}:undefined,save?'PUT':'GET');
      setSaved(r);setForm(r.settings);setStatus(save?'Template preferences saved.':'');
    }catch(e){setError((e as Error).message);}finally{setBusy(false);}
  };
  useEffect(()=>{void load();},[]);
  return <section className="panel settings-panel intel-settings">
    <div className="panel-heading"><div><h2>Template intelligence</h2><p>Import suggestions are made locally. Published templates stay unchanged.</p></div><span className="badge green">On this device</span></div>
    {error&&<p role="alert" className="notice error">{error}</p>}{status&&<p role="status" className="notice">{status}</p>}
    {form&&<div inert={busy}>
      {(Object.keys(switches) as (keyof typeof switches)[]).map(k=><label className="template-check" key={k}><input type="checkbox" checked={form[k]} onChange={()=>{setForm({...form,[k]:!form[k]});setStatus('');}}/>{switches[k]}</label>)}
      <h3>Company protection</h3>
      <details><summary>Built-in FFM details</summary><ul>{[...new Set(fixedValues)].map(v=><li key={v}>{v}</li>)}</ul></details>
      <label className="field">Additional fixed text, one entry per line<textarea rows={3} value={form.protected.join('\n')} onChange={e=>setForm({...form,protected:e.target.value?e.target.value.split('\n'):[]})} onBlur={()=>setForm({...form,protected:form.protected.filter(s=>s.trim())})}/></label>
      <h3>Field dictionary</h3><p>Save a label such as “Counterparty”. Do not enter an actual client name.</p>
      {form.dictionary.map(({label,source},i)=><div className="intel-rule" key={i}>
        <input aria-label="Document label" placeholder="Label" value={label} maxLength={80} onChange={e=>setForm({...form,dictionary:form.dictionary.map((r,j)=>j===i?{...r,label:e.target.value}:r)})}/>
        <select aria-label="Data source" value={source} onChange={e=>setForm({...form,dictionary:form.dictionary.map((r,j)=>j===i?{...r,source:e.target.value}:r)})}>{Object.entries(sourceNames).map(([key,name])=><option key={key} value={key}>{name}</option>)}</select>
        <button className="text-button danger" onClick={()=>setForm({...form,dictionary:form.dictionary.filter((_,j)=>j!==i)})}>Remove</button>
      </div>)}
      <button className="text-button" onClick={()=>setForm({...form,dictionary:[...form.dictionary,{label:'',source:'recipient_name'}]})}>+ Add label</button>
    </div>}
    <div className="template-actions"><button className="button secondary" disabled={busy} onClick={()=>void load()}>Reload saved settings</button>
      <button className="button primary" disabled={busy||!dirty} onClick={()=>void load(true)}>Save preferences</button></div>
  </section>;
}
