import type {NdaRecord} from './core.js';
import type {WorkspaceIndex,Project,IndexedDocument} from './supplier-types.js';

export type EntityKind='supplier'|'project'|'document'|'agreement';
export type Target={kind:EntityKind;id:string;focusSupplierId?:string};
export type ChecklistRow={
  supplier:WorkspaceIndex['suppliers'][number];
  project:Project;
  nda:IndexedDocument[];
  eoi:IndexedDocument[];
  completed:number;
};
const stageRank={signed:0,'signed-missing-file':1,'awaiting-confirmation':2,'awaiting-copy':3,'pdf-incomplete':4,draft:5};
export const stageText={signed:'Signed','signed-missing-file':'Signed · file missing','awaiting-confirmation':'Confirm signed','awaiting-copy':'Awaiting signature','pdf-incomplete':'PDF incomplete',draft:'Draft'};
const signed=(doc?:IndexedDocument)=>doc?.stage==='signed'||doc?.stage==='signed-missing-file';
export function checklist(data:WorkspaceIndex){
  const projects=new Map(data.projects.map(p=>[p.id,p]));
  const suppliers=new Map(data.suppliers.map(s=>[s.id,s]));
  const groups=new Map<string,ChecklistRow>();
  function pair(projectId:string,supplierId:string){
    const key=projectId+'/'+supplierId;
    const project=projects.get(projectId),supplier=suppliers.get(supplierId);
    if(!project||!supplier)return;
    if(!groups.has(key))groups.set(key,{project,supplier,nda:[],eoi:[],completed:0});
    return groups.get(key)!;
  }
  for(const m of data.members)pair(m.projectId,m.supplierId);
  for(const doc of data.documents){
    if(doc.projectId&&doc.supplierId)pair(doc.projectId,doc.supplierId)?.[doc.documentType].push(doc);
  }
  const rows=Array.from(groups.values());
  for(const row of rows){
    for(const docs of [row.nda,row.eoi]){
      docs.sort((a,b)=>stageRank[a.stage]-stageRank[b.stage]||b.updatedAt.localeCompare(a.updatedAt));
      if(signed(docs[0]))row.completed++;
    }
  }
  return rows.sort((a,b)=>a.project.status.localeCompare(b.project.status)||a.project.name.localeCompare(b.project.name)||a.supplier.companyName.localeCompare(b.supplier.companyName));
}
export function completion(rows:ChecklistRow[]){
  const total=rows.length*2,done=rows.reduce((n,row)=>n+row.completed,0);
  return {total,done,percent:total?Math.floor(done*100/total):null};
}

export type SearchResult=Target & {title:string;detail:string;terms:string[]};
const normalize=(text:string)=>text.normalize('NFKC').toLowerCase().trim();
export function searchEntries(data:WorkspaceIndex,records:NdaRecord[]):SearchResult[]{
  const suppliers=new Map(data.suppliers.map(s=>[s.id,s]));
  const projects=new Map(data.projects.map(p=>[p.id,p]));
  const entries:SearchResult[]=[];
  const add=(kind:EntityKind,id:string,title:string,tags:(string|undefined|null)[],ids:string[])=>{
    const detail=tags.filter(Boolean).join(' · ');
    entries.push({kind,id,title,detail,terms:[...ids,title,...tags].filter((s):s is string=>!!s).map(normalize)});
  };
  for(const s of data.suppliers)add('supplier',s.id,s.companyName,[s.supplierCode],[s.supplierCode]);
  for(const p of data.projects)add('project',p.id,p.name,[p.projectCode,p.status==='archived'?'Archived':'Active'],[p.projectCode??'']);
  for(const d of data.documents){
    const project=projects.get(d.projectId??''),supplier=suppliers.get(d.supplierId??'');
    add('document',d.id,d.recipient||'Unnamed draft',[d.reference,d.documentType.toUpperCase(),stageText[d.stage],supplier?.supplierCode,project?.name],
      [d.reference,project?.projectCode??'',supplier?.companyName??'']);
  }
  for(const r of records)add('agreement',r.id,String(r.fields.Recipient||'Unnamed agreement'),
    [r.reference,r.supplierCode,String(r.fields.Status||''),String(r.fields.PIC||'')],[r.reference??'',String(r.fields['No.']??'')]);
  return entries;
}
export function searchWorkspace(entries:SearchResult[],query:string){
  const q=normalize(query),parts=q.split(/\s+/);
  return entries.map((entry,i)=>{
    const terms=entry.terms;
    const rank=!q?0:terms[0]===q||normalize(entry.title)===q?0:terms.some(t=>t.startsWith(q))?1:
      parts.every(p=>terms.some(t=>t.includes(p)))?2:3;
    return {entry,rank,i};
  }).filter(x=>x.rank<3).sort((a,b)=>a.rank-b.rank||a.i-b.i).map(x=>x.entry);
}
