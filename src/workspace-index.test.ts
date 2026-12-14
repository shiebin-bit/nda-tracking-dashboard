import {describe,expect,it} from 'vitest';
import {checklist,completion,searchEntries,searchWorkspace} from './workspace-index';
import type {WorkspaceIndex,IndexedDocument,Project} from './supplier-types';

const p:Project={id:'p',projectCode:'000P',name:'Project Alpha',version:1,description:'',status:'active',createdAt:'',updatedAt:''};
const data:WorkspaceIndex={projects:[p,{...p,id:'q',name:'Project Delta',projectCode:'Z2',status:'archived'}],
  suppliers:[{id:'a',companyName:'Alpine Grain',supplierCode:'0012'},{id:'b',companyName:'青山',supplierCode:'0013'}],
  members:[{projectId:'p',supplierId:'a'}],documents:[]};
function file(id:string,stage:IndexedDocument['stage'],type:IndexedDocument['documentType']='nda'):IndexedDocument{
  return {id,documentType:type,stage,projectId:'p',supplierId:'a',updatedAt:id,recipient:'Alpine Grain',reference:'DOC-'+id};
}
describe('supplier requirements',()=>{
  it('includes explicit pairs with no documents and excludes unlinked rows',()=>{
    const rows=checklist({...data,documents:[{...file('1','signed'),projectId:null},{...file('2','signed'),supplierId:null}]});
    expect(rows).toHaveLength(1);
    expect(completion(rows)).toEqual({total:2,done:0,percent:0});
    expect(completion([]).percent).toBeNull();
  });
  it('counts one signature per type and supplier even across multiple versions and renewal drafts',()=>{
    const docs=[file('1','signed'),file('2','signed-missing-file'),file('3','draft'),file('4','awaiting-confirmation','eoi')];
    const rows=checklist({...data,documents:docs});
    expect(rows[0].nda.map(d=>d.id)).toEqual(['1','2','3']);
    expect(completion(rows).percent).toBe(50);
    docs.push(file('5','signed-missing-file','eoi'));
    expect(completion(checklist({...data,documents:docs})).percent).toBe(100);
  });
  it('keeps projects and suppliers independent and distinguishes unsigned stages',()=>{
    const rows=checklist({...data,documents:[file('1','awaiting-copy'),file('2','draft'),
      {...file('3','signed','eoi'),projectId:'q'},{...file('4','signed'),supplierId:'b'}]});
    expect(rows).toHaveLength(3);
    expect(rows.find(r=>r.supplier.id==='a'&&r.project.id==='p')?.nda[0].stage).toBe('awaiting-copy');
    expect(completion(rows.filter(r=>r.project.id==='p')).percent).toBe(25);
  });
});
describe('workspace search',()=>{
  const entries=searchEntries({...data,documents:[file('000012','draft')]},[{id:'r',reference:'AGR-000023',version:1,source:'manual',createdAt:'',updatedAt:'',fields:{Recipient:'Alpine Grain',PIC:'Shan'}}]);
  it('matches leading zeroes, reference codes, mixed case, archived projects and Unicode',()=>{
    for(const [q,id] of [['0012','a'],['００１２','a'],['青山','b'],['z2','q'],['DOC-000012','000012'],['agr-000023','r'],['000p','p']]){
      expect(searchWorkspace(entries,q)[0].id).toBe(id);
    }
  });
  it('supports multi-term searches and no matches',()=>{
    expect(searchWorkspace(entries,'ALPINE NDA').map(r=>r.id)).toEqual(['000012']);
    expect(searchWorkspace(entries,'nonexistent')).toHaveLength(0);
  });
});
