import {describe,expect,it} from 'vitest';
import {detectFields,applyReview,remainingValues,type DetectionInput} from './template-detection';
import {parseIntelligence,type IntelligenceSettings} from './intelligence-settings';
import type {TemplateEditorSnapshot as Snapshot} from './contract-types';
const settings:IntelligenceSettings={detect:true,inherit:true,database:true,repeats:true,memory:true,residual:true,dictionary:[],protected:[]};
const doc=(...lines:string[]):Snapshot=>({format:'docx',regions:lines.map((text,i)=>({id:String(i),kind:'paragraph',text,readOnly:false})),fields:[]});
const detect=(source:Snapshot,extra:Partial<DetectionInput>={})=>detectFields({doc:source,type:'nda',suppliers:[],projects:[],settings,...extra});
describe('local document detection',()=>{
  it('finds an ordinary company, registration number and date while protecting FFM and read-only paragraphs',()=>{
    const a=doc('This Agreement is made on 15 December 2026 between FFM Berhad and ABC Trading Sdn Bhd (Company No. 1234567-A).','FFM BERHAD','Company No. 196201000407 (4878-K)','Supplier name: Secret Ltd','{recipient_name}');
    a.regions![3].readOnly=true;
    const {items}=detect(a);
    expect(items.map(i=>i.value).sort()).toEqual(['1234567-A','15 December 2026','ABC Trading Sdn Bhd']);
    expect(items.find(x=>x.source==='recipient_name')?.high).toBe(false);
    expect(applyReview(a,items,'nda').regions![0].text).toContain('made on {agreement_date} between FFM Berhad and ABC Trading Sdn Bhd (Company No. {recipient_registration})');
  });
  it('uses references without supplier IDs, allows exclusions and warns about remaining data',()=>{
    const a=doc('Grain & Feed Sdn Bhd','GRAIN & FEED SDN BHD','000091','North expansion','{project_name}');
    const {items}=detect(a,{suppliers:[{id:'s',companyName:'Grain & Feed Sdn Bhd',supplierCode:'000091',address:'',registrationNumber:'',contact:{name:'',designation:'',address:'',email:''},version:1,createdAt:'',updatedAt:''}],projects:[{id:'p',name:'North expansion',description:'',projectCode:null,status:'active',version:1,createdAt:'',updatedAt:''}]});
    expect(items).toHaveLength(2);
    const company=items.find(i=>i.source==='recipient_name')!;
    expect(company.spots).toHaveLength(2);
    company.spots[1].enabled=false;
    const mapped=applyReview(a,items,'eoi');
    expect(remainingValues(mapped,items)).toEqual(['Grain & Feed Sdn Bhd']);
    expect(mapped.fields.every(f=>f.appearance?.fontWeight==='bold')).toBe(true);
    expect(mapped.regions![2].text).toBe('000091');
    expect(a.regions![0].text).toBe('Grain & Feed Sdn Bhd');
  });
  it('aligns unchanged anchors around insertions, identifies changed names and flags changed clauses',()=>{
    const {items,warnings}=detect(doc('Heading','For Alice','The supplier shall pay','End'),{compare:doc('Extra','Heading','For Ben','The supplier may pay','End')});
    expect(items.find(x=>x.value==='Alice')?.reason).toContain('Ben');
    expect(items.some(x=>x.value==='shall')).toBe(false);
    expect(warnings.join(' ')).toContain('changed wording');
    expect(items.every(i=>!i.high)).toBe(true);
  });
  it('inherits custom definitions with surrounding text, reports missing mappings and keeps previous versions unchanged',()=>{
    const prior=doc('Prepared by {agent} for {project_name}.');
    prior.fields=[{key:'agent',label:'Agent',type:'text',source:null,required:true},{key:'project_name',label:'Site',type:'text',source:'project_name',required:true},{key:'lost',label:'Old reference',type:'number',source:null,required:true}];
    const before=structuredClone(prior);
    const a=doc('Prepared by Jane for Site X.');
    const {items,missing}=detect(a,{prior});
    expect(missing).toEqual(['Old reference']);
    const mapped=applyReview(a,items,'nda',prior);
    expect(mapped.regions![0].text).toBe(prior.regions![0].text);
    expect(mapped.fields).toEqual(prior.fields.slice(0,2));
    expect(prior).toEqual(before);
  });
  it('learns labels only when enabled and excludes protected names',()=>{
    const config=parseIntelligence({...settings,dictionary:[{label:'Business partner',source:'recipient_name'}],protected:['Fixed Trading']});
    const a=doc('Business partner: Another vendor','Business partner: Fixed Trading');
    expect(detect(a,{settings:config}).items).toMatchObject([{source:'recipient_name',high:true}]);
    expect(detect(a,{settings:{...config,memory:false}}).items[0].high).toBe(false);
    expect(detect(a,{settings:{...config,detect:false}}).items).toHaveLength(0);
    expect(()=>parseIntelligence({...settings,dictionary:[{label:'Code',source:'supplier_id'}]})).toThrow();
  });
  it('detects a table-cell label and never replaces protected placeholders',()=>{
    const a=doc('Project Name','Regional test','{project_name}');
    for(const r of a.regions!){r.kind='table-cell';r.rowId='row';}
    const {items}=detect(a);expect(items).toHaveLength(1);
    expect(applyReview(a,items,'nda').regions![1].text).toBe('{project_name}');
  });
});
