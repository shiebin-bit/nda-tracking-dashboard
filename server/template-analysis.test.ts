import {describe,expect,it} from 'vitest';
import {PDFDocument,degrees} from 'pdf-lib';
import {analyzeSource} from './template-analysis';
import {detectFields,applyReview} from '../src/template-detection';
import {renderPdfTemplate} from './template-render';
describe('fillable PDF analysis',()=>{
  it('reads repeated text fields in visual coordinates and freezes the underlying widgets',async()=>{
    const doc=await PDFDocument.create();
    const first=doc.addPage([600,800]),second=doc.addPage([600,800]);second.setRotation(degrees(90));
    const field=doc.getForm().createTextField('SupplierName');
    field.addToPage(first,{x:30,y:60,width:250,height:20,borderWidth:0});
    field.addToPage(second,{x:100,y:30,width:30,height:200,borderWidth:0});
    const raw=Buffer.from(await doc.save());
    const {snapshot,source}=await analyzeSource(raw,'Test.pdf','nda',true);
    expect(snapshot.formInputs).toMatchObject([{page:1,x:30,y:60,width:250,height:20},{page:2,x:30,y:470,width:200,height:30}]);
    const {items}=detectFields({doc:snapshot,type:'nda',settings:{detect:true,database:true,repeats:true,memory:true,inherit:true,residual:true,protected:[],dictionary:[]},suppliers:[],projects:[]});
    expect(items).toHaveLength(1);
    const mapped=applyReview(snapshot,items,'nda');
    expect(mapped.placements?.map(p=>p.field)).toEqual(['recipient_name','recipient_name']);
    const result=await PDFDocument.load(await renderPdfTemplate(source,mapped,{recipient_name:'Example'}));
    expect(result.getPageCount()).toBe(2);expect(result.getForm().getFields()).toHaveLength(0);
  });
  it('rejects pre-filled text so original client data is not overlaid',async()=>{
    const doc=await PDFDocument.create(),page=doc.addPage();const field=doc.getForm().createTextField('Old customer');
    field.addToPage(page);field.setText('Old company');
    await expect(analyzeSource(Buffer.from(await doc.save()),'form.pdf','nda')).rejects.toThrow('blank copy');
  });
});
