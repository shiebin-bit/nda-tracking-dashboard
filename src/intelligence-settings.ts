export const switches={
  detect:'Automatically detect variable fields', database:'Match supplier and project data',
  repeats:'Find repeated names',inherit:'Suggest fields from published templates',
  memory:'Use remembered label mappings',residual:'Check original data before publishing',
};
export const sourceNames:Record<string,string>={
  recipient_name:'Supplier name',recipient_registration:'Registration number',recipient_address:'Registered address',
  recipient_contact_name:'Contact name',recipient_contact_designation:'Contact position',recipient_contact_address:'Contact address',
  recipient_contact_email:'Contact email',recipient_signatory_name:'Signatory name',recipient_signatory_designation:'Signatory position',
  recipient_witness_name:'Witness name',recipient_witness_designation:'Witness position',project_name:'Project name',
  project_description:'Project description',purpose:'Purpose',agreement_date:'Agreement date',duration_text:'Duration (words and number)',
  representative_name:'Authorised representative',representative_designation:'Representative position',document_date:'Document date',
};
export type IntelligenceSettings=Record<keyof typeof switches,boolean>&{
  protected:string[];dictionary:{label:string;source:string}[];
};
export interface IntelligenceResponse {revision:number;settings:IntelligenceSettings}
export function parseIntelligence(raw:unknown):IntelligenceSettings{
  const s=raw as IntelligenceSettings;
  const invalid=()=>{throw new Error('Check your template settings. Use unique labels (up to 80 characters) and valid data fields.');};
  if(!s||Object.keys(switches).some(k=>typeof s[k as keyof typeof switches]!=='boolean')||
    !Array.isArray(s.protected)||s.protected.length>100||!Array.isArray(s.dictionary)||s.dictionary.length>200)invalid();
  const used=new Set<string>();
  const dictionary=s.dictionary.map(item=>{
    const label=typeof item?.label==='string'?item.label.trim().replace(/\s+/g,' '):'';
    if(!/^[\p{L}][\p{L}\p{N} ._()&/'-]{0,79}$/u.test(label)||used.has(label.toLowerCase())||!Object.hasOwn(sourceNames,item.source))invalid();
    used.add(label.toLowerCase());
    return {label,source:item.source};
  });
  if(s.protected.some(x=>typeof x!=='string'||x.trim().length<2||x.length>400))invalid();
  return {detect:s.detect,database:s.database,repeats:s.repeats,inherit:s.inherit,memory:s.memory,residual:s.residual,
    protected:[...new Set(s.protected.map(x=>x.trim()))],dictionary};
}
