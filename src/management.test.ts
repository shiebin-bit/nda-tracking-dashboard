import {describe,it,expect} from 'vitest';
import {Workbook} from 'exceljs';
import {actionItems,allFilters,daysBetween,managementReport,plusWeek} from './management';
import type {IndexedDocument,WorkspaceIndex} from './supplier-types';
import type {NdaRecord} from './core';
import {reportWorkbook} from './report-export';

const today='2026-12-14';
const doc:IndexedDocument={id:'d',reference:'DOC-1',recipient:'客户',documentType:'nda',projectId:'p',supplierId:'s',
  stage:'awaiting-copy',updatedAt:'',pic:'Lee',department:'Sales',
  dispatch:{versionId:'v',ordinal:1,sentOn:'2026-12-01',dueOn:today,note:'private'}};
const index:WorkspaceIndex={documents:[doc],projects:[{id:'p',name:'A',projectCode:'P1',description:'',status:'active',version:1,createdAt:'',updatedAt:''}],
  suppliers:[{id:'s',supplierCode:'0001',companyName:'客户'}],members:[{supplierId:'s',projectId:'p'}]};
function agreement(id:string,date:string,status='Pending'):NdaRecord{
  return {id,reference:id,version:1,supplierId:'s',source:'manual',createdAt:'',updatedAt:'',
    fields:{Recipient:'=1+1',Duration:1,UOM:'years','Date of Agreement':date,Status:status,Department:'Sales',PIC:'Lee'}};
}
const records=[agreement('1','2025-12-13'),agreement('2','2025-12-14'),agreement('3','2026-01-13'),agreement('4','2026-01-14'),agreement('5','2025-12-10','Resolved'),agreement('6','')];
describe('Management workspace',()=>{
  it('includes today and day 30, excludes invalid and resolved dates',()=>{
    const tasks=actionItems(index,records,today);
    expect(tasks.filter(t=>t.target.kind==='agreement').map(t=>t.target.id)).toEqual(['1','2','3']);
    expect(tasks.filter(t=>t.category==='follow')).toHaveLength(1);
    expect(actionItems(index,[],'2026-12-13')[0].category).toBe('planned');
    expect(actionItems(index,[],'2026-12-15')[0].category).toBe('follow');
    expect(daysBetween('2024-02-28','2024-03-01')).toBe(2);
    expect(plusWeek('2025-12-31')).toBe('2026-01-07');
  });
  it('hides archived checklist tasks and separates file warnings from completion',()=>{
    const archived={...index,projects:index.projects.map(p=>({...p,status:'archived' as const})),
      documents:[{...doc,stage:'signed-missing-file' as const,dispatch:undefined}]};
    expect(actionItems(archived,[],today).map(t=>t.category)).toEqual(['missing']);
    expect(managementReport(archived,[],today,allFilters).metrics[0].value).toBe('100%');
  });
  it('counts one signing per type and scopes agreements by real document links',()=>{
    const signed={...doc,stage:'signed' as const,linkedNdaId:'1',dispatch:undefined};
    const data={...index,documents:[signed,{...signed,id:'duplicate'}, {...signed,id:'e',documentType:'eoi' as const,pic:''}]};
    const report=managementReport(data,records,today,{project:'p',supplier:'s',pic:'Lee',department:'Sales'});
    expect(report.metrics.map(m=>m.value)).toEqual(['100%','100%','1','0']);
    expect(report.sections[0].rows).toHaveLength(1);
    expect(managementReport(data,records,today,{...allFilters,pic:'Other'}).sections.every(s=>!s.rows.length)).toBe(true);
  });
  it('reopens the Excel export, retaining Chinese, numeric days and literal text, excluding private notes',async()=>{
    const bytes=await reportWorkbook(managementReport(index,records,today,allFilters));
    const book=new Workbook();
    await book.xlsx.load(Buffer.from(bytes) as never);
    expect(book.worksheets).toHaveLength(4);
    expect(book.worksheets[2].getCell('B2').value).toBe('=1+1');
    expect(book.worksheets[2].getCell('F2').value).toBe(-1);
    expect(book.worksheets[3].getCell('B2').value).toBe('客户');
    expect(book.worksheets[3].getCell('E2').value).toBe(13);
    expect(JSON.stringify(book.worksheets[3].getSheetValues())).not.toContain('private');
  });
});
