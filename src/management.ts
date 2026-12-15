import {dateLabel,derive,type NdaRecord} from './core.js';
import {checklist,stageText,type Target} from './workspace-index.js';
import type {WorkspaceIndex,IndexedDocument} from './supplier-types.js';

const day=86400000;
export const daysBetween=(from:string,to:string)=>Math.round((Date.parse(to)-Date.parse(from))/day);
export const plusWeek=(from:string)=>new Date(Date.parse(from)+7*day).toISOString().slice(0,10);
export const categories={
  expired:'Expired agreements',follow:'Follow-ups due',confirm:'Confirm signatures',
  expiring:'Expiring in 30 days',missing:'Missing signed PDFs',incomplete:'Incomplete checklists',
  planned:'Upcoming follow-ups',
};
export type Category=keyof typeof categories;
export interface Task{
  category:Category;title:string;context:string;detail:string;when:string;target:Target;action:string;
}
function deadlines(records:NdaRecord[],today:string){
  return records.filter(r=>r.fields.Status==='Pending').map(r=>({r,...derive(r,today)}))
    .filter(item=>item.remainingDays!==null&&item.remainingDays<=30)
    .sort((a,b)=>a.remainingDays!-b.remainingDays!);
}
export function actionItems(data:WorkspaceIndex,records:NdaRecord[],today:string){
  const tasks:Task[]=[];
  const projects=new Map(data.projects.map(p=>[p.id,p.name]));
  for(const {r,expiryDate,remainingDays:n} of deadlines(records,today)){
    tasks.push({category:n!<0?'expired':'expiring',title:String(r.fields.Recipient||'Unnamed agreement'),
      context:[r.reference,r.fields.PIC,r.fields.Department].filter(Boolean).join(' · '),when:expiryDate!,
      detail:n!<0?Math.abs(n!)+' days overdue':n===0?'Expires today':n+' days left',
      target:{kind:'agreement',id:r.id},action:'Review agreement'});
  }
  for(const doc of data.documents){
    const base={title:doc.recipient||'Unnamed document',context:[doc.reference,doc.documentType.toUpperCase(),projects.get(doc.projectId??''),doc.pic].filter(Boolean).join(' · '),
      target:{kind:'document' as const,id:doc.id},when:''};
    if(doc.stage==='signed-missing-file')tasks.push({...base,category:'missing',detail:'Signed without a PDF',action:'View document'});
    else if(doc.stage==='awaiting-confirmation')tasks.push({...base,category:'confirm',detail:'PDF received',action:'Review PDF'});
    else if(doc.stage!=='signed'&&doc.dispatch?.dueOn){
      const {dueOn,sentOn,ordinal}=doc.dispatch;
      tasks.push({...base,category:dueOn<=today?'follow':'planned',when:dueOn,
        detail:'v'+ordinal+' · waiting '+daysBetween(sentOn,today)+(daysBetween(sentOn,today)===1?' day':' days'),action:'Follow up'});
    }
  }
  for(const row of checklist(data)){
    if(row.project.status==='archived'||row.completed===2)continue;
    const outstanding=(['nda','eoi'] as const).filter(t=>!row[t][0]?.stage.startsWith('signed'));
    tasks.push({category:'incomplete',title:row.supplier.companyName,context:row.supplier.supplierCode+' · '+row.project.name,
      detail:outstanding.map(t=>t.toUpperCase()).join(' + ')+' outstanding',when:'',
      target:{kind:'project',id:row.project.id,focusSupplierId:row.supplier.id},action:'Open checklist'});
  }
  return tasks.sort((a,b)=>(a.when||'9999').localeCompare(b.when||'9999')||a.title.localeCompare(b.title));
}

export const allFilters={project:'',supplier:'',pic:'',department:''};
export type Filters=typeof allFilters;
export type Section={title:string;columns:string[];rows:(string|number)[][]};
export function managementReport(data:WorkspaceIndex,records:NdaRecord[],today:string,filter:Filters){
  const projects=new Map(data.projects.map(p=>[p.id,[p.projectCode,p.name,p.status==='archived'?'(archived)':''].filter(Boolean).join(' ')]));
  const suppliers=new Map(data.suppliers.map(s=>[s.id,s.supplierCode+' · '+s.companyName]));
  const linked=new Map<string,Set<string>>();
  for(const d of data.documents){
    if(!d.linkedNdaId||!d.projectId)continue;
    if(!linked.has(d.linkedNdaId))linked.set(d.linkedNdaId,new Set());
    linked.get(d.linkedNdaId)!.add(d.projectId);
  }
  const matches=(pic:unknown,department:unknown)=>
    (!filter.pic||filter.pic===pic)&&(!filter.department||filter.department===department);
  const selected=records.filter(r=>(!filter.supplier||filter.supplier===r.supplierId)&&
    (!filter.project||linked.get(r.id)?.has(filter.project))&&matches(r.fields.PIC,r.fields.Department));
  const byId=new Set(selected.map(r=>r.id));
  const inScope=(d:IndexedDocument)=>matches(d.pic,d.department)||!!d.linkedNdaId&&byId.has(d.linkedNdaId);
  const rows=checklist(data).filter(row=>(!filter.project||filter.project===row.project.id)&&(!filter.supplier||filter.supplier===row.supplier.id)
    &&(!filter.pic&&!filter.department||row.nda.some(inScope)||row.eoi.some(inScope)));
  const signed=(doc?:IndexedDocument)=>!!doc?.stage.startsWith('signed');
  const describe=(doc?:IndexedDocument)=>doc?doc.reference+' · '+stageText[doc.stage]:'Not created';
  const counts=(['nda','eoi'] as const).map(type=>rows.filter(row=>signed(row[type][0])).length);
  const expiry=deadlines(selected,today);
  const overdue=expiry.filter(item=>item.remainingDays!<0).length;
  const metrics=[
    ...counts.map((count,i)=>({label:(i?'EOI':'NDA')+' signed',value:rows.length?Math.floor(100*count/rows.length)+'%':'—',detail:count+' of '+rows.length})),
    {label:'Expired',value:String(overdue),detail:'Pending agreements'},
    {label:'Expiring in 30 days',value:String(expiry.length-overdue),detail:'Including today'},
  ];
  const sections:Section[]=[
    {title:'Supplier signing status',columns:['Project','Supplier','NDA','EOI','Signed'],rows:rows.map(row=>[
      projects.get(row.project.id)!,suppliers.get(row.supplier.id)!,describe(row.nda[0]),describe(row.eoi[0]),row.completed+' / 2'])},
    {title:'Expired and upcoming agreements',columns:['Reference','Recipient','Project','PIC / Department','Expires','Days left'],rows:expiry.map(({r,expiryDate,remainingDays})=>[
      r.reference??'—',String(r.fields.Recipient||'—'),Array.from(linked.get(r.id)??[]).map(id=>projects.get(id)).join(', ')||'—',
      [r.fields.PIC,r.fields.Department].filter(Boolean).join(' · ')||'—',dateLabel(expiryDate),remainingDays!])},
    {title:'Awaiting signed copies',columns:['Document','Supplier / recipient','Project','Sent','Days waiting','Follow-up'],rows:data.documents
      .filter(d=>d.dispatch&&inScope(d)&&(!filter.project||d.projectId===filter.project)&&(!filter.supplier||d.supplierId===filter.supplier))
      .sort((a,b)=>a.dispatch!.sentOn.localeCompare(b.dispatch!.sentOn))
      .map(d=>[d.reference+' · '+d.documentType.toUpperCase()+' v'+d.dispatch!.ordinal,d.recipient,projects.get(d.projectId??'')||'—',
        dateLabel(d.dispatch!.sentOn),daysBetween(d.dispatch!.sentOn,today),dateLabel(d.dispatch!.dueOn)])},
  ];
  const scope=[projects.get(filter.project)||'All projects',suppliers.get(filter.supplier)||'All suppliers',filter.department||'All departments',filter.pic||'All PICs'].join('  /  ');
  return {today,scope,metrics,sections,footnote:'Signing rates count each supplier once per project, including archived projects. Owner filters select whole checklists with a matching document or linked agreement. Expiry uses pending agreements with valid dates. Project filters require a linked document.'};
}
export type Report=ReturnType<typeof managementReport>;
