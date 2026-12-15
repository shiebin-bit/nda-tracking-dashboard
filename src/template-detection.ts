import {createFfmContractDefaults,templateData} from './contract-core';
import type {DocumentType,TemplateEditorSnapshot as Snapshot,TemplateFieldDefinition as Field,TemplateRegion} from './contract-types';
import type {Supplier,Project} from './supplier-types';
import {sourceNames,type IntelligenceSettings} from './intelligence-settings';
import {newTemplateField} from './template-mapping';

export type Spot={id:string;start:number;end:number;enabled:boolean};
export type Suggestion={value:string;reason:string;source:string;high:boolean;spots:Spot[];label?:string;remember?:boolean;prior?:Field;custom?:string};
export type Detection={items:Suggestion[];warnings:string[];missing:string[]};
export type DetectionInput={doc:Snapshot;type:DocumentType;settings:IntelligenceSettings;suppliers:Supplier[];projects:Project[];
  prior?:Snapshot;compare?:Snapshot;selectedSupplier?:string;selectedProject?:string};
const tag=/\{([a-z][a-z0-9_]{0,63})\}/gi;
const clean=(s:string)=>s.trim().replace(/\s+/g,' ').toLowerCase();
const company=/\b(?:sdn\.?\s*bhd\.?|berhad|limited|ltd\.?|inc\.?|llc|plc|corp(?:oration)?\.?)$/i;
const date=/\b(?:[0-3]?\d(?:st|nd|rd|th)?\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{4}|\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{4})\b/gi;
const email=/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi;
const duration=/\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty)\s+\(\d+(?:\.\d+)?\)\s+years?\b/gi;
const aliases:[RegExp,string][]=[
  [/^(?:the )?(?:(?:company|supplier|vendor|counterparty|recipient|receiving party)(?: legal)?(?: name)?|name of (?:company|supplier))$/,'recipient_name'],
  [/^(?:(?:company|business|supplier) )?(?:registration|reg|company)(?: no| number)?$/,'recipient_registration'],
  [/^(?:registered (?:office|address|office address)|address|company address|supplier address)$/,'recipient_address'],
  [/^(?:project|project name|name of project|project title)$/,'project_name'],
  [/^(?:contact|contact person|contact name|attention|attn)$/,'recipient_contact_name'],
  [/^(?:email|e-mail|contact email|email address)$/,'recipient_contact_email'],
  [/^(?:agreement date|date of agreement|effective date)$/,'agreement_date'],[/^document date$/,'document_date'],
  [/^(?:purpose|purpose of agreement)$/,'purpose'],[/^(?:duration|term)$/,'duration_text'],
  [/^(?:authori[sz]ed (?:representative|signatory)|signatory)(?: name)?$/,'recipient_signatory_name'],
  [/^witness(?: name)?$/,'recipient_witness_name'],
];
function labelSource(label:string,settings:IntelligenceSettings,type:DocumentType){
  const name=clean(label.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_.:]/g,' '));
  if(settings.memory){
    const rule=settings.dictionary.find(r=>clean(r.label)===clean(label));
    if(rule)return rule.source;
  }
  if(Object.hasOwn(sourceNames,label))return label;
  const key=aliases.find(([re])=>re.test(name))?.[1]??'';
  return type==='eoi'&&key==='recipient_signatory_name'?'representative_name':key;
}
export const fixedValues=Object.entries(templateData(createFfmContractDefaults())).filter(([k,v])=>k.startsWith('discloser_')&&v).map(([,v])=>v);
export function supplierValues(s:Supplier){
  return {recipient_name:s.companyName,recipient_registration:s.registrationNumber,recipient_address:s.address,
    recipient_contact_name:s.contact.name,recipient_contact_designation:s.contact.designation,recipient_contact_email:s.contact.email,recipient_contact_address:s.contact.address};
}
function offsets(text:string,needle:string){
  const out:number[]=[];
  for(let n=0;needle&&out.length<500;){
    const i=text.indexOf(needle,n);if(i<0)break;n=i+needle.length;
    if(!(/[\p{L}\d]/u.test(text[i-1]??'')&&/[\p{L}\d]/u.test(needle[0]))&&
       !(/[\p{L}\d]/u.test(text[n]??'')&&/[\p{L}\d]/u.test(needle.at(-1)!)))out.push(i);
  }
  return out;
}
// Compare words inside aligned paragraphs. Bound the LCS table independently of file size.
function wordChanges(a:string,b:string){
  const tokens=(s:string)=>[...s.matchAll(/\S+/gu)];
  const x=tokens(a),y=tokens(b),m=x.length,n=y.length;
  if(m*n>60000||!m||!n)return [];
  const table=Array.from({length:m+1},()=>new Uint16Array(n+1));
  for(let i=m-1;i>=0;i--)for(let j=n-1;j>=0;j--)
    table[i][j]=x[i][0]===y[j][0]?1+table[i+1][j+1]:Math.max(table[i+1][j],table[i][j+1]);
  let i=0,j=0;
  const changes:{start:number;value:string;other:string}[]=[];
  while(i<m||j<n){
    if(i<m&&j<n&&x[i][0]===y[j][0]){i++;j++;continue;}
    const u=i,v=j;
    while((i<m||j<n)&&!(i<m&&j<n&&x[i][0]===y[j][0])){
      if(j===n||(i<m&&table[i+1][j]>=table[i][j+1]))i++;else j++;
    }
    if(i===u||j===v)continue;
    const start=x[u].index!;
    const value=a.slice(start,x[i-1].index!+x[i-1][0].length).replace(/[.,;:]$/,'');
    changes.push({start,value,other:b.slice(y[v].index!,y[j-1].index!+y[j-1][0].length)});
  }
  return changes;
}
const regions=(doc?:Snapshot)=>doc?.regions?.filter(r=>r.text.trim())??[];
function align(rows:TemplateRegion[],other:TemplateRegion[]){
  // Unique unchanged paragraphs give anchors even when a clause was inserted above the table.
  const unique=new Map<string,number>();
  other.forEach((r,i)=>unique.set(clean(r.text),unique.has(clean(r.text))?-1:i));
  const pairs=new Map<string,TemplateRegion>();
  let a=0,b=0;
  for(let i=0;i<=rows.length;i++){
    const j=i===rows.length?other.length:unique.get(clean(rows[i].text))??-1;
    if(j<b)continue;
    if(i-a===j-b)for(let k=0;k<i-a;k++)if(rows[a+k].kind===other[b+k].kind)pairs.set(rows[a+k].id,other[b+k]);
    if(i<rows.length)pairs.set(rows[i].id,other[j]);
    a=i+1;b=j+1;
  }
  return pairs;
}
type Hit={start:number;value:string;source:string;score:number;reason:string;label?:string;prior?:Field};
function inheritedHits(text:string,old:string,fields:Field[]):Hit[]{
  const hits:Hit[]=[];
  const tags=[...old.matchAll(tag)];
  if(!tags.length||tags.length>30)return hits;
  const parts=old.split(/\{[a-z][a-z0-9_]{0,63}\}/i);
  if(!text.startsWith(parts[0])||!text.endsWith(parts.at(-1)!))return hits;
  let at=parts[0].length;
  for(const [i,t] of tags.entries()){
    const next=parts[i+1];
    const end=i===tags.length-1?text.length-next.length:next?text.indexOf(next,at):-1;
    if(end<=at)return [];
    const prior=fields.find(f=>f.key===t[1]);
    if(prior&&!prior.source?.startsWith('discloser_'))hits.push({start:at,value:text.slice(at,end),source:prior.source??'',score:old===t[0]?65:98,reason:'Published version · '+prior.label,prior});
    at=end+next.length;
  }
  return hits;
}
export function detectFields(input:DetectionInput):Detection{
  const {doc,type,settings,compare}=input;
  const prior=settings.inherit?input.prior:undefined;
  const items:Suggestion[]=[],warnings:string[]=[];
  const matched=new Set(doc.fields.map(f=>f.key));
  const finish=()=>({items,warnings:[...new Set(warnings)].slice(0,30),missing:(prior?.fields??[]).filter(f=>!matched.has(f.key)).map(f=>f.label)});
  if(!settings.detect)return finish();
  if(doc.format==='pdf'){
    for(const [i,p] of (doc.formInputs??[]).entries()){
      const old=prior?.placements?.find(q=>q.page===p.page&&Math.abs(q.x-p.x)<1&&Math.abs(q.y-p.y)<1);
      const field=prior?.fields.find(f=>f.key===old?.field);
      if(field)matched.add(field.key);
      const key=field?field.source??'':labelSource(p.field,settings,type);
      const existing=items.find(item=>item.value===p.field);
      const spot={id:'pdf-'+i,start:0,end:0,enabled:!!key&&!field};
      if(existing)existing.spots.push(spot);
      else items.push({value:p.field,source:key,reason:(field?'Previous position · page ':'PDF text input · page ')+p.page,high:spot.enabled,prior:field,spots:[spot]});
    }
    return finish();
  }
  const rows=regions(doc),baseline=align(rows,regions(prior)),second=align(rows,regions(compare));
  if(compare&&(second.size<rows.length||regions(compare).length!==rows.length))warnings.push('The documents have different structures. Check skipped or inserted paragraphs manually.');
  const protectedTerms=[...fixedValues,'FFM','FFM Berhad','196201000407','4878-K',...settings.protected].map(clean);
  const allText=rows.map(r=>r.text.toLowerCase()).join('\n');
  const references=new Map<string,Set<string>>();
  function addRef(key:string,value:string){
    const term=value?.trim().toLowerCase();
    if(!term||term.length<3||!allText.includes(term))return;
    const set=references.get(term)??new Set();set.add(key);references.set(term,set);
  }
  if(settings.database){
    for(const s of input.suppliers){
      if(input.selectedSupplier&&s.id!==input.selectedSupplier)continue;
      for(const [key,value] of Object.entries(supplierValues(s)))addRef(key,value);
    }
    for(const p of input.projects)if(!input.selectedProject||p.id===input.selectedProject)addRef('project_name',p.name);
  }
  const repeated=new Map<string,number>();
  const names=/\b[A-Z][\p{L}'-]+(?: [A-Z][\p{L}'-]+){1,4}\b/gu;
  if(settings.repeats)for(const r of rows)for(const m of r.text.matchAll(names))repeated.set(m[0],(repeated.get(m[0])??0)+1);
  let count=0;
  for(const [index,row] of rows.entries()){
    if(row.readOnly)continue;
    if(count>=500){warnings.push('Reached 500 suggested positions. Check the remaining text manually.');break;}
    const text=row.text,lower=text.toLowerCase(),hits:Hit[]=[];
    const blocked=[...text.matchAll(tag)].map(m=>[m.index!,m.index!+m[0].length]);
    for(const term of protectedTerms)for(const start of offsets(lower,term))blocked.push([start,start+term.length]);
    const add=(start:number,value:string,source:string,score:number,reason:string,label?:string)=>{
      start+=value.length-value.trimStart().length;value=value.trim();
      if(value.length<2||value.length>500||/[{}]/.test(value))return;
      hits.push({start,value,source,score,reason,label});
    };
    for(const [value,keys] of references)for(const at of offsets(lower,value)){
      const key=keys.values().next().value!;
      add(at,text.slice(at,at+value.length),key,keys.size===1&&key!=='recipient_contact_designation'&&(value.length>4||!!input.selectedSupplier)&&(!['recipient_contact_name','project_name'].includes(key)||value.includes(' ')||!!input.selectedProject)?96:68,'Matches local records');
    }
    const old=baseline.get(row.id);
    if(old&&prior)hits.push(...inheritedHits(text,old.text,prior.fields));
    const label=text.match(/^\s*([\p{L}][\p{L}\p{N} ._()&/'-]{0,79}?)\s*[:：]\s*(.+)$/u);
    const neighbor=rows[index-1];
    const cellLabel=row.kind==='table-cell'&&neighbor?.kind==='table-cell'&&row.rowId&&row.rowId===neighbor.rowId?neighbor.text.trim().replace(/:$/,''):'';
    if(label||cellLabel){
      const name=label?.[1]??cellLabel, value=label?.[2]??text;
      const source=labelSource(name,settings,type);
      if(value.length<=230&&(source||value.length<=80)&&!/[.;]\s+[A-Z]/.test(value)&&!/\b(?:shall|hereby|warrants|undertakes)\b/i.test(value))
        add(text.length-value.length,value,source,source&&source!=='duration_text'?90:48,'Label · '+name,name);
    }
    for(const m of text.matchAll(date))add(m.index!,m[0],type==='eoi'?'document_date':'agreement_date',/(?:made|entered into|agreement date)\s*(?:on|as of)?\s*$/i.test(text.slice(0,m.index))?92:60,'Date format');
    for(const m of text.matchAll(email))add(m.index!,m[0],'recipient_contact_email',74,'Email address');
    for(const m of text.matchAll(/\b(?:\d{12}(?:\s*\(\d{4,9}-[a-z]\))?|\d{4,9}-[a-z])\b\)?/gi))add(m.index!,m[0],'recipient_registration',68,'Registration number format');
    for(const m of text.matchAll(/(?:company|registration|reg\.?)\s*(?:registration\s+)?(?:no\.?|number)\s*[:#]?\s*([a-z0-9-]{4,24}(?:\s*\(\d{4,9}-[a-z]\))?)/gi))
      if(/\d/.test(m[1]))add(m.index!+m[0].length-m[1].length,m[1],'recipient_registration',91,'Registration label');
    for(const m of text.matchAll(/(?:registered (?:office|address)(?: is)? at|having its address at)\s+([^;\n]{4,250}?)(?=\s+\(|;|\.?$)/gi))
      add(m.index!+m[0].length-m[1].length,m[1],'recipient_address',76,'Address context');
    for(const m of text.matchAll(/\b(?:[A-Z][\p{L}\d'&.-]*|&)(?:\s+(?:[A-Z][\p{L}\d'&.-]*|&)){0,8}\s+(?:[Ss][Dd][Nn]\.?\s*[Bb][Hh][Dd]\.?|[Bb][Ee][Rr][Hh][Aa][Dd]|Ltd\.?|LIMITED|Limited|LLC|Inc\.?)(?=\W|$)/gu)){
      const value=m[0].split(/\s+(?:AND|BETWEEN|Between|And)\s+/).at(-1)!.replace(/^(?:AND|BETWEEN|Between|And)\s+/,'');
      add(m.index!+m[0].length-value.length,value,'recipient_name',82,'Company suffix');
    }
    for(const m of text.matchAll(duration)){
      const part=m[0];
      add(m.index!+m[0].length-part.length,part,'duration_text',60,'Duration format');
    }
    for(const m of text.matchAll(/(?:\+?60|0)\d{1,2}[- ]?\d{3,4}[- ]?\d{4}\b/g))add(m.index!,m[0],'',52,'Possible phone number');
    const other=second.get(row.id);
    if(other&&other.text!==text){
      const changes=wordChanges(text,other.text);
      if(!changes.length||changes.some(c=>c.value.length>90||/\b(shall|must|liability|undertakes?|obligation|hereby|may|not|will|clause)\b/i.test(c.value+' '+c.other))){
        warnings.push('Check changed wording in paragraph '+(index+1)+'. No clause replacement suggested.');
      }else for(const change of changes){
        add(change.start,change.value,company.test(change.value)?'recipient_name':'',56,'Document B · '+change.other.slice(0,90));
      }
    }
    if(settings.repeats)for(const m of text.matchAll(names))if((repeated.get(m[0])??0)>1&&!/agreement|party|section|confidential|recipient|disclos|schedule|information|conditions|clause|company|witness|signature|name|address|date|project|notice|interest/i.test(m[0])&&m[0]!==m[0].toUpperCase())
      add(m.index!,m[0],'',35,'Repeated wording');
    // Keep the matching label even when a stronger database match wins.
    const byLabel=hits.filter(h=>h.label);
    for(const hit of hits.sort((a,b)=>b.score-a.score||b.value.length-a.value.length)){
      const {start,value,source,score,reason,label,prior:field}=hit,end=start+value.length;
      if(!value.trim()||/[{}]/.test(value)||blocked.some(([a,b])=>a<end&&b>start)||count>=500)continue;
      blocked.push([start,end]);count++;
      if(field)matched.add(field.key);
      else if(source&&prior)for(const f of prior.fields)if(f.source===source)matched.add(f.key);
      const high=score>=85&&!/\b(?:shall|hereby|obligations|undertakes)\b/i.test(value);
      const contextLabel=label??byLabel.find(x=>x.start===start&&x.value===value)?.label;
      const comparison=hits.find(h=>h.reason.startsWith('Document B ·')&&h.start>=start&&h.start+h.value.length<=end);
      const evidence=comparison&&comparison!==hit?reason+' · '+comparison.reason:reason;
      const spot={id:row.id,start,end,enabled:high};
      const existing=items.find(x=>clean(x.value)===clean(value)&&x.source===source&&x.prior?.key===field?.key);
      if(existing){existing.spots.push(spot);existing.high&&=high;existing.label??=contextLabel;
        if(comparison&&!existing.reason.includes('Document B ·'))existing.reason+=' · '+comparison.reason;}
      else items.push({value,source,reason:evidence,label:contextLabel,high,spots:[spot],prior:field});
    }
  }
  return finish();
}

export function applyReview(doc:Snapshot,items:Suggestion[],type:DocumentType,prior?:Snapshot){
  const next=structuredClone(doc);
  const fields=next.fields.map(f=>prior?.fields.find(p=>p.key===f.key)??f);
  const edits:Record<string,{start:number;end:number;key:string}[]>=Object.create(null);
  const placements=next.placements??[];
  for(const item of items){
    const enabled=item.spots.filter(s=>s.enabled);
    if(!enabled.length)continue;
    let field=item.prior&&(item.prior.source??'')===item.source&&!item.custom?item.prior:undefined;
    if(!field&&!item.source&&!item.custom?.trim())throw new Error('Choose a field or deselect “'+item.value+'”.');
    if(!field&&item.source)field=fields.find(f=>f.source===item.source)??prior?.fields.find(f=>f.source===item.source);
    if(!field){
      const key=item.source||item.custom!.trim().toLowerCase().replace(/[^a-z0-9_]+/g,'_');
      if(!/^[a-z][a-z0-9_]{0,63}$/.test(key)||/^(supplier_?(id|code)|constructor|prototype)$/.test(key)||(!item.source&&Object.hasOwn(sourceNames,key))||key.startsWith('discloser_'))throw new Error('Use a distinct custom label starting with a letter.');
      field=newTemplateField(item.source,key,sourceNames[item.source]??item.custom!.trim(),type==='eoi');
    }
    const present=fields.find(f=>f.key.toLowerCase()===field.key.toLowerCase());
    if(present&&(present.source!==field.source||present.key!==field.key||(!item.source&&present.label!==field.label)))throw new Error('Conflicting field names for '+field.label+'. Choose another label.');
    if(!present)fields.push(field);
    for(const spot of enabled){
      if(doc.format==='pdf'){
        const widget=doc.formInputs?.[Number(spot.id.slice(4))];
        if(!widget)throw new Error('The PDF form has changed.');
        placements.push({...widget,field:field.key});
      }else (edits[spot.id]??=[]).push({...spot,key:field.key});
    }
  }
  if(fields.length>100)throw new Error('Use up to 100 different fields per template.');
  if(prior){
    const rank=new Map(prior.fields.map((f,i)=>[f.key,i]));
    fields.sort((a,b)=>(rank.get(a.key)??Infinity)-(rank.get(b.key)??Infinity));
  }
  next.fields=fields;
  if(next.format==='pdf')next.placements=placements;
  for(const r of next.regions??[]){
    let limit=r.text.length;
    for(const e of (edits[r.id]??[]).sort((a,b)=>b.start-a.start)){
      if(r.readOnly||e.end>limit||e.start<0||e.start>=e.end||/[{}]/.test(r.text.slice(e.start,e.end)))throw new Error('Overlapping or protected selections. Check the highlighted fields.');
      r.text=r.text.slice(0,e.start)+'{'+e.key+'}'+r.text.slice(e.end);limit=e.start;
    }
  }
  return next;
}
export function remainingValues(doc:Snapshot,items:Suggestion[]){
  const text=(doc.regions??[]).map(r=>clean(r.text.replace(tag,' '))).join('\n');
  return [...new Set(items.filter(item=>item.source&&item.value.length>=3&&offsets(text,clean(item.value)).length).map(item=>item.value))];
}
